import time
import os
# pyrefly: ignore [missing-import]
from watchdog.observers import Observer
from watchdog.events import FileSystemEventHandler# pyrefly: ignore [missing-import]
from indexer import Indexer

indexer = Indexer()

def _should_ignore(path: str) -> bool:
    normalized = path.replace("\\", "/").lower()
    parts = normalized.split("/")
    ignored_dirs = {".kontext", "node_modules", ".git", ".venv", "venv", "env", "__pycache__", "dist", "build", ".next", ".cache"}
    return any(part in ignored_dirs for part in parts)

class ProjectEventHandler(FileSystemEventHandler):
    def __init__(self, project_path: str):
        self.project_path = project_path

    def _should_process(self, event) -> bool:
        if event.is_directory:
            return False
        return not _should_ignore(event.src_path)

    def on_modified(self, event):
        if self._should_process(event):
            indexer.index_file(self.project_path, event.src_path)
            
    def on_created(self, event):
        if self._should_process(event):
            indexer.index_file(self.project_path, event.src_path)

    def on_deleted(self, event):
        if self._should_process(event):
            indexer.remove_file(self.project_path, event.src_path)

class ProjectWatcher:
    def __init__(self):
        self.observer = Observer()
        self.watches = {}

    def watch_project(self, path: str):
        if path in self.watches:
            return
            
        event_handler = ProjectEventHandler(path)
        watch = self.observer.schedule(event_handler, path, recursive=True)
        self.watches[path] = watch
        
        if not self.observer.is_alive():
            self.observer.start()
            
    def stop(self):
        self.observer.stop()
        self.observer.join()

watcher = ProjectWatcher()
