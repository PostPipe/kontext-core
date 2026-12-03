from fastapi import FastAPI, Depends, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from sqlmodel import SQLModel, Session, select, func
from typing import List, Optional
from pydantic import BaseModel
from database import central_engine, get_central_session, get_project_session, dispose_project_engine
import models
from sqlalchemy.exc import IntegrityError
import os
from datetime import datetime, timedelta
import re
import shutil

def create_db_and_tables():
    SQLModel.metadata.create_all(central_engine)

app = FastAPI(title="Kontext Core Engine", version="0.3.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.on_event("startup")
def on_startup():
    create_db_and_tables()
    try:
        from watcher import watcher
        with Session(central_engine) as session:
            projects = session.exec(select(models.ProjectRegistry)).all()
            for project in projects:
                if os.path.exists(project.path):
                    watcher.watch_project(project.path)
                    print(f"Watching: {project.path}")
    except Exception as e:
        print(f"Warning: Could not start file watchers: {e}")

@app.get("/")
def read_root():
    return {"status": "Kontext Core Engine is running", "version": "0.3.0"}

@app.get("/status")
def get_status():
    return {"status": "healthy", "backend": "running"}

def normalize_path(path: str) -> str:
    return os.path.abspath(path).replace("\\", "/")

@app.post("/projects/register")
def register_project_by_path(project_path: str, central_session: Session = Depends(get_central_session)):
    normalized = normalize_path(project_path)
    
    existing = central_session.exec(
        select(models.ProjectRegistry).where(models.ProjectRegistry.path == normalized)
    ).first()
    if existing:
        return existing
    
    folder_name = os.path.basename(normalized)
    new_project = models.ProjectRegistry(
        name=folder_name,
        path=normalized,
        created_at=datetime.utcnow()
    )
    central_session.add(new_project)
    central_session.commit()
    central_session.refresh(new_project)
    
    with get_project_session(normalized) as local_session:
        pass
    
    setup_agents_config(normalized, folder_name)
    
    try:
        from watcher import watcher
        watcher.watch_project(normalized)
    except Exception as e:
        print(f"Warning: Could not start watcher for {normalized}: {e}")
        
    return new_project

def setup_agents_config(project_path: str, project_name: str):
    import json
    import sys
    core_dir = os.path.dirname(os.path.abspath(__file__))
    candidate_venv_python = os.path.join(core_dir, "venv", "Scripts", "python.exe") if os.name == "nt" else os.path.join(core_dir, "venv", "bin", "python")
    if os.path.exists(candidate_venv_python):
        mcp_command = os.path.abspath(candidate_venv_python).replace("\\", "/")
    else:
        mcp_command = sys.executable.replace("\\", "/")
    mcp_server_path = os.path.abspath(os.path.join(core_dir, "mcp_server.py")).replace("\\", "/")
    
    global_mcp_path = os.path.expanduser("~/.gemini/config/mcp_config.json")
    global_mcp = {"mcpServers": {}}
    if os.path.exists(global_mcp_path):
        try:
            with open(global_mcp_path, "r", encoding="utf-8") as f:
                global_mcp = json.load(f)
        except Exception:
            pass
    
    global_mcp["mcpServers"]["kontext"] = {
        "command": mcp_command,
        "args": [mcp_server_path],
        "env": {"KONTEXT_PROJECT_PATH": project_path}
    }
    
    os.makedirs(os.path.dirname(global_mcp_path), exist_ok=True)
    with open(global_mcp_path, "w", encoding="utf-8") as f:
        json.dump(global_mcp, f, indent=2)
    
    agents_dir = os.path.join(project_path, ".agents")
    os.makedirs(agents_dir, exist_ok=True)
    
    rule_content = f"""
# Rule: Autonomous Project Memory Management

You are connected to the KONTEXT memory engine.

<CRITICAL_INSTRUCTIONS>
1. **PROJECT NAME PARAMETER**: Use the project folder name or full absolute path.
2. **READ MEMORY**: Call `get_context` at the start of EVERY task.
3. **WRITE MEMORY**: Call `store_decision` or `store_note` at the end of EVERY task.
</CRITICAL_INSTRUCTIONS>

## Available Tools
- `get_context` - Read filtered project memory
- `store_decision` - Store architecture decisions
- `store_note` - Store project notes
- `search_memory` - Keyword search
"""
    agents_md_path = os.path.join(agents_dir, "AGENTS.md")
    if os.path.exists(agents_md_path):
        with open(agents_md_path, "r", encoding="utf-8") as f:
            if "KONTEXT" not in f.read():
                with open(agents_md_path, "a", encoding="utf-8") as f_append:
                    f_append.write(rule_content)
    else:
        with open(agents_md_path, "w", encoding="utf-8") as f:
            f.write(rule_content.strip() + "\n")

@app.post("/projects/", response_model=models.ProjectRegistry)
def register_project(project: models.ProjectRegistry, session: Session = Depends(get_central_session)):
    try:
        project.path = normalize_path(project.path)
        session.add(project)
        session.commit()
        session.refresh(project)
        
        with get_project_session(project.path) as local_session:
            pass
        
        setup_agents_config(project.path, project.name)
        
        try:
            from watcher import watcher
            watcher.watch_project(project.path)
        except Exception as e:
            print(f"Warning: Could not start watcher for {project.path}: {e}")
                
        return project
    except IntegrityError:
        session.rollback()
        raise HTTPException(status_code=400, detail="Project with this path already exists.")

@app.get("/projects/", response_model=List[models.ProjectRegistry])
def get_projects(session: Session = Depends(get_central_session)):
    projects = session.exec(select(models.ProjectRegistry)).all()
    return projects

@app.get("/projects/{project_id}", response_model=models.ProjectRegistry)
def get_project(project_id: int, session: Session = Depends(get_central_session)):
    project = session.exec(select(models.ProjectRegistry).where(models.ProjectRegistry.id == project_id)).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    return project

@app.get("/projects/by-path/{project_path:path}")
def get_project_by_path(project_path: str, session: Session = Depends(get_central_session)):
    normalized = normalize_path(project_path)
    project = session.exec(select(models.ProjectRegistry).where(models.ProjectRegistry.path == normalized)).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    return project

@app.delete("/projects/{project_id}")
def delete_project(project_id: int, session: Session = Depends(get_central_session)):
    project = session.exec(select(models.ProjectRegistry).where(models.ProjectRegistry.id == project_id)).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
        
    path = project.path
    session.delete(project)
    session.commit()

    try:
        from watcher import watcher
        watcher.unwatch_project(path)
    except Exception:
        pass
    dispose_project_engine(path)
    
    try:
        kontext_dir = os.path.join(path, ".kontext")
        if os.path.exists(kontext_dir):
            shutil.rmtree(kontext_dir)
            
        agents_dir = os.path.join(path, ".agents")
        if os.path.exists(agents_dir):
            shutil.rmtree(agents_dir)
    except Exception as e:
        print(f"Warning: could not delete files at {path}: {e}")

    return {"detail": "Project deleted successfully"}

def get_project_path(project_id: int, session: Session) -> str:
    project = session.exec(select(models.ProjectRegistry).where(models.ProjectRegistry.id == project_id)).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found in registry")
    return project.path

# ─── Decisions CRUD with Pagination ───

class UpdateDecisionPayload(BaseModel):
    title: Optional[str] = None
    decision: Optional[str] = None
    reason: Optional[str] = None
    alternatives: Optional[str] = None
    trade_offs: Optional[str] = None
    status: Optional[str] = None
    impact_scope: Optional[str] = None
    tags: Optional[str] = None

class UpdateNotePayload(BaseModel):
    title: Optional[str] = None
    content: Optional[str] = None
    related_files: Optional[str] = None
    tags: Optional[str] = None

@app.post("/projects/{project_id}/decisions/", response_model=models.ArchitectureDecision)
def create_decision(project_id: int, decision: models.ArchitectureDecision, central_session: Session = Depends(get_central_session)):
    path = get_project_path(project_id, central_session)
    with get_project_session(path) as local_session:
        local_session.add(decision)
        local_session.commit()
        local_session.refresh(decision)
        return decision

@app.get("/projects/{project_id}/decisions/", response_model=List[models.ArchitectureDecision])
def get_decisions(
    project_id: int,
    limit: int = Query(default=50, le=200),
    offset: int = Query(default=0, ge=0),
    status: Optional[str] = None,
    central_session: Session = Depends(get_central_session)
):
    path = get_project_path(project_id, central_session)
    with get_project_session(path) as local_session:
        query = select(models.ArchitectureDecision)
        if status:
            query = query.where(models.ArchitectureDecision.status == status)
        decisions = local_session.exec(query.order_by(models.ArchitectureDecision.created_at.desc()).offset(offset).limit(limit)).all()
        return decisions

@app.get("/projects/{project_id}/decisions/search", response_model=List[models.ArchitectureDecision])
def search_decisions(
    project_id: int,
    q: str,
    limit: int = Query(default=50, le=200),
    offset: int = Query(default=0, ge=0),
    status: Optional[str] = None,
    central_session: Session = Depends(get_central_session)
):
    path = get_project_path(project_id, central_session)
    query_lower = q.lower()
    with get_project_session(path) as local_session:
        decisions = local_session.exec(select(models.ArchitectureDecision)).all()
        results = []
        for d in decisions:
            searchable = f"{d.title} {d.decision} {d.reason} {d.alternatives or ''} {d.trade_offs or ''} {d.tags or ''} {d.impact_scope or ''}".lower()
            if query_lower in searchable:
                if status and d.status.lower() != status.lower():
                    continue
                results.append(d)
        
        return results[offset:offset+limit]

@app.get("/projects/{project_id}/decisions/{decision_id}", response_model=models.ArchitectureDecision)
def get_decision(project_id: int, decision_id: int, central_session: Session = Depends(get_central_session)):
    path = get_project_path(project_id, central_session)
    with get_project_session(path) as local_session:
        decision = local_session.exec(select(models.ArchitectureDecision).where(models.ArchitectureDecision.id == decision_id)).first()
        if not decision:
            raise HTTPException(status_code=404, detail="Decision not found")
        return decision

@app.put("/projects/{project_id}/decisions/{decision_id}", response_model=models.ArchitectureDecision)
def update_decision(project_id: int, decision_id: int, payload: UpdateDecisionPayload, central_session: Session = Depends(get_central_session)):
    path = get_project_path(project_id, central_session)
    with get_project_session(path) as local_session:
        decision = local_session.exec(select(models.ArchitectureDecision).where(models.ArchitectureDecision.id == decision_id)).first()
        if not decision:
            raise HTTPException(status_code=404, detail="Decision not found")
        
        update_data = payload.model_dump(exclude_unset=True)
        for key, value in update_data.items():
            setattr(decision, key, value)
        decision.updated_at = datetime.utcnow()
        
        local_session.add(decision)
        local_session.commit()
        local_session.refresh(decision)
        return decision

@app.delete("/projects/{project_id}/decisions/{decision_id}")
def delete_decision(project_id: int, decision_id: int, central_session: Session = Depends(get_central_session)):
    path = get_project_path(project_id, central_session)
    with get_project_session(path) as local_session:
        decision = local_session.exec(select(models.ArchitectureDecision).where(models.ArchitectureDecision.id == decision_id)).first()
        if not decision:
            raise HTTPException(status_code=404, detail="Decision not found")
        local_session.delete(decision)
        local_session.commit()
    return {"detail": "Decision deleted"}

# ─── Notes CRUD with Pagination ───

@app.post("/projects/{project_id}/notes/", response_model=models.ProjectNote)
def create_note(project_id: int, note: models.ProjectNote, central_session: Session = Depends(get_central_session)):
    path = get_project_path(project_id, central_session)
    with get_project_session(path) as local_session:
        local_session.add(note)
        local_session.commit()
        local_session.refresh(note)
        return note

@app.get("/projects/{project_id}/notes/", response_model=List[models.ProjectNote])
def get_notes(
    project_id: int,
    limit: int = Query(default=50, le=200),
    offset: int = Query(default=0, ge=0),
    tag: Optional[str] = None,
    central_session: Session = Depends(get_central_session)
):
    path = get_project_path(project_id, central_session)
    with get_project_session(path) as local_session:
        query = select(models.ProjectNote)
        if tag:
            search_pattern = f"%{tag}%"
            query = query.where(models.ProjectNote.tags.like(search_pattern))
        notes = local_session.exec(query.order_by(models.ProjectNote.created_at.desc()).offset(offset).limit(limit)).all()
        return notes

@app.get("/projects/{project_id}/notes/search", response_model=List[models.ProjectNote])
def search_notes(
    project_id: int,
    q: str,
    limit: int = Query(default=50, le=200),
    offset: int = Query(default=0, ge=0),
    central_session: Session = Depends(get_central_session)
):
    path = get_project_path(project_id, central_session)
    query_lower = q.lower()
    with get_project_session(path) as local_session:
        notes = local_session.exec(select(models.ProjectNote)).all()
        results = []
        for n in notes:
            searchable = f"{n.title} {n.content} {n.tags or ''} {n.related_files or ''}".lower()
            if query_lower in searchable:
                results.append(n)
        
        return results[offset:offset+limit]

@app.get("/projects/{project_id}/notes/{note_id}", response_model=models.ProjectNote)
def get_note(project_id: int, note_id: int, central_session: Session = Depends(get_central_session)):
    path = get_project_path(project_id, central_session)
    with get_project_session(path) as local_session:
        note = local_session.exec(select(models.ProjectNote).where(models.ProjectNote.id == note_id)).first()
        if not note:
            raise HTTPException(status_code=404, detail="Note not found")
        return note

@app.put("/projects/{project_id}/notes/{note_id}", response_model=models.ProjectNote)
def update_note(project_id: int, note_id: int, payload: UpdateNotePayload, central_session: Session = Depends(get_central_session)):
    path = get_project_path(project_id, central_session)
    with get_project_session(path) as local_session:
        note = local_session.exec(select(models.ProjectNote).where(models.ProjectNote.id == note_id)).first()
        if not note:
            raise HTTPException(status_code=404, detail="Note not found")
        
        update_data = payload.model_dump(exclude_unset=True)
        for key, value in update_data.items():
            setattr(note, key, value)
        note.updated_at = datetime.utcnow()
        
        local_session.add(note)
        local_session.commit()
        local_session.refresh(note)
        return note

@app.delete("/projects/{project_id}/notes/{note_id}")
def delete_note(project_id: int, note_id: int, central_session: Session = Depends(get_central_session)):
    path = get_project_path(project_id, central_session)
    with get_project_session(path) as local_session:
        note = local_session.exec(select(models.ProjectNote).where(models.ProjectNote.id == note_id)).first()
        if not note:
            raise HTTPException(status_code=404, detail="Note not found")
        local_session.delete(note)
        local_session.commit()
    return {"detail": "Note deleted"}

# ─── File Activity ───

@app.get("/projects/{project_id}/file-activity/")
def get_file_activity(
    project_id: int,
    limit: int = Query(default=50, le=200),
    hours: Optional[int] = None,
    central_session: Session = Depends(get_central_session)
):
    path = get_project_path(project_id, central_session)
    with get_project_session(path) as local_session:
        query = select(models.FileEvent)
        
        if hours:
            cutoff = datetime.utcnow() - timedelta(hours=hours)
            query = query.where(models.FileEvent.timestamp >= cutoff)
        
        total_count = local_session.exec(select(func.count(models.FileEvent.id))).one()
        events = local_session.exec(
            query.order_by(models.FileEvent.timestamp.desc()).limit(limit)
        ).all()
        
        result = []
        for event in events:
            relative_path = os.path.relpath(event.path, path) if event.path.startswith(path) else event.path
            result.append({
                "id": event.id,
                "path": relative_path.replace("\\", "/"),
                "event_type": event.event_type,
                "timestamp": event.timestamp.isoformat() if event.timestamp else None
            })
        return {"total": total_count, "events": result}

@app.get("/projects/{project_id}/info")
def get_project_info(project_id: int, central_session: Session = Depends(get_central_session)):
    path = get_project_path(project_id, central_session)
    with get_project_session(path) as local_session:
        decision_count = local_session.exec(select(func.count(models.ArchitectureDecision.id))).one()
        note_count = local_session.exec(select(func.count(models.ProjectNote.id))).one()
        file_count = local_session.exec(select(func.count(models.FileRecord.id))).one()
        
        db_size = os.path.getsize(os.path.join(path, ".kontext", "memory.db")) if os.path.exists(os.path.join(path, ".kontext", "memory.db")) else 0
        
        return {
            "project_path": path,
            "decisions_count": decision_count,
            "notes_count": note_count,
            "file_records_count": file_count,
            "memory_db_size_bytes": db_size,
            "memory_db_size_human": f"{db_size / 1024:.1f} KB" if db_size else "0 KB"
        }

@app.get("/metrics")
def get_metrics(central_session: Session = Depends(get_central_session)):
    db_path = os.path.expanduser("~/.kontext/kontext.db")
    db_size = os.path.getsize(db_path) if os.path.exists(db_path) else 0
    
    with central_session:
        project_count = central_session.exec(select(func.count(models.ProjectRegistry.id))).one()
    
    return {
        "central_db_size_bytes": db_size,
        "central_db_size_human": f"{db_size / 1024 / 1024:.2f} MB",
        "registered_projects": project_count
    }

@app.get("/mcp-config")
def get_mcp_config():
    import sys
    if getattr(sys, 'frozen', False):
        core_dir = os.path.dirname(sys.executable)
        exe_name = "kontext-mcp.exe" if os.name == "nt" else "kontext-mcp"
        mcp_command = os.path.abspath(os.path.join(core_dir, exe_name)).replace("\\", "/")
        mcp_args = []
    else:
        core_dir = os.path.dirname(os.path.abspath(__file__))
        candidate_venv_python = os.path.join(core_dir, "venv", "Scripts", "python.exe") if os.name == "nt" else os.path.join(core_dir, "venv", "bin", "python")
        if os.path.exists(candidate_venv_python):
            mcp_command = os.path.abspath(candidate_venv_python).replace("\\", "/")
        else:
            mcp_command = sys.executable.replace("\\", "/")
        mcp_server_path = os.path.abspath(os.path.join(core_dir, "mcp_server.py")).replace("\\", "/")
        mcp_args = [mcp_server_path]
        
    return {
        "command": mcp_command,
        "args": mcp_args,
        "host": "127.0.0.1",
        "port": 8000
    }

@app.get("/openapi.json")
def get_openapi():
    from fastapi.openapi.utils import get_openapi
    return get_openapi(
        title=app.title,
        version=app.version,
        routes=app.routes
    )

if __name__ == "__main__":
    import uvicorn
    import multiprocessing
    multiprocessing.freeze_support()
    uvicorn.run(app, host="127.0.0.1", port=8000)