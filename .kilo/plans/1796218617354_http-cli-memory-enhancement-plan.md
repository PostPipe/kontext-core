# Kontext Enhancement Plan: HTTP CLI + Memory Optimization

## Goal
Transform Kontext into an HTTP-based CLI tool compatible with Splice, while solving memory/context bloat issues in the architecture.

## Current Architecture Analysis

### Existing Components
- **FastAPI Core** (`main.py`): Runs on port 8000, manages projects, decisions, notes
- **MCP Server** (`mcp_server.py`): MCP stdio protocol, wraps core functionality
- **Local SQLite**: Per-project `.kontext/memory.db` + central `~/.kontext/kontext.db`
- **Watcher/Indexer**: File system monitoring with watchdog

### Key Issues
1. **Context Bloat**: `get_context()` dumps ALL decisions/notes into agent context every task
2. **No HTTP CLI**: Only stdio MCP + GUI; needs HTTP endpoints for Splice integration
3. **Unclear Storage Strategy**: Local-only vs cloud hybrid unclear
4. **MCP Duplication**: Two separate binaries when they could share one HTTP service

## Key Design Decisions Needed

### Question 1: Storage Strategy
**Recommendation**: Local-only storage with optional sync
- **Why**: Memory is about project state, not global knowledge
- **Splice Integration**: Works with local files, agents can mount project dirs
- **Cloud Sync Option**: Separate feature, not core requirement

### Question 2: HTTP CLI vs MCP Wrapper
**Recommendation**: Unified HTTP server with CLI wrapper
- Core runs as HTTP server (port configurable)
- CLI tool (`kontext-cli`) wraps HTTP calls for Splice
- MCP server becomes thin wrapper over HTTP

### Question 3: Memory Context Bloat
**Recommendation**: Granular, query-based memory API
- Replace `get_context()` with filtered queries
- Add pagination/limits by default
- Add search by tags, time ranges, keywords

## Proposed Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                        HTTP API Layer                             │
│  ┌─────────────────┐  ┌─────────────────┐  ┌─────────────────┐│
│  │ /projects       │  │ /decisions      │  │ /notes          ││
│  │ /register       │  │ /search         │  │ /search         ││
│  │ /status         │  │ /limit          │  │ /limit          ││
│  └─────────────────┘  └─────────────────┘  └─────────────────┘│
└─────────────────────────────────────────────────────────────────┘
                              │
