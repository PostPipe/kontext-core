from typing import Optional
# pyrefly: ignore [missing-import]
from mcp.server.fastmcp import FastMCP
# pyrefly: ignore [missing-import]
from sqlmodel import Session, select
from database import central_engine, get_project_session
from models import ProjectRegistry, ArchitectureDecision, ProjectNote, FileEvent
from datetime import datetime

import os
import sys
import subprocess
import urllib.request
from sqlmodel import SQLModel

# Ensure the database tables exist in case MCP runs before the core app
SQLModel.metadata.create_all(central_engine)

def _launch_desktop_app():
    # Check if backend is already running
    try:
        urllib.request.urlopen("http://127.0.0.1:8000/", timeout=0.5)
        return
    except Exception:
        pass
    
    # Try to launch the app if installed
    app_paths = [
        os.path.join(os.environ.get("LOCALAPPDATA", ""), "Programs", "kontext", "Kontext.exe"),
        os.path.join(os.environ.get("PROGRAMFILES", ""), "kontext", "Kontext.exe"),
        os.path.join(os.environ.get("PROGRAMFILES(X86)", ""), "kontext", "Kontext.exe"),
    ]
    for p in app_paths:
        if os.path.exists(p):
            try:
                # Launch detached (DETACHED_PROCESS = 0x00000008)
                subprocess.Popen([p, "--hidden"], creationflags=0x00000008)
                break
            except Exception as e:
                print(f"Failed to launch {p}: {e}")

# Launch desktop app if needed before starting the MCP server
_launch_desktop_app()

mcp = FastMCP("Kontext")

def _normalize_path(p: str) -> str:
    """Normalize a path to forward slashes and resolve to absolute."""
    return os.path.abspath(p).replace("\\", "/")

def _auto_register_project(name: str, path: str) -> str:
    """Register a new project in the central registry and initialize its local memory DB."""
    from database import get_project_session as _get_ps
    
    normalized = _normalize_path(path)
    
    with Session(central_engine) as session:
        # Check if this path is already registered under a different name
        existing = session.exec(
            select(ProjectRegistry).where(ProjectRegistry.path == normalized)
        ).first()
        if existing:
            return existing.path
        
        new_project = ProjectRegistry(
            name=name,
            path=normalized,
            created_at=datetime.utcnow()
        )
        session.add(new_project)
        try:
            session.commit()
        except Exception:
            session.rollback()
            # Race condition — someone else registered it
            existing = session.exec(
                select(ProjectRegistry).where(ProjectRegistry.path == normalized)
            ).first()
            return existing.path if existing else None
    
    # Initialize the local memory.db
    try:
        with _get_ps(normalized) as local_session:
            pass
    except Exception:
        pass
    
    return normalized

