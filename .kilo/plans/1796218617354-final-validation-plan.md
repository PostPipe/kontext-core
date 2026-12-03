# Kontext Implementation Plan: Remaining Tasks

## Status: Implementation Complete, Validation & Deployment Pending

## What's Done
- [x] HTTP API enhancements (pagination, search, metadata)
- [x] Standalone MCP server (no HTTP dependency)
- [x] CLI tool for HTTP API
- [x] Memory pressure handling
- [x] Vercel serverless function

## Remaining Tasks

### 1. Testing & Validation
```bash
# Test HTTP server starts
cd core && uvicorn main:app --port 8000 --reload

# Test CLI
python cli/kontext_cli.py status --host 127.0.0.1 --port 8000

# Test MCP standalone mode
KONTEXT_STANDALONE=1 python core/mcp_server.py
```

### 2. Build Standalone Binaries
```bash
# Install PyInstaller
pip install pyinstaller

# Build Windows exe (unsigned - users click through SmartScreen)
pyinstaller --onefile \
  --hidden-import=main \
  --hidden-import=uvicorn \
  --hidden-import=fastapi \
  --hidden-import=sqlmodel \
  core/main.py \
  --name kontext-server

# Build MCP server
pyinstaller --onefile \
  --hidden-import=mcp_server \
  core/mcp_server.py \
  --name kontext-mcp
```

### 3. GitHub Release Setup
Create `.github/workflows/release.yml`:
```yaml
name: Release
on:
  push:
    tags: ['v*']

jobs:
  build:
    runs-on: ${{ matrix.os }}
    strategy:
      matrix:
        os: [ubuntu-latest, windows-latest, macos-latest]
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with: {python-version: '3.11'}
      - run: pip install pyinstaller
      - run: pyinstaller --onefile core/main.py --name kontext-server
      - uses: actions/upload-artifact@v4
        with: {name: kontext-${{ matrix.os }}}
```

### 4. User Documentation
Update README.md with:
- Quick start (single command)
- SmartScreen warning workaround
- CLI usage examples
- MCP integration examples

## Validation Checklist
- [ ] HTTP API responds on port 8000
- [ ] CLI commands work (status, projects, decisions, notes)
- [ ] MCP standalone mode works
- [ ] Windows exe runs (SmartScreen workaround documented)
- [ ] Mac/Linux binaries work
- [ ] OpenAPI spec loads in browser
- [ ] Project database creation works

## Success Criteria
1. User runs `uvicorn main:app --port 8000` → HTTP API available
2. User runs `python kontext_cli.py status` → Returns server status
3. User runs `KONTEXT_STANDALONE=1 python mcp_server.py` → MCP server registers
4. All existing functionality works without errors