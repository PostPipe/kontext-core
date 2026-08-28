from fastapi import FastAPI, Depends, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
# pyrefly: ignore [missing-import]
from sqlmodel import SQLModel, Session, select
from typing import List, Optional
from pydantic import BaseModel
# pyrefly: ignore [missing-import]
from database import central_engine, get_central_session, get_project_session
import models
# pyrefly: ignore [missing-import]
from sqlalchemy.exc import IntegrityError
import os
from datetime import datetime

def create_db_and_tables():
    SQLModel.metadata.create_all(central_engine)

app = FastAPI(title="Kontext Core Engine", version="0.2.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.on_event("startup")
def on_startup():
    create_db_and_tables()
    # Auto-start file watchers for all registered projects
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
    return {"status": "Kontext Core Engine is running"}

@app.post("/projects/", response_model=models.ProjectRegistry)
def register_project(project: models.ProjectRegistry, session: Session = Depends(get_central_session)):
    try:
        # Normalize path: resolve to absolute and use forward slashes
        project.path = os.path.abspath(project.path).replace("\\", "/")
        
        # 1. Save to Central Registry
        session.add(project)
        session.commit()
        session.refresh(project)
        
        # 2. Initialize local memory.db inside the project folder
        with get_project_session(project.path) as local_session:
            pass # Opening a session automatically creates the SQLite db and schema
            
        # 3. Setup IDE Agent configuration (.agents)
        import json
        import sys
        agents_dir = os.path.join(project.path, ".agents")
        os.makedirs(agents_dir, exist_ok=True)
        
        if getattr(sys, 'frozen', False):
            # Running as compiled binary
            core_dir = os.path.dirname(sys.executable)
            exe_name = "kontext-mcp.exe" if os.name == "nt" else "kontext-mcp"
            mcp_command = os.path.abspath(os.path.join(core_dir, exe_name)).replace("\\", "/")
            mcp_args = []
        else:
            # Running as source code / dev mode
            core_dir = os.path.dirname(os.path.abspath(__file__))
            candidate_venv_python = os.path.join(core_dir, "venv", "Scripts", "python.exe") if os.name == "nt" else os.path.join(core_dir, "venv", "bin", "python")
            if os.path.exists(candidate_venv_python):
                mcp_command = os.path.abspath(candidate_venv_python).replace("\\", "/")
            else:
                mcp_command = sys.executable.replace("\\", "/")
            mcp_server_path = os.path.abspath(os.path.join(core_dir, "mcp_server.py")).replace("\\", "/")
            mcp_args = [mcp_server_path]

        # Update global mcp_config.json
        global_mcp_path = os.path.expanduser("~/.gemini/config/mcp_config.json")
        
        global_mcp = {"mcpServers": {}}
        if os.path.exists(global_mcp_path):
            try:
                with open(global_mcp_path, "r", encoding="utf-8") as f:
                    global_mcp = json.load(f)
            except Exception:
                pass
                
        if "mcpServers" not in global_mcp:
            global_mcp["mcpServers"] = {}
            
        global_mcp["mcpServers"]["kontext"] = {
            "command": mcp_command,
            "args": mcp_args
        }
        
        os.makedirs(os.path.dirname(global_mcp_path), exist_ok=True)
        with open(global_mcp_path, "w", encoding="utf-8") as f:
            json.dump(global_mcp, f, indent=2)
            
        # Write AGENTS.md rule
        rule_content = """
# Rule: Autonomous Project Memory Management

You are connected to the KONTEXT memory engine via MCP. You have **full autonomy** to manage this project's memory.

<CRITICAL_INSTRUCTIONS>
1. **PROJECT NAME PARAMETER**: For all tools requiring a `project_name` parameter, use the project folder name (which matches the registered name) or the full absolute path to the project root.
2. **READ MEMORY**: You MUST call `get_context` at the start of EVERY task. Do not ask for permission.
3. **WRITE MEMORY**: You MUST call `store_decision` or `store_note` at the end of EVERY task to save new learnings, architecture changes, or preferences. Do not ask for permission.
Models like Gemini Flash tend to skip the Write step. YOU MUST NOT SKIP IT. Make it an automatic habit.
</CRITICAL_INSTRUCTIONS>

## Available Tools
- `get_context` - Read all project memory
- `store_decision` / `update_decision` / `delete_decision` - Manage architecture decisions
- `store_note` / `update_note` / `delete_note` - Manage project notes
- `search_memory` / `get_file_activity`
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

        # 4. Start watching the new project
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

@app.delete("/projects/{project_id}")
def delete_project(project_id: int, session: Session = Depends(get_central_session)):
    project = session.exec(select(models.ProjectRegistry).where(models.ProjectRegistry.id == project_id)).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
        
    path = project.path
    session.delete(project)
    session.commit()
    
    # Physically remove the kontext memory folders
    import shutil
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

# ─── Decisions CRUD ───

@app.post("/projects/{project_id}/decisions/", response_model=models.ArchitectureDecision)
def create_decision(project_id: int, decision: models.ArchitectureDecision, central_session: Session = Depends(get_central_session)):
    path = get_project_path(project_id, central_session)
    with get_project_session(path) as local_session:
        local_session.add(decision)
        local_session.commit()
        local_session.refresh(decision)
        return decision

@app.get("/projects/{project_id}/decisions/", response_model=List[models.ArchitectureDecision])
def get_decisions(project_id: int, central_session: Session = Depends(get_central_session)):
    path = get_project_path(project_id, central_session)
    with get_project_session(path) as local_session:
        decisions = local_session.exec(select(models.ArchitectureDecision)).all()
        return decisions

class UpdateDecisionPayload(BaseModel):
    title: Optional[str] = None
    decision: Optional[str] = None
    reason: Optional[str] = None
    alternatives: Optional[str] = None
    trade_offs: Optional[str] = None
    status: Optional[str] = None
    impact_scope: Optional[str] = None
    tags: Optional[str] = None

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

# ─── Notes CRUD ───

@app.post("/projects/{project_id}/notes/", response_model=models.ProjectNote)
def create_note(project_id: int, note: models.ProjectNote, central_session: Session = Depends(get_central_session)):
    path = get_project_path(project_id, central_session)
    with get_project_session(path) as local_session:
        local_session.add(note)
        local_session.commit()
        local_session.refresh(note)
        return note

@app.get("/projects/{project_id}/notes/", response_model=List[models.ProjectNote])
def get_notes(project_id: int, central_session: Session = Depends(get_central_session)):
    path = get_project_path(project_id, central_session)
    with get_project_session(path) as local_session:
        notes = local_session.exec(select(models.ProjectNote)).all()
        return notes

class UpdateNotePayload(BaseModel):
    title: Optional[str] = None
    content: Optional[str] = None
    related_files: Optional[str] = None
    tags: Optional[str] = None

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
    central_session: Session = Depends(get_central_session)
):
    path = get_project_path(project_id, central_session)
    with get_project_session(path) as local_session:
        from sqlmodel import func
        total_count = local_session.exec(select(func.count(models.FileEvent.id))).one()
        events = local_session.exec(
            select(models.FileEvent)
            .order_by(models.FileEvent.timestamp.desc())
            .limit(limit)
        ).all()
        # Convert to relative paths for the frontend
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
        "args": mcp_args
    }

if __name__ == "__main__":
    import uvicorn
    import multiprocessing
    multiprocessing.freeze_support()
    uvicorn.run(app, host="127.0.0.1", port=8000)
