import hashlib
from sqlmodel import Session, select# pyrefly: ignore [missing-import]
from database import get_project_session
from models import FileRecord, FileEvent
from datetime import datetime

def hash_file_content(path: str) -> str:
    hasher = hashlib.sha256()
    with open(path, 'rb') as f:
        buf = f.read(65536)
        while len(buf) > 0:
            hasher.update(buf)
            buf = f.read(65536)
    return hasher.hexdigest()

class Indexer:
    def __init__(self):
        pass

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
        except Exception as e:
            print(f"Failed to log event for {file_path}: {e}")
        
    def index_file(self, project_path: str, file_path: str):
        try:
            file_hash = hash_file_content(file_path)
        except Exception as e:
            print(f"Failed to read {file_path}: {e}")
            return
            
        with get_project_session(project_path) as session:
            record = session.exec(select(FileRecord).where(
                FileRecord.path == file_path
            )).first()
            
            if record:
                if record.hash == file_hash:
                    return
                record.hash = file_hash
                record.last_indexed = datetime.utcnow()
                event_type = "modified"
            else:
                record = FileRecord(
                    path=file_path,
                    hash=file_hash
                )
                session.add(record)
                event_type = "created"
                
            session.commit()

        # Log the file event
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
                # Log the delete event
                self.log_event(project_path, file_path, "deleted")
                print(f"Removed {file_path} from index")

