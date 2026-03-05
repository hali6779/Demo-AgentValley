/**
 * Agent-Chronicles-Visualizer Backend
 * Watches .claude/ session logs and streams events via WebSocket
 */
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');
const { WebSocketServer } = require('ws');
const chokidar = require('chokidar');
const os = require('os');

const WS_PORT = 8765;
const CLAUDE_DIR = path.join(os.homedir(), '.claude');
const PROJECTS_DIR = path.join(CLAUDE_DIR, 'projects');
const TEAMS_DIR = path.join(CLAUDE_DIR, 'tasks');

// On startup: only look at files modified within this window (0 = disabled)
const STARTUP_CUTOFF_MS = 0;
// Remove an agent from display after this much idle time
const REMOVE_AFTER_IDLE_MS = 5 * 60 * 1000;  // 5 minutes of idle → gone

// ─── State ──────────────────────────────────────────────────────────────────
const agents = new Map();         // sessionId → agent state
const fileOffsets = new Map();    // filePath → bytes read
let wss = null;

// ─── WebSocket Server ───────────────────────────────────────────────────────
function startWS() {
  wss = new WebSocketServer({ port: WS_PORT });
  console.log(`[WS] Server listening on ws://localhost:${WS_PORT}`);

  wss.on('connection', (ws) => {
    console.log('[WS] Client connected');

    // Send only currently active agents (non-idle or very recently active)
    const activeAgents = Array.from(agents.values()).filter(isActive);
    ws.send(JSON.stringify({
      type: 'snapshot',
      agents: activeAgents,
      timestamp: Date.now()
    }));

    ws.on('close', () => console.log('[WS] Client disconnected'));
  });
}

function isActive(agent) {
  const idleFor = Date.now() - agent.lastActivity;
  return agent.state !== 'idle' || idleFor < REMOVE_AFTER_IDLE_MS;
}

function removeAgent(id) {
  const agent = agents.get(id);
  if (!agent) return;
  agents.delete(id);
  broadcast({ type: 'agent_removed', agentId: id });
  console.log(`[Agent] Removed (inactive): ${agent.name}`);
}

function broadcast(event) {
  if (!wss) return;
  const data = JSON.stringify(event);
  wss.clients.forEach(ws => {
    if (ws.readyState === 1) ws.send(data);
  });
}

// ─── Agent State Machine ─────────────────────────────────────────────────────
const TOOL_ACTIVITY = {
  Bash: 'coding',
  Write: 'coding',
  Edit: 'coding',
  Read: 'reading',
  Glob: 'reading',
  Grep: 'reading',
  WebSearch: 'searching',
  WebFetch: 'searching',
  Agent: 'spawning',
  TaskCreate: 'planning',
  TaskUpdate: 'planning',
  SendMessage: 'communicating',
  default: 'working'
};

function getOrCreateAgent(sessionId, displayName, filePath = null) {
  if (!agents.has(sessionId)) {
    const projectDir = filePath ? path.basename(path.dirname(filePath)) : null;
    const agent = {
      id: sessionId,
      name: displayName || `Agent-${sessionId.slice(0, 6)}`,
      state: 'idle',
      activity: null,
      currentTool: null,
      messageCount: 0,
      toolCount: 0,
      errorCount: 0,
      createdAt: Date.now(),
      lastActivity: Date.now(),
      children: [],     // sub-agent IDs
      parentId: null,
      lastMessage: '',
      sessionFile: filePath || null,
      projectDir:  projectDir || null,
    };
    agents.set(sessionId, agent);
    broadcast({ type: 'agent_created', agent });
    console.log(`[Agent] Created: ${agent.name}`);
  }
  return agents.get(sessionId);
}

function updateAgent(sessionId, updates) {
  const agent = agents.get(sessionId);
  if (!agent) return;
  Object.assign(agent, updates, { lastActivity: Date.now() });
  broadcast({ type: 'agent_updated', agent: { ...agent } });
}

