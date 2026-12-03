#!/usr/bin/env python3
import os
import sys
from typing import Optional, List

from mcp.server.fastmcp import FastMCP
from sqlmodel import SQLModel, Session, select # pyrefly: ignore [missing-import]
from database import central_engine, get_project_session
from models import ProjectRegistry, ArchitectureDecision, ProjectNote, FileEvent, FileRecord
from datetime import datetime

STANDALONE_MODE = os.environ.get("KONTEXT_STANDALONE", "0") == "1"

mcp = FastMCP("Kontext")

def ensure_project_registered(project_name: str) -> Optional[int]:
    """Ensure project is registered, return project_id or None."""
    if not project_name:
        return None
    
    with Session(central_engine) as session:
        if project_name.isdigit():
            project = session.exec(
                select(ProjectRegistry).where(ProjectRegistry.id == int(project_name))
            ).first()
            if project:
                return project.id
            return None
        
        normalized = normalize_path(project_name)
        project = session.exec(
            select(ProjectRegistry).where(ProjectRegistry.path == normalized)
        ).first()
        if project:
            return project.id
        
        if os.path.isdir(normalized):
            folder_name = os.path.basename(normalized)
            new_project = ProjectRegistry(
                name=folder_name,
                path=normalized,
                created_at=datetime.utcnow()
            )
            session.add(new_project)
            try:
                session.commit()
                session.refresh(new_project)
            except Exception:
                session.rollback()
                project = session.exec(
                    select(ProjectRegistry).where(ProjectRegistry.path == normalized)
                ).first()
                return project.id if project else None
            return new_project.id
        else:
            cwd = normalize_path(os.getcwd())
            for p in session.exec(select(ProjectRegistry)):
                if p.path == cwd or cwd.startswith(p.path + "/"):
                    return p.id
            
            cwd_folder = os.path.basename(cwd)
            for p in session.exec(select(ProjectRegistry)):
                if p.name.lower() == project_name.lower():
                    return p.id
            
            for p in session.exec(select(ProjectRegistry)):
                if os.path.basename(p.path).lower() == project_name.lower():
                    return p.id
    
    return None

def normalize_path(path: str) -> str:
    return os.path.abspath(path).replace("\\", "/")

@mcp.tool()
def get_context(project_name: str) -> str:
    """Retrieve the full knowledge context for a project."""
    project_id = ensure_project_registered(project_name)
    if not project_id:
        return f"Project '{project_name}' not found or cannot be accessed."
    
    with Session(central_engine) as session:
        project = session.exec(
            select(ProjectRegistry).where(ProjectRegistry.id == project_id)
        ).first()
        if not project:
            return f"Project '{project_name}' not found."
    
    with get_project_session(project.path) as local_session:
        decisions = local_session.exec(select(ArchitectureDecision)).all()
        notes = local_session.exec(select(ProjectNote)).all()
    
    context = f"Project: {project_name}\n\n"
    context += "═══ Architecture Decisions ═══\n"
    if not decisions:
        context += "(none)\n"
    for d in decisions[:50]:
        context += f"[ID:{d.id}] {d.title} (Status: {d.status})\n"
        context += f"  Decision: {str(d.decision)[:200]}...\n"
        if d.tags:
            context += f"  Tags: {d.tags}\n"
        context += "\n"
        
    context += "═══ Project Notes ═══\n"
    if not notes:
        context += "(none)\n"
    for n in notes[:50]:
        context += f"[ID:{n.id}] {n.title}\n"
        context += f"  Content: {str(n.content)[:200]}...\n"
        if n.tags:
            context += f"  Tags: {n.tags}\n"
        context += "\n"
        
    context += "\n══════════════════════════════════════════════════════════\n"
    context += "CRITICAL: Store new learnings with store_decision or store_note\n"
    
    return context

