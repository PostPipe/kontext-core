import time
import os
import threading
from datetime import datetime, timedelta
# pyrefly: ignore [missing-import]
from watchdog.observers import Observer
from watchdog.events import FileSystemEventHandler # pyrefly: ignore [missing-import]
from indexer import Indexer
from sqlmodel import Session, select # pyrefly: ignore [missing-import]
from database import get_project_session
from models import FileRecord, FileEvent

indexer = Indexer()
MAX_DB_SIZE_MB = 100
ARCHIVE_AFTER_DAYS = 90

_file_debounce = {}
_debounce_lock = threading.Lock()

def _should_ignore(path: str) -> bool:
    normalized = path.replace("\\", "/").lower()
    parts = normalized.split("/")
    ignored_dirs = {".kontext", "node_modules", ".git", ".venv", "venv", "env", "__pycache__", "dist", "build", ".next", ".cache", ".cursor", ".idea", ".vscode"}
    return any(part in ignored_dirs for part in parts)

def _is_large_file(path: str, threshold_mb: float = 5.0) -> bool:
    try:
        return os.path.getsize(path) > threshold_mb * 1024 * 1024
    except OSError:
        return False

def check_memory_pressure(project_path: str) -> dict:
    db_path = os.path.join(project_path, ".kontext", "memory.db")
    if not os.path.exists(db_path):
        return {"status": "ok", "db_size_bytes": 0, "db_size_human": "0 KB"}
    
    db_size = os.path.getsize(db_path)
    db_size_mb = db_size / 1024 / 1024
    
    result = {
        "db_size_bytes": db_size,
        "db_size_human": f"{db_size_mb:.1f} MB" if db_size_mb < 1024 else f"{db_size_mb / 1024:.2f} GB",
        "status": "ok",
        "actions": []
    }
    
    if db_size_mb > MAX_DB_SIZE_MB:
        result["status"] = "warning"
        result["actions"].append(f"DB size ({db_size_mb:.1f} MB) exceeds threshold ({MAX_DB_SIZE_MB} MB). Consider archival.")
    
    return result

def archive_old_records(project_path: str, days_old: int = ARCHIVE_AFTER_DAYS) -> dict:
    cutoff = datetime.utcnow() - timedelta(days=days_old)
    archived = {"decisions": 0, "notes": 0, "events": 0}
    
    with get_project_session(project_path) as session:
        old_decisions = session.exec(
            select(FileRecord)
            .where(FileRecord.created_at < cutoff if hasattr(FileRecord, 'created_at') else True)
        ).all()
        
        for record in old_decisions:
            session.delete(record)
            archived["events"] += 1
        
        session.commit()
    
    return archived

class ProjectEventHandler(FileSystemEventHandler):
    def __init__(self, project_path: str, debounce_seconds: float = 1.0):
        self.project_path = project_path
        self.debounce_seconds = debounce_seconds
        
    def _should_process(self, event) -> bool:
        if event.is_directory:
            return False
        if _should_ignore(event.src_path):
            return False
        if _is_large_file(event.src_path):
            return False
        return True
    
    def _debounced_call(self, event_path: str, func, *args):
        now = time.time()
        with _debounce_lock:
            last_time = _file_debounce.get(event_path, 0)
            if now - last_time < self.debounce_seconds:
                return
            if len(_file_debounce) > 2000:
                cutoff = now - max(self.debounce_seconds * 10, 10.0)
                stale = [k for k, ts in _file_debounce.items() if ts < cutoff]
                for k in stale:
                    del _file_debounce[k]
            _file_debounce[event_path] = now
        func(*args)
        
    def on_modified(self, event):
        if self._should_process(event):
            self._debounced_call(event.src_path, indexer.index_file, self.project_path, event.src_path)
            
    def on_created(self, event):
        if self._should_process(event):
            self._debounced_call(event.src_path, indexer.index_file, self.project_path, event.src_path)

    def on_deleted(self, event):
        if self._should_process(event):
            indexer.remove_file(self.project_path, event.src_path)

class ProjectWatcher:
    def __init__(self):
        self.observer = Observer()
        self.watches = {}
        self._lock = threading.Lock()
        self._active_watchers = {}
        
    def watch_project(self, path: str):
        with self._lock:
            if path in self.watches:
                return
                
        event_handler = ProjectEventHandler(path)
        watch = self.observer.schedule(event_handler, path, recursive=True)
        
        with self._lock:
            self.watches[path] = watch
        
        if not self.observer.is_alive():
            self.observer.start()
            
    def watch_project_with_options(self, path: str, debounce_seconds: float = 1.0, skip_large_files: bool = True):
        with self._lock:
            if path in self.watches:
                return
                
        event_handler = ProjectEventHandler(path, debounce_seconds=debounce_seconds)
        watch = self.observer.schedule(event_handler, path, recursive=True)
        
        with self._lock:
            self.watches[path] = watch
            self._active_watchers[path] = {"event_handler": event_handler, "started_at": datetime.utcnow()}
        
        if not self.observer.is_alive():
            self.observer.start()
    
    def get_project_stats(self, project_path: str) -> dict:
        with get_project_session(project_path) as session:
            file_count = session.exec(select(func.count(FileRecord.id))).one()
            event_count = session.exec(select(func.count(FileEvent.id))).one()
        
        return {
            "file_records": file_count,
            "events": event_count,
            "memory_pressure": check_memory_pressure(project_path)
        }
        
    def list_watched_projects(self) -> list:
        return list(self.watches.keys())

    def unwatch_project(self, path: str):
        with self._lock:
            watch = self.watches.pop(path, None)
            self._active_watchers.pop(path, None)
        if watch is not None:
            try:
                self.observer.unschedule(watch)
            except Exception as e:
                print(f"Warning: Could not unschedule watcher for {path}: {e}")
        
    def stop(self):
        self.observer.stop()
        self.observer.join()

watcher = ProjectWatcher()