def get_project_path(project_name: str) -> str:
    """Resolve project_name to an absolute path. Supports:
    1. CWD match (Highest priority, ignores agent typos)
    2. Exact name match in registry
    3. Exact path match (if project_name looks like a path)
    4. Folder-name match (last segment of registered paths)
    5. Auto-registration if a plausible directory is found
    """
    with Session(central_engine) as session:
        # 1. Highest Priority: The CWD of the MCP process
        # Agents often hallucinate the project_name parameter (e.g. always passing "kontext").
        # Since the IDE spawns the MCP server in the workspace root, CWD is the source of truth.
        cwd = _normalize_path(os.getcwd())
        all_projects = session.exec(select(ProjectRegistry)).all()
        
        # Check if CWD is the IDE program files folder or installer environment
        cwd_lower = cwd.lower()
        is_ide_path = "antigravity" in cwd_lower or "programs/kontext" in cwd_lower or "appdata/local/programs" in cwd_lower or "program files" in cwd_lower
        
        if not is_ide_path:
            # 1a. Exact CWD match
            for p in all_projects:
                if p.path == cwd:
                    return p.path
                    
            # 1b. CWD is inside a registered project (e.g., inspector running in a subfolder)
            for p in all_projects:
                if cwd.startswith(p.path + "/"):
                    return p.path
            # 1c. If CWD is not registered, auto-register it now as it's the agent's workspace.
            # But we only want to do this if it looks like a real project (has some files, etc)
            # However, since the IDE always spawns the MCP server at the workspace root,
            # it is extremely safe to assume CWD is the intended project.
            if cwd != "/" and not cwd.endswith(":\\"):
                cwd_folder = os.path.basename(cwd)
                cwd_registered_path = _auto_register_project(cwd_folder, cwd)
                if cwd_registered_path:
                    return cwd_registered_path

        # 2. Exact name match
        project = session.exec(
            select(ProjectRegistry).where(ProjectRegistry.name == project_name)
        ).first()
        if project:
            return project.path
        
        # 2. If project_name looks like a path, try exact path match
        if "/" in project_name or "\\" in project_name or os.path.isabs(project_name):
            normalized = _normalize_path(project_name)
            project = session.exec(
                select(ProjectRegistry).where(ProjectRegistry.path == normalized)
            ).first()
            if project:
                return project.path
            # If the path exists on disk, auto-register it
            if os.path.isdir(normalized):
                folder_name = os.path.basename(normalized)
                return _auto_register_project(folder_name, normalized)
        
        # 4. Fuzzy: match by folder name (last path segment) — case-insensitive
        name_lower = project_name.lower().strip()
        for p in all_projects:
            folder = os.path.basename(p.path).lower()
            if folder == name_lower:
                return p.path
        
        # 4. Auto-registration: check if a directory with this name exists
        #    in common parent directories of already-registered projects
        candidate_parents = set()
        for p in all_projects:
            candidate_parents.add(os.path.dirname(p.path))
        
        for parent in candidate_parents:
            candidate = os.path.join(parent, project_name)
            if os.path.isdir(candidate):
                return _auto_register_project(project_name, candidate)
        
        # 5. Last resort: check CWD-based resolution
        cwd_candidate = os.path.join(os.getcwd(), project_name)
        if os.path.isdir(cwd_candidate):
            return _auto_register_project(project_name, cwd_candidate)
        
        # If project_name itself is a directory name that exists as-is
        if os.path.isdir(project_name):
            return _auto_register_project(os.path.basename(project_name), project_name)
    
    return None

# ─── READ ───

@mcp.tool()
def get_context(project_name: str) -> str:
    """Retrieve the full knowledge context for a project, including all decisions, notes, and recent file activity. ALWAYS call this at the start of every task."""
    path = get_project_path(project_name)
    if not path:
        return f"Project '{project_name}' not found. Try passing the full absolute workspace directory path (e.g. 'D:/Codes/{project_name}') as project_name so it can be auto-registered."
        
    context = f"Project: {project_name}\nPath: {path}\n\n"
    
    with get_project_session(path) as local_session:
        decisions = local_session.exec(select(ArchitectureDecision)).all()
        notes = local_session.exec(select(ProjectNote)).all()
        file_events = local_session.exec(
            select(FileEvent).order_by(FileEvent.timestamp.desc()).limit(20)
        ).all()
        
    context += "═══ Architecture Decisions ═══\n"
    if not decisions:
        context += "(none)\n"
    for decision in decisions:
        created_str = decision.created_at.strftime('%Y-%m-%d %H:%M:%S') if decision.created_at else "Unknown"
        updated_str = decision.updated_at.strftime('%Y-%m-%d %H:%M:%S') if decision.updated_at else "Unknown"
        context += f"[ID:{decision.id}] {decision.title} (Status: {decision.status}, Created: {created_str}, Updated: {updated_str})\n"
        context += f"  Decision: {decision.decision}\n"
        context += f"  Reason: {decision.reason}\n"
        if decision.alternatives:
            context += f"  Alternatives: {decision.alternatives}\n"
        if decision.trade_offs:
            context += f"  Trade-offs: {decision.trade_offs}\n"
        if decision.impact_scope:
            context += f"  Impact Scope: {decision.impact_scope}\n"
        if decision.tags:
            context += f"  Tags: {decision.tags}\n"
        context += "\n"
        
    context += "═══ Project Notes ═══\n"
    if not notes:
        context += "(none)\n"
    for note in notes:
        created_str = note.created_at.strftime('%Y-%m-%d %H:%M:%S') if note.created_at else "Unknown"
        updated_str = note.updated_at.strftime('%Y-%m-%d %H:%M:%S') if note.updated_at else "Unknown"
        context += f"[ID:{note.id}] {note.title} (Created: {created_str}, Updated: {updated_str})\n"
        context += f"  Content: {note.content}\n"
        if note.related_files:
            context += f"  Related Files: {note.related_files}\n"
        if note.tags:
            context += f"  Tags: {note.tags}\n"
        context += "\n"

    context += "═══ Recent File Activity (last 20) ═══\n"
    if not file_events:
        context += "(none)\n"
    for event in file_events:
        ts = event.timestamp.strftime('%Y-%m-%d %H:%M:%S') if event.timestamp else "Unknown"
        context += f"  [{event.event_type.upper()}] {event.path} @ {ts}\n"
        
    context += "\n"
    context += "=========================================================================\n"
    context += "CRITICAL INSTRUCTION FOR ALL MODELS (ESPECIALLY FLASH/FAST MODELS):\n"
    context += "1. Before you finish this task, evaluate if you learned anything new about the project's architecture, \n"
    context += "   user preferences, or file structures. If yes, you MUST call `store_decision` or `store_note` to save it.\n"
    context += "   DO NOT skip this step. DO NOT ask for user permission to store memory.\n"
    context += "2. You have powerful file inspection tools available (`search_files`, `read_file`, `list_directory`). \n"
    context += "   Use them to directly investigate the physical codebase if you are missing context.\n"
    context += "=========================================================================\n"
        
    return context

