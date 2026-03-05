#!/usr/bin/env bash
# ╔══════════════════════════════════════════════════════════╗
# ║   Agent-Chronicles-Visualizer — Startup Script          ║
# ╚══════════════════════════════════════════════════════════╝

set -e
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$SCRIPT_DIR/backend"
FRONTEND_DIR="$SCRIPT_DIR/frontend"

# ── Locate Node.js (Windows-aware) ───────────────────────────────────────────
# Try common fixed paths first
for NODE_CANDIDATE in \
  "/c/Program Files/nodejs" \
  "/c/Program Files (x86)/nodejs" \
  "$USERPROFILE/AppData/Roaming/nvm/current" \
  "$LOCALAPPDATA/nvm" \
  "/c/ProgramData/chocolatey/bin" \
  "/c/Users/lijam/AppData/Roaming/nvm/v20.11.0" \
  "/c/Users/lijam/AppData/Roaming/nvm/v18.20.0"; do
  if [ -f "$NODE_CANDIDATE/node.exe" ] || [ -f "$NODE_CANDIDATE/node" ]; then
    export PATH="$NODE_CANDIDATE:$PATH"
    break
  fi
done

# If still not found, try Windows where.exe
if ! command -v node &>/dev/null 2>&1; then
  WIN_NODE=$(cmd.exe /c "where node" 2>/dev/null | head -1 | tr -d '\r\n')
  if [ -n "$WIN_NODE" ]; then
    WIN_DIR=$(dirname "$WIN_NODE")
    # Convert Windows path to bash path: C:\foo → /c/foo
    BASH_DIR=$(echo "$WIN_DIR" | sed 's|\\|/|g; s|^\([A-Za-z]\):|/\L\1|')
    export PATH="$BASH_DIR:$PATH"
  fi
fi

# Colors
GREEN='\033[0;32m'
CYAN='\033[0;36m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

echo ""
echo -e "${CYAN}╔══════════════════════════════════════════════════════════╗${NC}"
echo -e "${CYAN}║  ⚔  Agent-Chronicles-Visualizer  ⚔                      ║${NC}"
echo -e "${CYAN}║     RPG Edition — Claude Agent Viewer                    ║${NC}"
echo -e "${CYAN}╚══════════════════════════════════════════════════════════╝${NC}"
echo ""

# ── Check Node.js ────────────────────────────────────────────────────────────
if ! command -v node &> /dev/null; then
  # Last resort: print debug info
  echo -e "${RED}❌ Node.js not found.${NC}"
  echo "   Searched PATH: $PATH"
  echo "   Try: cmd.exe /c 'where node' to find it, then run:"
  echo "   NODE_PATH=/your/node/dir bash start-visualizer.sh"
  exit 1
fi
NODE_VER=$(node -v)
echo -e "${GREEN}✓ Node.js ${NODE_VER}${NC}"

# ── Install backend deps ─────────────────────────────────────────────────────
echo ""
echo -e "${YELLOW}📦 Installing backend dependencies...${NC}"
cd "$BACKEND_DIR"
if [ ! -d "node_modules" ]; then
  npm install --registry https://registry.npmjs.org --silent
  echo -e "${GREEN}✓ Backend deps installed${NC}"
else
  echo -e "${GREEN}✓ Backend deps already installed${NC}"
fi

# ── Install frontend deps ────────────────────────────────────────────────────
echo ""
echo -e "${YELLOW}📦 Installing frontend dependencies...${NC}"
cd "$FRONTEND_DIR"
if [ ! -d "node_modules" ]; then
  npm install --registry https://registry.npmjs.org --silent
  echo -e "${GREEN}✓ Frontend deps installed${NC}"
else
  echo -e "${GREEN}✓ Frontend deps already installed${NC}"
fi

# ── Kill any existing processes on our ports ─────────────────────────────────
echo ""
echo -e "${YELLOW}🔧 Checking ports...${NC}"
for port in 8765 8766 5173; do
  # Windows-compatible port check
  if command -v netstat &> /dev/null; then
    PID=$(netstat -ano 2>/dev/null | grep ":$port " | grep LISTENING | awk '{print $5}' | head -1)
    if [ -n "$PID" ] && [ "$PID" != "0" ]; then
      echo -e "${YELLOW}  Killing process on port $port (PID: $PID)${NC}"
      taskkill //PID "$PID" //F 2>/dev/null || true
    fi
  fi
done

# ── Start Backend ─────────────────────────────────────────────────────────────
echo ""
echo -e "${CYAN}🚀 Starting backend watcher...${NC}"
cd "$BACKEND_DIR"
node server.js &
BACKEND_PID=$!
echo -e "${GREEN}✓ Backend started (PID: $BACKEND_PID)${NC}"
echo -e "  WebSocket: ${CYAN}ws://localhost:8765${NC}"
echo -e "  HTTP API:  ${CYAN}http://localhost:8766${NC}"

# Wait for backend to be ready
sleep 1

# ── Start Frontend ─────────────────────────────────────────────────────────────
echo ""
echo -e "${CYAN}🎮 Starting Phaser frontend...${NC}"
cd "$FRONTEND_DIR"
npm run dev &
FRONTEND_PID=$!
echo -e "${GREEN}✓ Frontend starting (PID: $FRONTEND_PID)${NC}"

# Wait and open browser
sleep 3
echo ""
echo -e "${CYAN}🌐 Opening browser...${NC}"

# Cross-platform browser open
URL="http://localhost:5173"
if command -v start &> /dev/null; then
  start "$URL" 2>/dev/null || true
elif command -v xdg-open &> /dev/null; then
  xdg-open "$URL" 2>/dev/null || true
elif command -v open &> /dev/null; then
  open "$URL" 2>/dev/null || true
fi

echo ""
echo -e "${GREEN}═══════════════════════════════════════════════════════════${NC}"
echo -e "${GREEN}  🎮 Visualizer is LIVE at: ${CYAN}http://localhost:5173${NC}"
echo -e "${GREEN}  📡 Watching: ~/.claude/projects/**/*.jsonl${NC}"
echo -e "${GREEN}  Press Ctrl+C to stop all services${NC}"
echo -e "${GREEN}═══════════════════════════════════════════════════════════${NC}"
echo ""

# ── Cleanup on exit ────────────────────────────────────────────────────────────
cleanup() {
  echo ""
  echo -e "${YELLOW}Shutting down...${NC}"
  kill $BACKEND_PID 2>/dev/null || true
  kill $FRONTEND_PID 2>/dev/null || true
  echo -e "${GREEN}✓ All services stopped${NC}"
}
trap cleanup EXIT INT TERM

# Keep script alive
wait
