#!/usr/bin/env python3
"""
Vercel Serverless Function for Kontext
Uses external PostgreSQL database (Neon/Supabase) for persistence
"""

import os
import json
from datetime import datetime
from typing import Optional, List

from fastapi import FastAPI, Depends, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from sqlmodel import SQLModel, Session, select, func, Field

app = FastAPI(title="Kontext API", version="0.3.0", docs_url=None, redoc_url=None)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Database URL from environment (Neon Postgres for persistence)
_default_sqlite = "sqlite:////tmp/kontext.db" if os.environ.get("VERCEL") else "sqlite:///./kontext.db"
DATABASE_URL = os.environ.get("DATABASE_URL", _default_sqlite)

from sqlmodel import create_engine
engine = create_engine(DATABASE_URL, echo=False)

def create_db_and_tables():
    SQLModel.metadata.create_all(engine)

@app.on_event("startup")
def on_startup():
    create_db_and_tables()

# === Models ===

class ProjectRegistry(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    name: str
    path: str = Field(unique=True)
    created_at: datetime = Field(default_factory=datetime.utcnow)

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
    project_id: Optional[int] = Field(default=None, foreign_key="projectregistry.id")
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)

class ProjectNote(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    title: str
    content: str
    related_files: Optional[str] = None
    tags: Optional[str] = None
    project_id: Optional[int] = Field(default=None, foreign_key="projectregistry.id")
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)

# === Helpers ===

def get_session():
    with Session(engine) as session:
        yield session

def ensure_project_registered(project_name: str, session: Session) -> Optional[int]:
    if not project_name:
        return None
    
    if project_name.isdigit():
        project = session.exec(
            select(ProjectRegistry).where(ProjectRegistry.id == int(project_name))
        ).first()
        return project.id if project else None
    
    normalized = os.path.abspath(project_name).replace("\\", "/") if os.path.isabs(project_name) else project_name
    
    project = session.exec(
        select(ProjectRegistry).where(ProjectRegistry.path == normalized)
    ).first()
    
    if project:
        return project.id
    
    # Try to register it
    folder_name = os.path.basename(normalized) if os.path.isdir(normalized) else project_name
    
    new_project = ProjectRegistry(
        name=folder_name,
        path=normalized,
        created_at=datetime.utcnow()
    )
    session.add(new_project)
    try:
        session.commit()
        session.refresh(new_project)
        return new_project.id
    except Exception:
        session.rollback()
        project = session.exec(
            select(ProjectRegistry).where(ProjectRegistry.path == normalized)
        ).first()
        return project.id if project else None

# === Routes ===

@app.get("/")
async def vercel_handler():
    return {"status": "Kontext API is running", "version": "0.3.0"}

@app.get("/status")
async def status():
    return {"status": "healthy", "backend": "vercel-serverless"}

@app.post("/projects/register")
async def register_project(project_path: str, session: Session = Depends(get_session)):
    normalized = os.path.abspath(project_path).replace("\\", "/")
    folder_name = os.path.basename(normalized)
    
    existing = session.exec(
        select(ProjectRegistry).where(ProjectRegistry.path == normalized)
    ).first()
    
    if existing:
        return existing
    
    project = ProjectRegistry(
        name=folder_name,
        path=normalized,
        created_at=datetime.utcnow()
    )
    session.add(project)
    session.commit()
    session.refresh(project)
    
    return project

@app.get("/projects/")
async def list_projects(session: Session = Depends(get_session)):
    projects = session.exec(select(ProjectRegistry).order_by(ProjectRegistry.id.desc())).all()
    return projects

@app.get("/projects/{project_id}")
async def get_project(project_id: int, session: Session = Depends(get_session)):
    project = session.exec(
        select(ProjectRegistry).where(ProjectRegistry.id == project_id)
    ).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    return project

@app.get("/projects/by-path/{project_path:path}")
async def get_project_by_path(project_path: str, session: Session = Depends(get_session)):
    normalized = os.path.abspath(project_path).replace("\\", "/")
    project = session.exec(
        select(ProjectRegistry).where(ProjectRegistry.path == normalized)
    ).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    return project

@app.post("/projects/{project_id}/decisions/")
async def create_decision(project_id: int, decision: dict, session: Session = Depends(get_session)):
    project = session.exec(
        select(ProjectRegistry).where(ProjectRegistry.id == project_id)
    ).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    
    new_decision = ArchitectureDecision(
        title=decision.get("title", ""),
        decision=decision.get("decision", ""),
        reason=decision.get("reason", ""),
        alternatives=decision.get("alternatives"),
        trade_offs=decision.get("trade_offs"),
        status=decision.get("status", "Proposed"),
        impact_scope=decision.get("impact_scope"),
        tags=decision.get("tags"),
        project_id=project_id,
        created_at=datetime.utcnow(),
        updated_at=datetime.utcnow()
    )
    session.add(new_decision)
    session.commit()
    session.refresh(new_decision)
    return new_decision