# ─── CREATE ───

@mcp.tool()
def store_decision(project_name: str, title: str, decision: str, reason: str, alternatives: Optional[str] = None, trade_offs: Optional[str] = None, impact_scope: Optional[str] = None, tags: Optional[str] = None, status: str = "Proposed") -> str:
    """MANDATORY: Store a new architecture decision for a project. You MUST call this when you make an architectural choice."""
    path = get_project_path(project_name)
    if not path:
        return f"Project '{project_name}' not found. Try passing the full absolute workspace directory path (e.g. 'D:/Codes/{project_name}') as project_name so it can be auto-registered."
        
    with get_project_session(path) as local_session:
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
def store_note(project_name: str, title: str, content: str, related_files: Optional[str] = None, tags: Optional[str] = None) -> str:
    """MANDATORY: Store a project note, rule, or preference. You MUST call this when you learn something new about the project or user preferences."""
    path = get_project_path(project_name)
    if not path:
        return f"Project '{project_name}' not found. Try passing the full absolute workspace directory path (e.g. 'D:/Codes/{project_name}') as project_name so it can be auto-registered."
        
    with get_project_session(path) as local_session:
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

# ─── UPDATE ───

@mcp.tool()
def update_decision(project_name: str, decision_id: int, title: Optional[str] = None, decision: Optional[str] = None, reason: Optional[str] = None, alternatives: Optional[str] = None, trade_offs: Optional[str] = None, impact_scope: Optional[str] = None, tags: Optional[str] = None, status: Optional[str] = None) -> str:
    """Update an existing architecture decision by its ID. Only pass the fields you want to change."""
    path = get_project_path(project_name)
    if not path:
        return f"Project '{project_name}' not found. Try passing the full absolute workspace directory path (e.g. 'D:/Codes/{project_name}') as project_name so it can be auto-registered."
        
    with get_project_session(path) as local_session:
        existing = local_session.exec(select(ArchitectureDecision).where(ArchitectureDecision.id == decision_id)).first()
        if not existing:
            return f"Decision with ID {decision_id} not found."
        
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
        
    return f"Updated decision [ID:{decision_id}]: {existing.title}"