// ─── JSONL Parser ────────────────────────────────────────────────────────────
function parseJSONLEntry(entry, sessionId, liveMode = true, filePath = null) {
  const { type, message, timestamp } = entry;

  // Determine agent name from session context
  let agentName = entry.agentName || null;

  const agent = getOrCreateAgent(sessionId, agentName, filePath);

  if (type === 'user') {
    const content = message?.content;
    const text = typeof content === 'string' ? content :
                 Array.isArray(content) ? content.map(c => c.text || '').join('') : '';
    if (text) {
      updateAgent(sessionId, {
        state: 'thinking',
        lastMessage: text.slice(0, 100),
        messageCount: agent.messageCount + 1
      });
      broadcast({
        type: 'message',
        from: 'user',
        to: sessionId,
        text: text.slice(0, 200),
        timestamp
      });
    }
  }

  else if (type === 'assistant') {
    const content = message?.content;
    if (!Array.isArray(content)) return;

    for (const block of content) {
      if (block.type === 'tool_use') {
        const toolName = block.name;
        const activity = TOOL_ACTIVITY[toolName] || TOOL_ACTIVITY.default;

        updateAgent(sessionId, {
          state: 'working',
          activity,
          currentTool: toolName,
          toolCount: agent.toolCount + 1
        });

        const event = {
          type: 'tool_started',
          agentId: sessionId,
          tool: toolName,
          activity,
          timestamp
        };

        // Handle Agent spawning (sub-agents)
        if (toolName === 'Agent') {
          const subType = block.input?.subagent_type || 'unknown';
          const desc = block.input?.description || subType;
          event.spawning = { subType, description: desc };
          broadcast(event);

          // Only create placeholders for live (not historical) spawns
          if (liveMode) {
            const subId = `sub-${sessionId.slice(0, 6)}-${Date.now()}`;
            const subAgent = getOrCreateAgent(subId, `${subType}`);
            subAgent.parentId = sessionId;
            agent.children.push(subId);

            broadcast({
              type: 'agent_spawned',
              parentId: sessionId,
              childId: subId,
              subType,
              description: desc
            });

            // Auto-remove placeholder after 10s — real sub-agent appears from its own file
            setTimeout(() => removeAgent(subId), 10000);
          }
        } else {
          broadcast(event);
        }

        // Extract meaningful info from tool input
        if (toolName === 'Bash' && block.input?.command) {
          const cmd = block.input.command.slice(0, 80);
          updateAgent(sessionId, { lastMessage: `$ ${cmd}` });
        } else if (['Write', 'Edit'].includes(toolName) && block.input?.file_path) {
          const fp = path.basename(block.input.file_path);
          updateAgent(sessionId, { lastMessage: `Editing: ${fp}` });
        } else if (toolName === 'SendMessage' && block.input?.content) {
          const msg = block.input.content.slice(0, 100);
          updateAgent(sessionId, { lastMessage: msg });
          broadcast({
            type: 'agent_message',
            from: sessionId,
            to: block.input?.recipient || 'broadcast',
            text: msg
          });
        }

      } else if (block.type === 'text' && block.text) {
        updateAgent(sessionId, {
          state: 'thinking',
          activity: 'thinking',
          currentTool: null,
          lastMessage: block.text.slice(0, 100)
        });
        broadcast({
          type: 'message',
          from: sessionId,
          text: block.text.slice(0, 200),
          timestamp
        });
      }
    }
  }

  else if (type === 'progress') {
    // Progress events indicate ongoing tool execution
    const content = message?.content;
    if (Array.isArray(content)) {
      for (const block of content) {
        if (block.type === 'tool_result') {
          const isError = block.is_error || false;
          if (isError) {
            updateAgent(sessionId, {
              state: 'error',
              activity: 'error',
              errorCount: agent.errorCount + 1
            });
            broadcast({ type: 'tool_error', agentId: sessionId, timestamp });
          } else {
            updateAgent(sessionId, {
              state: 'working',
              activity: agent.activity || 'working'
            });
            broadcast({ type: 'tool_completed', agentId: sessionId, timestamp });
          }
        }
      }
    }
  }

  else if (type === 'system') {
    // Session init or completion signals
    broadcast({ type: 'system_event', agentId: sessionId, data: entry });
  }
}

// ─── File Watcher ────────────────────────────────────────────────────────────
function readNewLines(filePath, sessionId) {
  try {
    const stat = fs.statSync(filePath);
    const offset = fileOffsets.get(filePath) || 0;

    if (stat.size <= offset) return;

    const fd = fs.openSync(filePath, 'r');
    const buffer = Buffer.alloc(stat.size - offset);
    fs.readSync(fd, buffer, 0, buffer.length, offset);
    fs.closeSync(fd);

    fileOffsets.set(filePath, stat.size);

    const newText = buffer.toString('utf8');
    const lines = newText.split('\n').filter(l => l.trim());

    for (const line of lines) {
      try {
        const entry = JSON.parse(line);
        parseJSONLEntry(entry, sessionId, true, filePath);
      } catch (e) {
        // Partial line - will be retried next time
      }
    }
  } catch (e) {
    console.error(`[Watcher] Error reading ${filePath}:`, e.message);
  }
}

function getSessionId(filePath) {
  return path.basename(filePath, '.jsonl');
}