@app.get("/projects/{project_id}/decisions/")
async def list_decisions(
    project_id: int, 
    limit: int = Query(default=50, le=200), 
    offset: int = Query(default=0, ge=0),
    session: Session = Depends(get_session)
):
    decisions = session.exec(
        select(ArchitectureDecision)
        .where(ArchitectureDecision.project_id == project_id)
        .order_by(ArchitectureDecision.created_at.desc())
        .offset(offset)
        .limit(limit)
    ).all()
    return decisions

@app.get("/projects/{project_id}/decisions/search")
async def search_decisions(project_id: int, q: str, session: Session = Depends(get_session)):
    query_lower = q.lower()
    results = session.exec(
        select(ArchitectureDecision).where(ArchitectureDecision.project_id == project_id)
    ).all()
    return [d for d in results if query_lower in f"{d.title} {d.decision} {d.reason} {d.tags or ''}".lower()]

@app.post("/projects/{project_id}/notes/")
async def create_note(project_id: int, note: dict, session: Session = Depends(get_session)):
    project = session.exec(
        select(ProjectRegistry).where(ProjectRegistry.id == project_id)
    ).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    
    new_note = ProjectNote(
        title=note.get("title", ""),
        content=note.get("content", ""),
        related_files=note.get("related_files"),
        tags=note.get("tags"),
        project_id=project_id,
        created_at=datetime.utcnow(),
        updated_at=datetime.utcnow()
    )
    session.add(new_note)
    session.commit()
    session.refresh(new_note)
    return new_note

@app.get("/projects/{project_id}/notes/")
async def list_notes(project_id: int, limit: int = Query(default=50), session: Session = Depends(get_session)):
    notes = session.exec(
        select(ProjectNote)
        .where(ProjectNote.project_id == project_id)
        .order_by(ProjectNote.created_at.desc())
        .limit(limit)
    ).all()
    return notes

@app.get("/projects/{project_id}/notes/search")
async def search_notes(project_id: int, q: str, session: Session = Depends(get_session)):
    query_lower = q.lower()
    results = session.exec(
        select(ProjectNote).where(ProjectNote.project_id == project_id)
    ).all()
    return [n for n in results if query_lower in f"{n.title} {n.content} {n.tags or ''}".lower()]

@app.get("/projects/{project_id}/info")
async def project_info(project_id: int, session: Session = Depends(get_session)):
    project = session.exec(
        select(ProjectRegistry).where(ProjectRegistry.id == project_id)
    ).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    
    decisions_count = session.exec(
        select(func.count(ArchitectureDecision.id)).where(ArchitectureDecision.project_id == project_id)
    ).one()
    
    notes_count = session.exec(
        select(func.count(ProjectNote.id)).where(ProjectNote.project_id == project_id)
    ).one()
    
    return {
        "project_path": project.path,
        "decisions_count": decisions_count,
        "notes_count": notes_count,
        "file_records_count": 0,
        "memory_db_size_bytes": 0,
        "memory_db_size_human": "0 KB"
    }

@app.get("/metrics")
async def metrics(session: Session = Depends(get_session)):
    project_count = session.exec(select(func.count(ProjectRegistry.id))).one()
    decisions_count = session.exec(select(func.count(ArchitectureDecision.id))).one()
    notes_count = session.exec(select(func.count(ProjectNote.id))).one()
    
    return {
        "registered_projects": project_count,
        "total_decisions": decisions_count,
        "total_notes": notes_count
    }

@app.get("/openapi.json")
async def openapi_spec():
    base_url = os.environ.get("VERCEL_URL", "kontext.vercel.app")
    return {
        "openapi": "3.0.0",
        "info": {"title": "Kontext API", "version": "0.3.0"},
        "servers": [{"url": f"https://{base_url}"}],
        "paths": {
            "/projects/": {"get": {"summary": "List projects"}, "post": {"summary": "Register project"}},
            "/projects/{project_id}/decisions/": {"get": {"summary": "List decisions"}, "post": {"summary": "Create decision"}},
            "/projects/{project_id}/decisions/search": {"get": {"summary": "Search decisions"}},
            "/projects/{project_id}/notes/": {"get": {"summary": "List notes"}, "post": {"summary": "Create note"}},
            "/projects/{project_id}/notes/search": {"get": {"summary": "Search notes"}},
            "/projects/{project_id}/info": {"get": {"summary": "Get project info"}},
            "/metrics": {"get": {"summary": "Metrics"}}
        },
        "x-splice-tools": [
            {"id": "listProjects", "description": "List all registered projects"},
            {"id": "registerProjectByPath", "description": "Register project by path", "parameters": ["project_path"]},
            {"id": "getProjectInfo", "description": "Get project info", "parameters": ["project_id"]},
            {"id": "searchDecisions", "description": "Search decisions", "parameters": ["project_path", "q"]},
            {"id": "createDecision", "description": "Create decision", "parameters": ["project_path", "title", "decision", "reason", "status", "tags"]},
            {"id": "searchNotes", "description": "Search notes", "parameters": ["project_path", "q"]},
            {"id": "createNote", "description": "Create note", "parameters": ["project_path", "title", "content", "tags"]}
        ]
    }

if __name__ == "__main__":
    create_db_and_tables()
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)