┌─────────────────────────────────────────────────────────────────┐
│                    Storage Layer                                  │
│  ┌─────────────────┐  ┌─────────────────┐                     │
│  │ Local SQLite    │  │ Optional Redis  │                     │
│  │ memory.db       │  │ (for caching)   │                     │
│  │ Project-scoped  │  │                 │                     │
│  └─────────────────┘  └─────────────────┘                     │
└─────────────────────────────────────────────────────────────────┘
```

## Implementation Plan

### Phase 1: HTTP API Enhancement

#### 1.1 Add Query Parameters to Memory Endpoints
- `GET /projects/{id}/decisions` - Add `limit`, `offset`, `status`, `tag` params
- `GET /projects/{id}/notes` - Add `limit`, `offset`, `tag` params
- Default limit: 50 items (not all)

#### 1.2 Add Search APIs
- `GET /projects/{id}/decisions/search?q=...`
- `GET /projects/{id}/notes/search?q=...`
- Returns structured JSON, not formatted text

#### 1.3 Add Project Registration by Path
- `POST /register/{project_path}` - Register project by path directly
- No need for name/path body, just use path

### Phase 2: CLI Tool

#### 2.1 Create `kontext` CLI (Python Click-based)
```python
kontext register /path/to/project
kontext get-decisions --project /path --limit 10
kontext search --project /path --type decision "authentication"
kontext notes --project /path --list
kontext status
```

#### 2.2 Build for Splice
- Output OpenAPI spec for Splice `splice serve` compatibility
- Ensure all endpoints are documented with OpenAPI 3.0

### Phase 3: MCP Server Refactor

#### 3.1 Simplify MCP Server
- Remove duplicate storage logic
- Call HTTP server endpoints instead of direct DB access
- Optional: Run MCP as plugin loading HTTP base

### Phase 4: File Watcher Optimization

#### 4.1 Add Context Awareness
- Pause watcher during large file changes (gen/ai/)
- Debounce rapid events (1s minimum between events)
- Skip binary files faster

#### 4.2 Add Memory Pressure Handling
- If memory.db > 100MB, warn user
- Add auto-archival for old decisions/notes (>90 days)
- Add cleanup endpoints

### Phase 5: Splice Integration

#### 5.1 Generate Splice Manifest
- Create `splice-manifest.json` with tool definitions
- Map HTTP endpoints to Splice tools

#### 5.2 Documentation
- Add Splice usage examples
- Update README with `splice run kontext` commands

## API Endpoint Specification

### Core Registry
```
POST /projects/register       # Register by absolute path
GET  /projects                # List all projects
DELETE /projects/{id}         # Delete project
```

### Decisions
```
POST   /projects/{id}/decisions          # Create
GET    /projects/{id}/decisions          # List (with limit/offset)
GET    /projects/{id}/decisions/{id}     # Get one
PUT    /projects/{id}/decisions/{id}     # Update
DELETE /projects/{id}/decisions/{id}     # Delete
GET    /projects/{id}/decisions/search   # Search
```

### Notes
```
POST   /projects/{id}/notes              # Create
GET    /projects/{id}/notes              # List
GET    /projects/{id}/notes/{id}         # Get one
PUT    /projects/{id}/notes/{id}         # Update
DELETE /projects/{id}/notes/{id}         # Delete
GET    /projects/{id}/notes/search       # Search
```

### Status/Metadata
```
GET /status                              # Health check
GET /projects/{id}/info                  # Project metadata
GET /metrics                             # Memory usage stats
```

## File Changes Required

1. **core/main.py**: Add new query params, search endpoints, register-by-path
2. **core/models.py**: Add tags field to FileRecord if needed
3. **core/database.py**: Add connection pooling, optimize queries
4. **Create**: `kontext/cli.py` - New CLI tool using Click/Typer
5. **Create**: `kontext/spec.json` - OpenAPI spec for Splice
6. **core/mcp_server.py**: Simplify to thin wrapper
7. **core/watcher.py**: Add debounce and memory pressure handling
8. **core/indexer.py**: Add archival logic

## Testing Strategy

1. Unit tests for API endpoints
2. CLI integration tests
3. Context size benchmark (before/after)
4. Splice compatibility test (`splice serve ./spec.json`)

## Success Metrics

- `get_context()` output reduced by 80% (use filtered queries)
- CLI tool works standalone without GUI
- Splice can `splice serve kontext-spec.json` with 380-token prompt
- Memory.db stays under 10MB for typical projects

## Implementation Status: COMPLETE ✓

### Completed Changes:

1. **core/main.py** - Enhanced with:
   - Pagination (`limit`, `offset`, `status`, `tag` params)
   - Search endpoints (`/decisions/search`, `/notes/search`)
   - Project registration by path (`POST /projects/register`)
   - Project info endpoint (`GET /projects/{id}/info`)
   - Memory metrics endpoint (`GET /metrics`)
   - Splice-compatible spec endpoint (`/splice-spec.json`, `/openapi.json`)

2. **cli/kontext_cli.py** - New CLI tool with:
   - `projects list`, `projects register`
   - `decisions list`, `decisions create`, `decisions search`
   - `notes list`, `notes create`, `notes search`
   - `status`, `metrics`
   - Environment variable support (`KONTEXT_HOST`, `KONTEXT_PORT`)

3. **core/mcp_server.py** - Refactored to:
   - HTTP-based wrapper over the core API
   - Project path auto-resolution
   - Simplified architecture

4. **core/watcher.py** - Enhanced with:
   - Event debouncing (1s default)
   - Memory pressure detection
   - Large file filtering
   - Project statistics

5. **core/indexer.py** - Enhanced with:
   - Auto-archival for old entries (>90 days)
   - Database compaction
   - Event pruning when count exceeds threshold

6. **cli/openapi.json** - Splice-compatible OpenAPI spec (updated for Vercel)

7. **cli/README.md** - CLI documentation with Splice integration guide

8. **api/index.py** - Vercel serverless function with PostgreSQL support

9. **vercel.json** - Vercel deployment configuration

### Vercel Deployment for kontext.postpipe.in

The Vercel function uses an external PostgreSQL database (Neon/Supabase) for persistence.

**Deployment Steps:**
```bash
# 1. Get DATABASE_URL from Neon or Supabase
# 2. Set env var in Vercel Dashboard
# 3. Deploy
vercel --prod
```

**User Experience (No App Download):**
```bash
# Users run this in their IDE:
npx @splice-mcp/splice run kontext

# Or add to IDE config:
{
  "mcpServers": {
    "kontext": {
      "command": "npx",
      "args": ["-y", "@splice-mcp/splice", "run", "kontext"]
    }
  }
}
```

**Architecture:**
- Kontext API runs as HTTP server (local or cloud)
- Agents call via Splice's 380-token prompt
- Storage is local SQLite per project (users mount project dirs)
- No separate app installation needed