@mcp.tool()
def store_decision(
    project_name: str,
    title: str,
    decision: str,
    reason: str,
    alternatives: Optional[str] = None,
    trade_offs: Optional[str] = None,
    impact_scope: Optional[str] = None,
    tags: Optional[str] = None,
    status: str = "Proposed"
) -> str:
    """Store a new architecture decision for a project."""
    project_id = ensure_project_registered(project_name)
    if not project_id:
        return f"Project '{project_name}' not found. Try using the full absolute path."
    
    with Session(central_engine) as session:
        project = session.exec(
            select(ProjectRegistry).where(ProjectRegistry.id == project_id)
        ).first()
    
    with get_project_session(project.path) as local_session:
        new_decision = ArchitectureDecision(
            title=title,
            decision=decision,
            reason=reason,
            alternatives=alternatives,
            trade_offs=trade_offs,
            impact_scope=impact_scope,
            tags=tags,
            status=status,
            created_at=datetime.utcnow(),
            updated_at=datetime.utcnow()
        )
        local_session.add(new_decision)
        local_session.commit()
        local_session.refresh(new_decision)
    
    return f"Stored architecture decision [ID:{new_decision.id}]: {title}"

@mcp.tool()
def store_note(
    project_name: str,
    title: str,
    content: str,
    related_files: Optional[str] = None,
    tags: Optional[str] = None
) -> str:
    """Store a project note, rule, or preference."""
    project_id = ensure_project_registered(project_name)
    if not project_id:
        return f"Project '{project_name}' not found. Try using the full absolute path."
    
    with Session(central_engine) as session:
        project = session.exec(
            select(ProjectRegistry).where(ProjectRegistry.id == project_id)
        ).first()
    
    with get_project_session(project.path) as local_session:
        new_note = ProjectNote(
            title=title,
            content=content,
            related_files=related_files,
            tags=tags,
            created_at=datetime.utcnow(),
            updated_at=datetime.utcnow()
        )
        local_session.add(new_note)
        local_session.commit()
        local_session.refresh(new_note)
    
    return f"Stored note [ID:{new_note.id}]: {title}"

@mcp.tool()
def update_decision(
    project_name: str,
    decision_id: int,
    title: Optional[str] = None,
    decision: Optional[str] = None,
    reason: Optional[str] = None,
    alternatives: Optional[str] = None,
    trade_offs: Optional[str] = None,
    impact_scope: Optional[str] = None,
    tags: Optional[str] = None,
    status: Optional[str] = None
) -> str:
    """Update an existing architecture decision by its ID."""
    project_id = ensure_project_registered(project_name)
    if not project_id:
        return f"Project '{project_name}' not found."
    
    with Session(central_engine) as session:
        project = session.exec(
            select(ProjectRegistry).where(ProjectRegistry.id == project_id)
        ).first()
    
    with get_project_session(project.path) as local_session:
        existing = local_session.exec(
            select(ArchitectureDecision).where(ArchitectureDecision.id == decision_id)
        ).first()
        if not existing:
            return f"Decision {decision_id} not found."
        
        if title is not None: existing.title = title
        if decision is not None: existing.decision = decision
        if reason is not None: existing.reason = reason
        if alternatives is not None: existing.alternatives = alternatives
        if trade_offs is not None: existing.trade_offs = trade_offs
        if impact_scope is not None: existing.impact_scope = impact_scope
        if tags is not None: existing.tags = tags
        if status is not None: existing.status = status
        existing.updated_at = datetime.utcnow()
        
        local_session.add(existing)
        local_session.commit()
    
    return f"Updated decision [{decision_id}]: {existing.title}"

@mcp.tool()
def update_note(
    project_name: str,
    note_id: int,
    title: Optional[str] = None,
    content: Optional[str] = None,
    related_files: Optional[str] = None,
    tags: Optional[str] = None
) -> str:
    """Update an existing project note by its ID."""
    project_id = ensure_project_registered(project_name)
    if not project_id:
        return f"Project '{project_name}' not found."
    
    with Session(central_engine) as session:
        project = session.exec(
            select(ProjectRegistry).where(ProjectRegistry.id == project_id)
        ).first()
    
    with get_project_session(project.path) as local_session:
        existing = local_session.exec(
            select(ProjectNote).where(ProjectNote.id == note_id)
        ).first()
        if not existing:
            return f"Note {note_id} not found."
        
        if title is not None: existing.title = title
        if content is not None: existing.content = content
        if related_files is not None: existing.related_files = related_files
        if tags is not None: existing.tags = tags
        existing.updated_at = datetime.utcnow()
        
        local_session.add(existing)
        local_session.commit()
    
    return f"Updated note [{note_id}]: {existing.title}"