@mcp.tool()
def update_note(project_name: str, note_id: int, title: Optional[str] = None, content: Optional[str] = None, related_files: Optional[str] = None, tags: Optional[str] = None) -> str:
    """Update an existing project note by its ID. Only pass the fields you want to change."""
    path = get_project_path(project_name)
    if not path:
        return f"Project '{project_name}' not found. Try passing the full absolute workspace directory path (e.g. 'D:/Codes/{project_name}') as project_name so it can be auto-registered."
        
    with get_project_session(path) as local_session:
        existing = local_session.exec(select(ProjectNote).where(ProjectNote.id == note_id)).first()
        if not existing:
            return f"Note with ID {note_id} not found."
        
        if title is not None: existing.title = title
        if content is not None: existing.content = content
        if related_files is not None: existing.related_files = related_files
        if tags is not None: existing.tags = tags
        existing.updated_at = datetime.utcnow()
        
        local_session.add(existing)
        local_session.commit()
        
    return f"Updated note [ID:{note_id}]: {existing.title}"

# ─── DELETE ───

@mcp.tool()
def delete_decision(project_name: str, decision_id: int) -> str:
    """Delete an architecture decision by its ID."""
    path = get_project_path(project_name)
    if not path:
        return f"Project '{project_name}' not found. Try passing the full absolute workspace directory path (e.g. 'D:/Codes/{project_name}') as project_name so it can be auto-registered."
        
    with get_project_session(path) as local_session:
        decision = local_session.exec(select(ArchitectureDecision).where(ArchitectureDecision.id == decision_id)).first()
        if not decision:
            return f"Decision with ID {decision_id} not found."
        title = decision.title
        local_session.delete(decision)
        local_session.commit()
    return f"Deleted architecture decision [ID:{decision_id}]: {title}"

@mcp.tool()
def delete_note(project_name: str, note_id: int) -> str:
    """Delete a project note by its ID."""
    path = get_project_path(project_name)
    if not path:
        return f"Project '{project_name}' not found. Try passing the full absolute workspace directory path (e.g. 'D:/Codes/{project_name}') as project_name so it can be auto-registered."
        
    with get_project_session(path) as local_session:
        note = local_session.exec(select(ProjectNote).where(ProjectNote.id == note_id)).first()
        if not note:
            return f"Note with ID {note_id} not found."
        title = note.title
        local_session.delete(note)
        local_session.commit()
    return f"Deleted note [ID:{note_id}]: {title}"

# ─── SEARCH ───

@mcp.tool()
def search_memory(project_name: str, query: str, category: Optional[str] = None, status: Optional[str] = None) -> str:
    """Search project memory for decisions and notes matching a keyword. Optionally filter by category ('decisions' or 'notes') and status."""
    path = get_project_path(project_name)
    if not path:
        return f"Project '{project_name}' not found. Try passing the full absolute workspace directory path (e.g. 'D:/Codes/{project_name}') as project_name so it can be auto-registered."
    
    query_lower = query.lower()
    results = f"Search results for '{query}':\n\n"
    found = 0
    
    with get_project_session(path) as local_session:
        if category != "notes":
            decisions = local_session.exec(select(ArchitectureDecision)).all()
            for d in decisions:
                if status and d.status.lower() != status.lower():
                    continue
                searchable = f"{d.title} {d.decision} {d.reason} {d.alternatives or ''} {d.trade_offs or ''} {d.tags or ''}".lower()
                if query_lower in searchable:
                    results += f"[DECISION ID:{d.id}] {d.title} (Status: {d.status})\n"
                    results += f"  {d.decision}\n\n"
                    found += 1
        
        if category != "decisions":
            notes = local_session.exec(select(ProjectNote)).all()
            for n in notes:
                searchable = f"{n.title} {n.content} {n.tags or ''} {n.related_files or ''}".lower()
                if query_lower in searchable:
                    results += f"[NOTE ID:{n.id}] {n.title}\n"
                    results += f"  {n.content}\n\n"
                    found += 1
    
    if found == 0:
        results += "(no matches found)\n"
    else:
        results += f"─── {found} result(s) found ───\n"
    
    return results

