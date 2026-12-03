#!/usr/bin/env python3
"""
Kontext CLI - HTTP-based memory engine for AI agents
Usage: kontext [command] [options]
"""

import click
import httpx
import os
import sys
import json
from typing import Optional, List
from os import environ as env

DEFAULT_HOST = env.get("KONTEXT_HOST", "127.0.0.1")
DEFAULT_PORT = int(env.get("KONTEXT_PORT", "8000"))

def get_api_url(host: str, port: int) -> str:
    return f"http://{host}:{port}"

@click.group()
@click.option('--host', default=DEFAULT_HOST, help='Kontext API host')
@click.option('--port', default=DEFAULT_PORT, help='Kontext API port')
@click.pass_context
def cli(ctx: click.Context, host: str, port: int):
    """Kontext CLI - HTTP-based memory engine for AI agents."""
    ctx.ensure_object(dict)
    ctx.obj['api_url'] = get_api_url(host, port)

@cli.group()
@click.pass_context
def projects(ctx: click.Context):
    """Project management commands."""
    pass

@projects.command('register', help='Register a project by path')
@click.argument('project_path')
@click.option('--name', default=None, help='Project name (defaults to folder name)')
@click.pass_context
def proj_register(ctx: click.Context, project_path: str, name: Optional[str]):
    api_url = ctx.obj['api_url']
    
    if os.path.exists(project_path):
        normalized = os.path.abspath(project_path).replace("\\", "/")
    else:
        normalized = project_path
    
    try:
        resp = httpx.post(f"{api_url}/projects/register", params={"project_path": normalized})
        if resp.status_code == 200:
            data = resp.json()
            click.echo(f"✓ Registered project: {data.get('name', 'unknown')}")
            click.echo(f"  Path: {data.get('path')}")
            click.echo(f"  ID: {data.get('id')}")
        elif resp.status_code == 400 and "already exists" in resp.text.lower():
            data = resp.json()
            click.echo(f"⚠ Project already registered: {data.get('name', 'unknown')}")
        else:
            click.echo(f"✗ Error: {resp.status_code} - {resp.text}", err=True, color=True)
            sys.exit(1)
    except httpx.ConnectError:
        click.echo(f"✗ Cannot connect to Kontext at {api_url}", err=True, color=True)
        sys.exit(1)

@projects.command('list', help='List all registered projects')
@click.pass_context
def proj_list(ctx: click.Context):
    api_url = ctx.obj['api_url']
    
    try:
        resp = httpx.get(f"{api_url}/projects/")
        resp.raise_for_status()
        projects = resp.json()
        
        if not projects:
            click.echo("No projects registered.")
            return
        
        click.echo(f"{'Name':<30} {'ID':<8} {'Created'}")
        click.echo("-" * 60)
        for p in projects:
            click.echo(f"{p['name']:<30} {p['id']:<8} {p.get('created_at', 'N/A')[:10]}")
    except httpx.ConnectError:
        click.echo(f"✗ Cannot connect to Kontext at {api_url}", err=True, color=True)
        sys.exit(1)

@cli.group()
@click.pass_context
def decisions(ctx: click.Context):
    """Decision management commands."""
    pass

@decisions.command('list', help='List decisions for a project')
@click.argument('project', required=True)
@click.option('--limit', '-n', default=10, help='Max results')
@click.option('--status', default=None, help='Filter by status (Proposed, Approved, Rejected)')
@click.pass_context
def dec_list(ctx: click.Context, project: str, limit: int, status: Optional[str]):
    api_url = ctx.obj['api_url']
    project_id = resolve_project_id(api_url, project)
    
    try:
        params = {"limit": limit}
        if status:
            params["status"] = status
        resp = httpx.get(f"{api_url}/projects/{project_id}/decisions/", params=params)
        resp.raise_for_status()
        decisions = resp.json()
        
        if not decisions:
            click.echo("No decisions found.")
            return
        
        for d in decisions:
            click.echo(f"\n[ID:{d.get('id')}] {d.get('title')}")
            click.echo(f"  Status: {d.get('status', 'Proposed')}")
            click.echo(f"  Decision: {str(d.get('decision', ''))[:100]}...")
            if d.get('tags'):
                click.echo(f"  Tags: {d.get('tags')}")
    except httpx.ConnectError:
        click.echo(f"✗ Cannot connect to Kontext at {api_url}", err=True, color=True)
        sys.exit(1)

@decisions.command('create', help='Create a new decision')
@click.argument('project', required=True)
@click.option('--title', '-t', required=True, help='Decision title')
@click.option('--decision', '-d', required=True, help='Decision summary')
@click.option('--reason', '-r', required=True, help='Reasoning')
@click.option('--alternatives', '-a', default=None, help='Alternatives considered')
@click.option('--trade-offs', default=None, help='Trade-offs')
@click.option('--tags', '-g', default=None, help='Comma-separated tags')
@click.option('--status', default='Proposed', help='Status')
@click.pass_context
def dec_create(ctx: click.Context, project: str, title: str, decision: str, reason: str, 
               alternatives: Optional[str], trade_offs: Optional[str], tags: Optional[str], status: str):
    api_url = ctx.obj['api_url']
    project_id = resolve_project_id(api_url, project)
    
    payload = {
        "title": title,
        "decision": decision,
        "reason": reason,
        "alternatives": alternatives,
        "trade_offs": trade_offs,
        "tags": tags,
        "status": status
    }
    
    try:
        resp = httpx.post(f"{api_url}/projects/{project_id}/decisions/", json=payload)
        resp.raise_for_status()
        data = resp.json()
        click.echo(f"✓ Created decision: {data.get('title')}")
        click.echo(f"  ID: {data.get('id')}")
    except httpx.ConnectError:
        click.echo(f"✗ Cannot connect to Kontext at {api_url}", err=True, color=True)
        sys.exit(1)