@mcp.tool()
def delete_decision(project_name: str, decision_id: int) -> str:
    """Delete an architecture decision by its ID."""
    project_id = ensure_project_registered(project_name)
    if not project_id:
        return f"Project '{project_name}' not found."
    
    with Session(central_engine) as session:
        project = session.exec(
            select(ProjectRegistry).where(ProjectRegistry.id == project_id)
        ).first()
    
    with get_project_session(project.path) as local_session:
        decision = local_session.exec(
            select(ArchitectureDecision).where(ArchitectureDecision.id == decision_id)
        ).first()
        if not decision:
            return f"Decision {decision_id} not found."
        local_session.delete(decision)
        local_session.commit()
    
    return f"Deleted decision [{decision_id}]: {decision.title}"

@mcp.tool()
def delete_note(project_name: str, note_id: int) -> str:
    """Delete a project note by its ID."""
    project_id = ensure_project_registered(project_name)
    if not project_id:
        return f"Project '{project_name}' not found."
    
    with Session(central_engine) as session:
        project = session.exec(
            select(ProjectRegistry).where(ProjectRegistry.id == project_id)
        ).first()
    
    with get_project_session(project.path) as local_session:
        note = local_session.exec(
            select(ProjectNote).where(ProjectNote.id == note_id)
        ).first()
        if not note:
            return f"Note {note_id} not found."
        local_session.delete(note)
        local_session.commit()
    
    return f"Deleted note [{note_id}]: {note.title}"

@mcp.tool()
def search_memory(project_name: str, query: str, category: Optional[str] = None) -> str:
    """Search project memory for decisions and notes matching a keyword."""
    project_id = ensure_project_registered(project_name)
    if not project_id:
        return f"Project '{project_name}' not found."
    
    query_lower = query.lower()
    results = f"Search results for '{query}':\n\n"
    found = 0
    
    with Session(central_engine) as session:
        project = session.exec(
            select(ProjectRegistry).where(ProjectRegistry.id == project_id)
        ).first()
    
    with get_project_session(project.path) as local_session:
        if category != "notes":
            decisions = local_session.exec(select(ArchitectureDecision)).all()
            for d in decisions:
                searchable = f"{d.title} {d.decision} {d.reason} {d.alternatives or ''} {d.trade_offs or ''} {d.tags or ''}".lower()
                if query_lower in searchable:
                    results += f"[DECISION ID:{d.id}] {d.title} ({d.status})\n"
                    results += f"  {str(d.decision)[:100]}...\n\n"
                    found += 1
        
        if category != "decisions":
            notes = local_session.exec(select(ProjectNote)).all()
            for n in notes:
                searchable = f"{n.title} {n.content} {n.tags or ''} {n.related_files or ''}".lower()
                if query_lower in searchable:
                    results += f"[NOTE ID:{n.id}] {n.title}\n"
                    results += f"  {str(n.content)[:100]}...\n\n"
                    found += 1
    
    if found == 0:
        results += "(no matches found)\n"
    else:
        results += f"─── {found} result(s) found ───\n"
    
    return results

@mcp.tool()
def get_file_activity(project_name: str, limit: int = 30) -> str:
    """Get recent file changes for a project."""
    project_id = ensure_project_registered(project_name)
    if not project_id:
        return f"Project '{project_name}' not found."
    
    with Session(central_engine) as session:
        project = session.exec(
            select(ProjectRegistry).where(ProjectRegistry.id == project_id)
        ).first()
    
    with get_project_session(project.path) as local_session:
        events = local_session.exec(
            select(FileEvent)
            .order_by(FileEvent.timestamp.desc())
            .limit(limit)
        ).all()
    
    result = f"Recent file activity for '{project_name}' (last {limit}):\n\n"
    if not events:
        result += "(no file activity recorded)\n"
        return result
    
    for event in events:
        result += f"  [{event.event_type.upper():8s}] {os.path.relpath(event.path, project.path)} @ {event.timestamp}\n"
    
    return result

