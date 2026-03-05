# Agent Valley — Agents Pixel Visualizer

> Watch your Claude Code agents come to life as pixel-art NPCs working in a cozy developer studio.

![Phaser 3](https://img.shields.io/badge/Phaser-3.87-blue)
![Node.js](https://img.shields.io/badge/Node.js-WebSocket-green)

## What is this?

Agent Valley is a real-time pixel visualizer for [Claude Code](https://claude.ai/claude-code) agent sessions. It watches your local `~/.claude/projects/` JSONL logs and renders each active agent as a Stardew Valley-style NPC sitting at a desk in a pixel-art office.

- **Backend** tails your Claude session logs and broadcasts agent state over WebSocket
- **Frontend** renders a live pixel-art studio where each agent has a named workstation, monitor glow, emote bubbles, and personality
- **Click any agent** to open a floating info panel with live stats and a shortcut to their session file

---

## Screenshot

```
┌──────────────────────────────────────────────────────┐
│  🪟 Window    🕐 Clock    🪟 Window                   │
│                                                      │
│  📚     [Dev] Abigail    [Research] Emily      📚    │
│  📚       ⚙ ~~~~~~~~~~    🔍~~~~~~~~~~         📚    │
│        ┌──────────┐    ┌──────────┐                  │
│        │  DESK    │    │  DESK    │                  │
│        └──────────┘    └──────────┘                  │
│                                                      │
│             🌿 Agent Junimo                          │
│                                                      │
└──────────────────────────────────────────────────────┘
```

---

## Quick Start

```bash
git clone https://github.com/lijam/rpgclaude
cd rpgclaude
bash start-visualizer.sh
```

Open **http://localhost:5173** — the studio auto-connects and populates as Claude agents become active.

### Manual start

```bash
# Terminal 1 — backend
cd backend && npm install && node server.js

# Terminal 2 — frontend
cd frontend && npm install && npm run dev
```

> **Corporate npm registry?** Append `--registry https://registry.npmjs.org` to all `npm install` commands.

---

## Assets Setup

Stardew Valley sprite assets are **not included** in this repo (copyright ConcernedApe). You need to obtain them separately before running.

**Step 1** — Clone the community asset repo:

```bash
git clone https://github.com/Huu-Yuu/StardewValley-Assets
```

Extract `星露谷物语素材.rar` and copy the following files into `frontend/public/assets/`:

| File | Description |
|------|-------------|
| `npc-abigail.png` … `npc-robin.png` | NPC character sprites (one per name) |
| `npc-junimo.png` | Junimo sprite |
| `stardew-tileset.png` | Map/floor tileset |
| `stardew-characters.png` / `stardew-characters-girl.png` | Character spritesheets |
| `interior-tiles.png` | Interior floor/wall tiles |
| `furniture-tiles.png` | Desk, chair, bookshelf tiles |
| `sdv-houses.png` / `sdv-shed.png` / `sdv-silo.png` / `sdv-well.png` | Building decorations |
| `farmer-hair.png` / `farmer-shirts.png` | Farmer appearance layers |
| `characters.png` / `chars_*.png` / `tilemap.png` | Additional spritesheets |

**Kenney assets** (CC0, already included):
- `kenney_roguelike/` — roguelike spritesheet
- `kenney_tinytown/` — town tilemap

---

## Architecture

```
~/.claude/projects/**/*.jsonl   ←── Claude Code writes session logs here
~/.claude/tasks/**/*.jsonl      ←── Agent team task files
         │
         ▼
  backend/server.js             WebSocket :8765 + HTTP :8766
  (chokidar watcher)            broadcasts agent_created / agent_updated / tool_started …
         │
         ▼
  frontend/src/
  ├── scenes/BootScene.js       Asset preload + loading screen
  ├── scenes/WorldScene.js      Main Phaser scene — studio layout, WebSocket consumer
  └── sprites/AgentSprite.js   Per-agent NPC sprite with state machine
```

### Backend (`backend/server.js`)

| Item | Detail |
|------|--------|
| WebSocket | `ws://localhost:8765` — real-time events |
| HTTP API | `http://localhost:8766` — `/agents`, `/health`, `/open-session` |
| Watches | `~/.claude/projects/**/*.jsonl`, `~/.claude/tasks/**/*.{json,jsonl}` |
| Idle cleanup | Agents removed after 5 min of inactivity |
| Session data | Each agent tracks `sessionFile` and `projectDir` for the info panel |

**Event types emitted:**
`snapshot` · `agent_created` · `agent_updated` · `agent_spawned` · `agent_removed` · `tool_started` · `tool_error` · `agent_message` · `heartbeat`

### Frontend (`frontend/src/`)

Built with **Phaser 3** + **Vite**. Floor and wall art are drawn procedurally via HTML5 Canvas API — no external tileset guessing needed.

---

## Studio Layout

```
6 fixed workstations — 3 left column · 3 right column

  x = 4×TILE          x = 15×TILE
  y = 5, 8, 11×TILE   y = 5, 8, 11×TILE

Central corridor: Agent Junimo wanders here
```

### Depth contract (Z-ordering)

| Layer | Depth |
|-------|-------|
| Rug | 8 |
| Chair | 9 |
| Desk surface | 9.5 |
| Agent sprite | 10 |
| Desk front ("sit-in" cover) | 11 |
| Monitor glow | 12 |
| Name label | 100 |
| Badge | 101 |
| Emote | 110 |
| Speech bubble | 120 |
| Progress bar | 9999 |

---

## Agent Personas

Each agent is automatically assigned a Stardew Valley NPC sprite and nickname based on their slot index:

| Index | Nickname |
|-------|----------|
| 0 | Abigail |
| 1 | Emily |
| 2 | Harvey |
| 3 | Haley |
| 4 | Leah |
| 5 | Maru |
| 6 | Sam |
| 7 | Sebastian |
| 8 | Penny |
| 9 | Robin |
| 10 | Junimo |

### Dynamic title (auto-detected from activity)

| Activity keyword | Title shown |
|-----------------|-------------|
| bash / cmd / shell / exec | `[Terminal]` |
| search / grep / find / explor | `[Research]` |
| cod / edit / writ / fix | `[Dev]` |
| plan / design / arch | `[Planner]` |
| read / review / fetch | `[Reader]` |
| spawn / delegat / sub | `[Manager]` |
| _(default)_ | `[Agent]` |

---

## Emote System

| State | Emote | Animation |
|-------|-------|-----------|
| working | ⚙ | Slow pulse |
| thinking | 💭 | Slow pulse |
| success | ⭐ | 2 s then fade + jump + foot sparks |
| error | ❗ | Red fast blink × 7 |

---

## Agent Info Panel

Click any NPC to open a floating info panel:

| Field | Content |
|-------|---------|
| Name | NPC nickname |
| Role | Auto-detected title (Dev / Research / …) |
| Tool | Currently active tool |
| Last msg | Most recent message or command |
| Active | Time since last activity |
| Tools # | Total tool calls in session |
| Errors | Error count |
| Session | Last 2 path segments of the `.jsonl` file |

- **Copy Path** — copies the full session file path to clipboard
- **Open Folder** — calls `/open-session` on the backend, opens Explorer / Finder at the session directory
- Drag by the header to reposition; `✕` to close
- Panel live-updates as the agent works

---

## Agent Junimo

**🌿 Agent Junimo** — a Junimo sprite (orange tint) wanders the central corridor between the two desk columns, randomly sleeping (`z z z`) or ambling around. He's not here to work.

---

## File Reference

```
rpgclaude/
├── start-visualizer.sh          One-command startup
├── backend/
│   └── server.js                JSONL watcher + WebSocket broadcaster + /open-session API
└── frontend/
    ├── index.html               Shell + agent info panel CSS
    ├── vite.config.js
    ├── public/assets/           Stardew Valley sprite assets (PNG)
    └── src/
        ├── main.js              Phaser game config
        ├── scenes/
        │   ├── BootScene.js     Asset preload
        │   └── WorldScene.js    Studio scene, station pool, info panel logic
        └── sprites/
            └── AgentSprite.js   NPC sprite, state machine, emotes, celebrate()
```

---

## Requirements

- **Node.js** ≥ 18
- **Claude Code** installed and actively running sessions (generates the JSONL logs)
- Modern browser (Chrome / Edge / Firefox)

---

## License

MIT
