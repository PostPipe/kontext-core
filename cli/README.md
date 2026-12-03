# Kontext CLI

HTTP-based memory engine CLI for AI agents.

## Installation

```bash
pip install click httpx
python cli/kontext_cli.py --help
```

Or run directly:
```bash
python -m cli.kontext_cli --help
```

## Usage

```
kontext [OPTIONS] COMMAND [ARGS]...

Options:
  --host TEXT   Kontext API host  [default: 127.0.0.1]
  --port INTEGER  Kontext API port  [default: 8000]
  --help        Show this message and exit.

Commands:
  decisions    Decision management commands.
  notes        Note management commands.
  projects     Project management commands.
  metrics      Show server metrics.
  status       Check Kontext server status.
```

### Project Commands

```bash
# List all projects
kontext projects list

# Register a new project
kontext projects register /path/to/project --name MyProject

# Get project info
kontext project info 1
kontext project info /path/to/project
```

### Decision Commands

```bash
# List decisions (limited to 10 by default)
kontext decisions list /path/to/project

# Create a decision
kontext decisions create /path/to/project \
  --title "Use SvelteKit" \
  --decision "Adopt SvelteKit for the new app" \
  --reason "Better performance, smaller bundle" \
  --status "Approved" \
  --tags "frontend,framework"

# Search decisions
kontext decisions search /path/to/project "authentication"
```

### Note Commands

```bash
# List notes
kontext notes list /path/to/project

# Create a note
kontext notes create /path/to/project "Setup Guide" "Install dependencies with npm install..." --tags "setup,docs"

# Search notes
kontext notes search /path/to/project "environment"
```

## Splice Integration

### Using with Splice

```bash
# Serve the Kontext API via Splice
splice serve ./cli/openapi.json

# Or use it in an existing Splice bundle
splice add kontext
```

### Splice Manifest

The `cli/openapi.json` file contains a Splice-compatible specification with tool definitions:

- `listProjects` - List all registered projects
- `registerProjectByPath` - Register a project by path
- `getProjectInfo` - Get project info and memory stats
- `searchDecisions` - Search decisions by keyword
- `createDecision` - Create an architecture decision
- `searchNotes` - Search notes by keyword
- `createNote` - Create a project note
- `getFileActivity` - Get recent file activity

## Environment Variables

- `KONTEXT_HOST` - API host (default: 127.0.0.1)
- `KONTEXT_PORT` - API port (default: 8000)

## Memory Context Optimization

The API uses pagination for all list operations:
- Default limit: 50 items
- Maximum limit: 200 items
- Use search endpoints instead of full context dumps

This keeps agent context within the 1,500 token budget recommended by Splice.