@mcp.tool()
def search_files(project_name: str, query: str, is_regex: bool = False) -> str:
    """Search for a keyword or regex pattern across project files."""
    project_id = ensure_project_registered(project_name)
    if not project_id:
        return f"Project '{project_name}' not found."
    
    with Session(central_engine) as session:
        project = session.exec(
            select(ProjectRegistry).where(ProjectRegistry.id == project_id)
        ).first()
    
    project_path = project.path if project else project_name
    
    import re
    ignore_dirs = {'.git', '.svn', '.hg', 'node_modules', 'venv', '.venv', '__pycache__', 'dist', 'build', '.next', '.cache', '.kontext', '.cursor', '.idea', '.vscode'}
    ignore_exts = {'.jpg', '.png', '.gif', '.mp4', '.pdf', '.zip', '.tar', '.gz', '.pyc', '.exe', '.dll', '.so', '.o', '.a', '.class', '.jar', '.war', '.sqlite', '.db'}
    
    pattern = re.compile(query) if is_regex else re.compile(re.escape(query))
    
    results = []
    for root, dirs, files in os.walk(project_path):
        dirs[:] = [d for d in dirs if d not in ignore_dirs]
        
        for file in files:
            ext = os.path.splitext(file)[1].lower()
            if ext in ignore_exts:
                continue
                
            file_path = os.path.join(root, file)
            rel_path = os.path.relpath(file_path, project_path)
            
            try:
                with open(file_path, 'r', encoding='utf-8') as f:
                    for line_num, line in enumerate(f, 1):
                        if pattern.search(line):
                            results.append(f"{rel_path}:{line_num}: {line.strip()}")
                            if len(results) >= 100:
                                results.append(f"\n... Reached maximum of 100 matches")
                                return "\n".join(results)
            except Exception:
                pass
    
    if not results:
        return f"No matches found for '{query}'"
    return "\n".join(results)

@mcp.tool()
def read_file(project_name: str, file_path: str, start_line: Optional[int] = None, end_line: Optional[int] = None) -> str:
    """Read the contents of a specific file in the project."""
    project_id = ensure_project_registered(project_name)
    if not project_id:
        return f"Project '{project_name}' not found."
    
    with Session(central_engine) as session:
        project = session.exec(
            select(ProjectRegistry).where(ProjectRegistry.id == project_id)
        ).first()
    
    project_path = project.path if project else project_name
    
    full_path = os.path.normpath(os.path.join(project_path, file_path))
    if not full_path.startswith(os.path.normpath(project_path)):
        return "Error: Cannot read files outside the project directory."
    
    if not os.path.exists(full_path):
        return f"Error: File '{file_path}' does not exist."
    
    if not os.path.isfile(full_path):
        return f"Error: '{file_path}' is not a file."
    
    try:
        with open(full_path, 'r', encoding='utf-8') as f:
            lines = f.readlines()
        
        total_lines = len(lines)
        start = max(1, start_line) if start_line is not None else 1
        end = min(total_lines, end_line) if end_line is not None else total_lines
        
        if start > end:
            return f"Error: start_line ({start}) cannot be greater than end_line ({end})."
            
        content = "".join(lines[start-1:end])
        return f"--- File: {file_path} (Lines {start}-{end} of {total_lines}) ---\n{content}"
    except UnicodeDecodeError:
        return f"Error: '{file_path}' appears to be a binary file and cannot be read as text."
    except Exception as e:
        return f"Error reading file: {e}"

@mcp.tool()
def list_directory(project_name: str, dir_path: str = "") -> str:
    """List the files and folders in a specific directory within the project."""
    project_id = ensure_project_registered(project_name)
    if not project_id:
        return f"Project '{project_name}' not found."
    
    with Session(central_engine) as session:
        project = session.exec(
            select(ProjectRegistry).where(ProjectRegistry.id == project_id)
        ).first()
    
    project_path = project.path if project else project_name
    
    full_path = os.path.normpath(os.path.join(project_path, dir_path))
    if not full_path.startswith(os.path.normpath(project_path)):
        return "Error: Cannot list directories outside the project directory."
    
    if not os.path.exists(full_path):
        return f"Error: Directory '{dir_path}' does not exist."
    
    if not os.path.isdir(full_path):
        return f"Error: '{dir_path}' is not a directory."
    
    entries = os.listdir(full_path)
    dirs = []
    files = []
    
    for entry in entries:
        entry_path = os.path.join(full_path, entry)
        if os.path.isdir(entry_path):
            dirs.append(entry + "/")
        else:
            files.append(entry)
            
    dirs.sort()
    files.sort()
    
    result = f"Directory listing for: {dir_path or '<root>'}\n\n"
    if dirs:
        result += "Directories:\n" + "\n".join(f"  {d}" for d in dirs) + "\n\n"
    if files:
        result += "Files:\n" + "\n".join(f"  {f}" for f in files)
        
    if not dirs and not files:
        result += "(empty directory)"
        
    return result

if __name__ == "__main__":
    SQLModel.metadata.create_all(central_engine)
    mcp.run()