@decisions.command('search', help='Search decisions')
@click.argument('project', required=True)
@click.argument('query', required=True)
@click.pass_context
def dec_search(ctx: click.Context, project: str, query: str):
    api_url = ctx.obj['api_url']
    project_id = resolve_project_id(api_url, project)
    
    try:
        resp = httpx.get(f"{api_url}/projects/{project_id}/decisions/search", params={"q": query})
        resp.raise_for_status()
        results = resp.json()
        
        if not results:
            click.echo(f"No results for '{query}'")
            return
        
        for d in results:
            click.echo(f"[ID:{d.get('id')}] {d.get('title')} ({d.get('status')})")
    except httpx.ConnectError:
        click.echo(f"✗ Cannot connect to Kontext at {api_url}", err=True, color=True)
        sys.exit(1)

@cli.group()
@click.pass_context
def notes(ctx: click.Context):
    """Note management commands."""
    pass

@notes.command('list', help='List notes for a project')
@click.argument('project', required=True)
@click.option('--limit', '-n', default=20, help='Max results')
@click.pass_context
def note_list(ctx: click.Context, project: str, limit: int):
    api_url = ctx.obj['api_url']
    project_id = resolve_project_id(api_url, project)
    
    try:
        resp = httpx.get(f"{api_url}/projects/{project_id}/notes/", params={"limit": limit})
        resp.raise_for_status()
        notes = resp.json()
        
        if not notes:
            click.echo("No notes found.")
            return
        
        for n in notes:
            content_preview = n.get('content', '')[:80] + "..." if len(n.get('content', '')) > 80 else n.get('content', '')
            click.echo(f"\n[ID:{n.get('id')}] {n.get('title')}")
            click.echo(f"  {content_preview}")
            if n.get('tags'):
                click.echo(f"  Tags: {n.get('tags')}")
    except httpx.ConnectError:
        click.echo(f"✗ Cannot connect to Kontext at {api_url}", err=True, color=True)
        sys.exit(1)

@notes.command('create', help='Create a new note')
@click.argument('project', required=True)
@click.argument('title', required=True)
@click.argument('content', required=True)
@click.option('--tags', '-g', default=None, help='Comma-separated tags')
@click.option('--related', default=None, help='Related files')
@click.pass_context
def note_create(ctx: click.Context, project: str, title: str, content: str, tags: Optional[str], related: Optional[str]):
    api_url = ctx.obj['api_url']
    project_id = resolve_project_id(api_url, project)
    
    payload = {
        "title": title,
        "content": content,
        "tags": tags,
        "related_files": related
    }
    
    try:
        resp = httpx.post(f"{api_url}/projects/{project_id}/notes/", json=payload)
        resp.raise_for_status()
        data = resp.json()
        click.echo(f"✓ Created note: {data.get('title')}")
        click.echo(f"  ID: {data.get('id')}")
    except httpx.ConnectError:
        click.echo(f"✗ Cannot connect to Kontext at {api_url}", err=True, color=True)
        sys.exit(1)

@cli.command('status', help='Check Kontext server status')
@click.pass_context
def status(ctx: click.Context):
    api_url = ctx.obj['api_url']
    
    try:
        resp = httpx.get(f"{api_url}/")
        resp.raise_for_status()
        data = resp.json()
        click.echo(f"✓ {data.get('status', 'running')} (v{data.get('version', 'unknown')})")
    except httpx.ConnectError:
        click.echo(f"✗ Cannot connect to Kontext at {api_url}", err=True, color=True)
        sys.exit(1)

@cli.command('metrics', help='Show server metrics')
@click.pass_context
def metrics(ctx: click.Context):
    api_url = ctx.obj['api_url']
    
    try:
        resp = httpx.get(f"{api_url}/metrics")
        resp.raise_for_status()
        data = resp.json()
        
        click.echo("Kontext Metrics:")
        click.echo(f"  Central DB Size: {data.get('central_db_size_human', 'unknown')}")
        click.echo(f"  Registered Projects: {data.get('registered_projects', 0)}")
    except httpx.ConnectError:
        click.echo(f"✗ Cannot connect to Kontext at {api_url}", err=True, color=True)
        sys.exit(1)

def resolve_project_id(api_url: str, project: str) -> int:
    if project.isdigit():
        return int(project)
    
    try:
        if os.path.isabs(project) or '/' in project or '\\' in project:
            resp = httpx.get(f"{api_url}/projects/by-path/{project}")
            if resp.status_code == 200:
                return resp.json()['id']
            
            if os.path.isdir(project):
                resp = httpx.post(f"{api_url}/projects/register", params={"project_path": project})
                if resp.status_code in [200, 400]:
                    resp = httpx.get(f"{api_url}/projects/by-path/{project}")
                    if resp.status_code == 200:
                        return resp.json()['id']
        
        resp = httpx.get(f"{api_url}/projects/")
        resp.raise_for_status()
        projects = resp.json()
        for p in projects:
            if p['name'].lower() == project.lower():
                return p['id']
            
        click.echo(f"Project '{project}' not found. Use project ID or path.", err=True, color=True)
        sys.exit(1)
    except httpx.ConnectError:
        click.echo(f"Cannot connect to Kontext at {api_url}", err=True, color=True)
        sys.exit(1)

if __name__ == "__main__":
    cli(obj={})