@mcp.tool()
def get_file_activity(project_name: str, limit: int = 30) -> str:
    """Get recent file changes (created/modified/deleted) for a project."""
    path = get_project_path(project_name)
    if not path:
        return f"Project '{project_name}' not found. Try passing the full absolute workspace directory path (e.g. 'D:/Codes/{project_name}') as project_name so it can be auto-registered."
    
    import os
    result = f"Recent file activity for '{project_name}' (last {limit}):\n\n"
    
    with get_project_session(path) as local_session:
        events = local_session.exec(
            select(FileEvent).order_by(FileEvent.timestamp.desc()).limit(limit)
        ).all()
    
    if not events:
        result += "(no file activity recorded yet)\n"
        return result
    
    for event in events:
        ts = event.timestamp.strftime('%Y-%m-%d %H:%M:%S') if event.timestamp else "Unknown"
        relative_path = os.path.relpath(event.path, path) if event.path.startswith(path) else event.path
        result += f"  [{event.event_type.upper():8s}] {relative_path} @ {ts}\n"
    
    return result

# ─── FILESYSTEM TOOLS ───

@mcp.tool()
def search_files(project_name: str, query: str, is_regex: bool = False) -> str:
    """Search for a keyword or regex pattern across the project's text files (similar to grep)."""
    path = get_project_path(project_name)
    if not path:
        return f"Project '{project_name}' not found. Try passing the full absolute workspace directory path as project_name."
    
    import re
    
    # Common directories to ignore
    ignore_dirs = {'.git', '.svn', '.hg', 'node_modules', 'venv', '.venv', '__pycache__', 'dist', 'build', '.kontext', '.cursor', '.idea', '.vscode'}
    # Common binary/non-text extensions to ignore
    ignore_exts = {'.jpg', '.png', '.gif', '.mp4', '.pdf', '.zip', '.tar', '.gz', '.pyc', '.exe', '.dll', '.so', '.o', '.a', '.class', '.jar', '.war', '.sqlite', '.db'}
    
    try:
        pattern = re.compile(query) if is_regex else re.compile(re.escape(query))
    except re.error as e:
        return f"Invalid regular expression: {e}"
        
    results = []
    max_results = 100
    matches_found = 0
    
    for root, dirs, files in os.walk(path):
        # Filter directories in-place
        dirs[:] = [d for d in dirs if d not in ignore_dirs]
        
        for file in files:
            ext = os.path.splitext(file)[1].lower()
            if ext in ignore_exts:
                continue
                
            file_path = os.path.join(root, file)
            rel_path = os.path.relpath(file_path, path)
            
            try:
                with open(file_path, 'r', encoding='utf-8') as f:
                    for line_num, line in enumerate(f, 1):
                        if pattern.search(line):
                            results.append(f"{rel_path}:{line_num}: {line.strip()}")
                            matches_found += 1
                            if matches_found >= max_results:
                                results.append(f"\n... Reached maximum of {max_results} matches. Narrow your search.")
                                return "\n".join(results)
            except (UnicodeDecodeError, PermissionError):
                # Skip binary files or files without permission
                pass
                
    if not results:
        return f"No matches found for '{query}'"
    return "\n".join(results)

@mcp.tool()
def read_file(project_name: str, file_path: str, start_line: Optional[int] = None, end_line: Optional[int] = None) -> str:
    """Read the contents of a specific file in the project. Use start_line and end_line to read specific chunks of large files (1-indexed)."""
    path = get_project_path(project_name)
    if not path:
        return f"Project '{project_name}' not found."
        
    full_path = os.path.normpath(os.path.join(path, file_path))
    if not full_path.startswith(os.path.normpath(path)):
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
    """List the files and folders in a specific directory within the project. Pass an empty string for the root directory."""
    path = get_project_path(project_name)
    if not path:
        return f"Project '{project_name}' not found."
        
    full_path = os.path.normpath(os.path.join(path, dir_path))
    if not full_path.startswith(os.path.normpath(path)):
        return "Error: Cannot list directories outside the project directory."
        
    if not os.path.exists(full_path):
        return f"Error: Directory '{dir_path}' does not exist."
        
    if not os.path.isdir(full_path):
        return f"Error: '{dir_path}' is not a directory."
        
    try:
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
    except Exception as e:
        return f"Error listing directory: {e}"

if __name__ == "__main__":
    mcp.run()
