#!/bin/bash
# Build and package Kontext for deployment
# Usage: ./build.sh [standalone|http-only]

set -e

echo "Building Kontext..."

# Install dependencies
pip install -r core/requirements.txt --quiet

# Create standalone MCP binary (includes DB access, no HTTP needed)
echo "Building standalone MCP server..."
pyinstaller --onefile \
    --name kontext-mcp \
    --hidden-import=mcp.server.fastmcp \
    --hidden-import=sqlmodel \
    --hidden-import=sqlalchemy \
    --hidden-import=watchdog \
    --hidden-import=sqlite3 \
    core/mcp_server.py

# Create HTTP server binary
echo "Building HTTP server..."
pyinstaller --onefile \
    --name kontext-core \
    --hidden-import=uvicorn \
    --hidden-import=uvicorn.main \
    --hidden-import=uvicorn.protocols \
    --hidden-import=sqlmodel \
    core/main.py

# Copy CLI
echo "Building CLI..."
cp cli/kontext_cli.py dist/kontext
chmod +x dist/kontext

echo ""
echo "Build complete! Output in ./dist/"
ls -la dist/