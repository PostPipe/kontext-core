import hashlib
import os
from sqlmodel import Session, select, func # pyrefly: ignore [missing-import]
from database import get_project_session
from models import FileRecord, FileEvent, ArchitectureDecision, ProjectNote
from datetime import datetime, timedelta

def hash_file_content(path: str) -> str:
    hasher = hashlib.sha256()
    with open(path, 'rb') as f:
        buf = f.read(65536)
        while len(buf) > 0:
            hasher.update(buf)
            buf = f.read(65536)
    return hasher.hexdigest()

def get_db_size(project_path: str) -> int:
    db_path = os.path.join(project_path, ".kontext", "memory.db")
    if os.path.exists(db_path):
        return os.path.getsize(db_path)
    return 0

class Indexer:
    def __init__(self, max_events: int = 10000):
        self.max_events = max_events
    
    def log_event(self, project_path: str, file_path: str, event_type: str):
        """Log a file event to the append-only FileEvent table."""
        try:
            with get_project_session(project_path) as session:
                event = FileEvent(
                    path=file_path,
                    event_type=event_type,
                    timestamp=datetime.utcnow()
                )
                session.add(event)
                session.commit()
                
                count = session.exec(select(func.count(FileEvent.id))).one()
                if count > self.max_events:
                    self._prune_old_events(project_path, keep_last=1000)
        except Exception as e:
            print(f"Failed to log event for {file_path}: {e}")
        
    def _prune_old_events(self, project_path: str, keep_last: int = 1000):
        try:
            with get_project_session(project_path) as session:
                to_delete = session.exec(
                    select(FileEvent)
                    .order_by(FileEvent.timestamp.asc())
                    .limit(1000)
                ).all()
                
                for event in to_delete:
                    session.delete(event)
                session.commit()
                print(f"Pruned old events, kept {keep_last} recent")
        except Exception as e:
            print(f"Failed to prune events: {e}")
        
    def archive_old_entries(self, project_path: str, days_old: int = 90) -> dict:
        """Archive entries older than specified days to reduce memory pressure."""
        cutoff = datetime.utcnow() - timedelta(days=days_old)
        result = {"decisions": 0, "notes": 0, "events": 0}
        
        with get_project_session(project_path) as session:
            old_decisions = session.exec(
                select(ArchitectureDecision).where(ArchitectureDecision.created_at < cutoff)
            ).all()
            for d in old_decisions:
                session.delete(d)
                result["decisions"] += 1
            
            old_notes = session.exec(
                select(ProjectNote).where(ProjectNote.created_at < cutoff)
            ).all()
            for n in old_notes:
                session.delete(n)
                result["notes"] += 1
            
            session.commit()
        
        return result
    
    def index_file(self, project_path: str, file_path: str):
        try:
            file_hash = hash_file_content(file_path)
        except Exception as e:
            print(f"Failed to read {file_path}: {e}")
            return
            
        db_size = get_db_size(project_path)
        max_db_size = 100 * 1024 * 1024  # 100 MB
        
        if db_size > max_db_size:
            old_count = self.archive_old_entries(project_path, days_old=180)
            if old_count["decisions"] > 0 or old_count["notes"] > 0:
                print(f"Auto-archived {old_count} old entries due to DB size")
        
        with get_project_session(project_path) as session:
            record = session.exec(select(FileRecord).where(
                FileRecord.path == file_path
            )).first()
            
            if record:
                if record.hash == file_hash:
                    return
                record.hash = file_hash
                record.last_indexed = datetime.utcnow()
                record.last_modified = datetime.utcnow()
                event_type = "modified"
            else:
                record = FileRecord(
                    path=file_path,
                    hash=file_hash,
                    last_modified=datetime.utcnow()
                )
                session.add(record)
                event_type = "created"
                
            session.commit()

        self.log_event(project_path, file_path, event_type)
        print(f"Indexed {file_path}")
        
    def remove_file(self, project_path: str, file_path: str):
        with get_project_session(project_path) as session:
            record = session.exec(select(FileRecord).where(
                FileRecord.path == file_path
            )).first()
            
            if record:
                session.delete(record)
                session.commit()
                self.log_event(project_path, file_path, "deleted")
                print(f"Removed {file_path} from index")
    
    def compact_database(self, project_path: str) -> dict:
        """Compact the SQLite database to reclaim space."""
        db_path = os.path.join(project_path, ".kontext", "memory.db")
        if not os.path.exists(db_path):
            return {"status": "no_database", "size_before": 0, "size_after": 0}
        
        size_before = os.path.getsize(db_path)
        
        try:
            import sqlite3
            conn = sqlite3.connect(db_path)
            conn.execute("VACUUM")
            conn.execute("PRAGMA wal_checkpoint(TRUNCATE)")
            conn.close()
            
            size_after = os.path.getsize(db_path)
            reclaimed = size_before - size_after
            
            return {
                "status": "success",
                "size_before": size_before,
                "size_after": size_after,
                "reclaimed": reclaimed,
                "reclaimed_human": f"{reclaimed / 1024:.1f} KB" if reclaimed else "None"
            }
        except Exception as e:
            return {"status": "error", "error": str(e)}