function scanExistingFiles() {
  // Only pick up sessions that are actively running RIGHT NOW (modified in last 3 minutes).
  // Historical sessions are ignored — they will appear naturally as the watcher detects writes.
  const now = Date.now();
  let scanned = 0;

  const scanDir = (dir) => {
    try {
      const entries = fs.readdirSync(dir);
      for (const entry of entries) {
        const full = path.join(dir, entry);
        try {
          const stat = fs.statSync(full);
          if (stat.isDirectory()) {
            scanDir(full);
          } else if (entry.endsWith('.jsonl') && (now - stat.mtimeMs) < STARTUP_CUTOFF_MS) {
            const sessionId = getSessionId(entry);
            const content = fs.readFileSync(full, 'utf8');
            const lines = content.split('\n').filter(l => l.trim());
            // Only parse the last 50 lines (tail of an active session)
            // liveMode=false: skip sub-agent placeholder creation for historical entries
            for (const line of lines.slice(-50)) {
              try { parseJSONLEntry(JSON.parse(line), sessionId, false, full); } catch(e) {}
            }
            fileOffsets.set(full, stat.size);
            scanned++;
          }
        } catch(e) {}
      }
    } catch(e) {}
  };

  scanDir(PROJECTS_DIR);
  scanDir(TEAMS_DIR);

  // After parsing, drop any agents that ended up idle (session was finishing, not starting)
  for (const [id, agent] of agents) {
    if (agent.state === 'idle') {
      agents.delete(id);
    }
  }

  console.log(`[Scanner] Scanned ${scanned} active files → ${agents.size} live agents`);
}

let _watcher = null;

function startWatcher() {
  const watchPaths = [
    path.join(PROJECTS_DIR, '**/*.jsonl'),
    path.join(TEAMS_DIR, '**/*.jsonl'),
    path.join(TEAMS_DIR, '**/*.json'),
  ];

  console.log('[Watcher] Watching:', watchPaths);

  const watcher = chokidar.watch(watchPaths, {
    persistent: true,
    ignoreInitial: true,
    awaitWriteFinish: { stabilityThreshold: 100, pollInterval: 50 },
    usePolling: false,
  });

  watcher.on('change', (filePath) => {
    const sessionId = getSessionId(filePath);
    console.log(`[Watcher] Change detected: ${path.basename(filePath)}`);
    readNewLines(filePath, sessionId);
  });

  watcher.on('add', (filePath) => {
    const sessionId = getSessionId(filePath);
    console.log(`[Watcher] New file: ${path.basename(filePath)}`);
    fileOffsets.set(filePath, 0);
    readNewLines(filePath, sessionId);
  });

  watcher.on('error', (err) => console.error('[Watcher] Error:', err));
  _watcher = watcher;
}

// ─── Heartbeat ────────────────────────────────────────────────────────────────
setInterval(() => {
  const now = Date.now();
  for (const [id, agent] of agents) {
    const idleFor = now - agent.lastActivity;
    // Mark as idle after 15s of no tool activity
    if (agent.state !== 'idle' && idleFor > 15000) {
      updateAgent(id, { state: 'idle', activity: null, currentTool: null });
    }
    // Remove entirely after REMOVE_AFTER_IDLE_MS of idleness
    if (agent.state === 'idle' && idleFor > REMOVE_AFTER_IDLE_MS) {
      removeAgent(id);
    }
  }
  broadcast({ type: 'heartbeat', timestamp: now, agentCount: agents.size });
}, 5000);

// ─── HTTP endpoint for CORS preflight ────────────────────────────────────────
const http = require('http');
const httpServer = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  const reqUrl = new URL(req.url, 'http://localhost');
  const { pathname } = reqUrl;

  if (pathname === '/agents') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ agents: Array.from(agents.values()) }));
  } else if (pathname === '/health') {
    res.writeHead(200);
    res.end('ok');
  } else if (pathname === '/open-session') {
    const id = reqUrl.searchParams.get('id');
    const agent = agents.get(id);
    if (agent?.sessionFile) {
      const dir = path.dirname(agent.sessionFile);
      // Open folder in Explorer (Windows) or file manager (Linux/macOS)
      const cmd = process.platform === 'win32'
        ? `explorer.exe "${dir}"`
        : process.platform === 'darwin'
          ? `open "${dir}"`
          : `xdg-open "${dir}"`;
      exec(cmd, err => { if (err) console.error('[open-session]', err.message); });
      res.writeHead(200); res.end('ok');
    } else {
      res.writeHead(404); res.end('no session file');
    }
  } else {
    res.writeHead(404);
    res.end();
  }
});
httpServer.listen(8766, () => console.log('[HTTP] API at http://localhost:8766'));

// ─── Graceful shutdown ────────────────────────────────────────────────────────
function shutdown() {
  console.log('\n[Boot] Shutting down...');
  if (_watcher) _watcher.close();
  if (wss) wss.close();
  httpServer.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000); // force exit if close hangs
}
process.on('SIGINT',  shutdown);
process.on('SIGTERM', shutdown);

// ─── Boot ─────────────────────────────────────────────────────────────────────
console.log('='.repeat(60));
console.log('  Agent-Chronicles-Visualizer Backend');
console.log('='.repeat(60));
startWS();
scanExistingFiles();
startWatcher();
console.log('[Boot] Ready! Watching for agent activity...');
