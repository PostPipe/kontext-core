from typing import Optional, List
from datetime import datetime
# pyrefly: ignore [missing-import]
from sqlmodel import SQLModel, Field

# --- Central Registry Models ---

class ProjectRegistry(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    name: str
    path: str = Field(unique=True)
    description: Optional[str] = None
    created_at: datetime = Field(default_factory=datetime.utcnow)

# --- Local Project Memory Models ---

class FileRecord(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    path: str
    hash: str
    last_indexed: datetime = Field(default_factory=datetime.utcnow)
    last_modified: Optional[datetime] = None

class ArchitectureDecision(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    title: str
    decision: str
    reason: str
    alternatives: Optional[str] = None
    trade_offs: Optional[str] = None
    status: str = Field(default="Proposed")
    impact_scope: Optional[str] = None
    tags: Optional[str] = None
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)

class ProjectNote(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    title: str
    content: str
    related_files: Optional[str] = None
    tags: Optional[str] = None
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)

class FileEvent(SQLModel, table=True):
    """Append-only activity log for file system events."""
    id: Optional[int] = Field(default=None, primary_key=True)
    path: str
    event_type: str  # "created" | "modified" | "deleted"
    timestamp: datetime = Field(default_factory=datetime.utcnow)
