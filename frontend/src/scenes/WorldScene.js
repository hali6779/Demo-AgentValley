/**
 * WorldScene — Phase 7: Developer Studio Aesthetic
 *
 * Layout:
 *   - 6 core workstations (3 left / 3 right) with wide central corridor
 *   - Canvas-drawn warm wood floor (no tileset guessing)
 *   - Confirmed furniture-tiles frames from pixel analysis:
 *       Chair:     frames 32,33  (row 1 col 0-1, warm brown)
 *       Desk top:  frames 224,225 (row 7 col 0-1, brown table surface)
 *       Plant:     frames 73-75 + 105-107 (rows 2-3, cols 9-11, pure green 3×2)
 *       Window:    frames 79-81 + 111-113 (rows 2-3, cols 15-17, blue/white 3×2)
 *       Bookshelf: frames 88-90 + 120-122 (rows 2-3, cols 24-26, brown+books)
 *       Clock:     frame 63 (row 1 col 31, grandfather clock)
 *
 * Depth contract per station at sD = yDepth(homeY):
 *   sD - 3.0  rug
 *   sD - 1.5  chair (behind agent)
 *   sD - 0.5  desk surface + monitor  (behind agent, visible above agent waist)
 *   sD        agent (dynamic)
 *   sD + 1.5  desk front strip       (in front of agent → "sit-in" effect)
 */
import AgentSprite from '../sprites/AgentSprite.js';

const WS_URL     = 'ws://localhost:8765';
const MAX_VISIBLE = 12;
const SRC_TILE   = 16;
const SCALE      = 3;
const TILE       = SRC_TILE * SCALE;          // 48 px world
const FURN_SCALE = 3.5;
const FURN_PX    = SRC_TILE * FURN_SCALE;     // 56 px per tile
const HALF       = FURN_PX / 2;              // 28 px
const MAP_W      = 20;
const MAP_H      = 15;

// furniture.png: 512×1024, 16×16 tiles, 32 cols × 64 rows
// frame = row * 32 + col
const F = {
  CHAIR_L:  32,  // row 1 col 0 — chair left half
  CHAIR_R:  33,  // row 1 col 1 — chair right half
  DESK_L:   224, // row 7 col 0 — desk left  (brown table surface)
  DESK_R:   225, // row 7 col 1 — desk right
  PLANT_TL: 73,  // row 2 col 9  — plant top-left   (3×2 composite)
  PLANT_TM: 74,  // row 2 col 10 — plant top-mid
  PLANT_TR: 75,  // row 2 col 11 — plant top-right
  PLANT_BL: 105, // row 3 col 9  — plant bottom-left
  PLANT_BM: 106, // row 3 col 10
  PLANT_BR: 107, // row 3 col 11
  WIN_TL:   79,  // row 2 col 15 — window top-left  (3×2 composite)
  WIN_TM:   80,
  WIN_TR:   81,
  WIN_BL:   111, // row 3 col 15
  WIN_BM:   112,
  WIN_BR:   113,
  SHELF_TL: 88,  // row 2 col 24 — bookshelf top-left (2×2)
  SHELF_TR: 89,
  SHELF_BL: 120, // row 3 col 24
  SHELF_BR: 121,
  CLOCK:    63,  // row 1 col 31 — grandfather clock (single tile)
};

// ── Station pool (6 fixed slots, index 0-5) ────────────────────────────────────
// 0-2: left column (x=4×TILE), 3-5: right column (x=15×TILE)
const ALL_STATIONS = [
  { x:  4*TILE, y:  5*TILE },
  { x:  4*TILE, y:  8*TILE },
  { x:  4*TILE, y: 11*TILE },
  { x: 15*TILE, y:  5*TILE },
  { x: 15*TILE, y:  8*TILE },
  { x: 15*TILE, y: 11*TILE },
];

// ── Y-depth ────────────────────────────────────────────────────────────────────
function yDepth(footY) { return 10 + (footY / (MAP_H * TILE)) * 80; }

// ── Activity → human title (for info panel) ────────────────────────────────────
function titleFor(activity) {
  const a = (activity || '').toLowerCase();
  if (/bash|cmd|terminal|shell|exec|run/.test(a))       return 'Terminal';
  if (/search|query|grep|find|research|explor/.test(a)) return 'Research';
  if (/cod|edit|writ|creat|fix|patch/.test(a))          return 'Dev';
  if (/plan|design|arch/.test(a))                       return 'Planner';
  if (/read|review|fetch|load|parse/.test(a))           return 'Reader';
  if (/spawn|delegat|sub/.test(a))                      return 'Manager';
  return 'Agent';
}

// ── Seeded noise ──────────────────────────────────────────────────────────────
function noise(r, c) {
  const n = Math.sin(r * 127.1 + c * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

// ─────────────────────────────────────────────────────────────────────────────
export default class WorldScene extends Phaser.Scene {
  constructor() {
    super({ key: 'WorldScene' });
    this.agents           = new Map();
    this.agentOrder       = [];
    this.charIdx          = 0;
    this.eventCount       = 0;
    this.mapPixelW        = MAP_W * TILE;
    this.mapPixelH        = MAP_H * TILE;
    this._followTarget    = null;
    this._followLocked    = false;
    this.collisionRects   = [];
    this._stationMonitors = [];
    this.occupiedStations = new Array(ALL_STATIONS.length).fill(false);
    this._panelAgentId    = null;
  }

  isWalkable(px, py) {
    for (const [x1, y1, x2, y2] of this.collisionRects) {
      if (px >= x1 && px <= x2 && py >= y1 && py <= y2) return false;
    }
    return true;
  }

  create() {
    this.add.rectangle(0, 0, this.mapPixelW, this.mapPixelH, 0x1a1008)
      .setOrigin(0, 0).setDepth(-2);
    this._buildMap();
    this._addWorkstations();
    this._addWallDecor();
    this._addCat();
    this._addAmbientDust();
    this._setupCamera();
    this._connectWS();
    this.cameras.main.fadeIn(700);
  }

  update() {
    // Agents are stationary — enforce fixed depth contract each frame
    for (const spr of this.agents.values()) {
      if (!spr.sprite?.active) continue;
      spr.sprite.setDepth(10);
      spr._ring?.setDepth(10.2);
      spr._aura?.setDepth(9.5);
      spr.shadow?.setDepth(8.5);
      // UI labels always above all world geometry
      spr.nameLabel?.setDepth(100);
      spr.badge?.setDepth(101);
      spr._emoteTxt?.setDepth(110);
      spr.bubble?.setDepth(120);
    }
  }

  // ── Map: canvas-drawn warm wood floor (no tileset guessing) ──────────────
  _buildMap() {
    const cw = MAP_W * TILE, ch = MAP_H * TILE;
    this._mapData = null; // no tile type lookup needed

    const canvas = document.createElement('canvas');
    canvas.width = cw; canvas.height = ch;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;

    // 5 plank colours for natural wood variation
    const PLANKS = ['#c9a870', '#b89060', '#d4b67a', '#aa7e4a', '#c4a060'];

    for (let r = 0; r < MAP_H; r++) {
      for (let c = 0; c < MAP_W; c++) {
        const x = c * TILE, y = r * TILE;

        if (r === 0) {
          // Top wall — dark wood panel
          ctx.fillStyle = '#1a1208';
          ctx.fillRect(x, y, TILE, TILE);
          ctx.fillStyle = 'rgba(255,200,80,0.10)';
          ctx.fillRect(x, y + TILE - 3, TILE, 3);
        } else if (r === 1) {
          // Baseboard row
          ctx.fillStyle = '#241810';
          ctx.fillRect(x, y, TILE, TILE);
          // Subtle crown moulding highlight
          ctx.fillStyle = 'rgba(255,220,120,0.12)';
          ctx.fillRect(x, y, TILE, 3);
          ctx.fillStyle = 'rgba(255,200,80,0.08)';
          ctx.fillRect(x, y + TILE - 3, TILE, 3);
        } else {
          // Wood floor plank
          const planIdx = c % PLANKS.length;
          ctx.fillStyle = PLANKS[planIdx];
          ctx.fillRect(x, y, TILE, TILE);

          // Plank seam (left edge)
          ctx.fillStyle = 'rgba(0,0,0,0.14)';
          ctx.fillRect(x, y, 2, TILE);

          // Wood grain lines (deterministic per tile)
          const n1 = noise(r, c);
          const n2 = noise(r + 1, c + 1);
          ctx.fillStyle = 'rgba(0,0,0,0.06)';
          ctx.fillRect(x + Math.floor(n1 * 28 + 8),  y, 1, TILE * 0.55);
          ctx.fillRect(x + Math.floor(n2 * 28 + 20), y + TILE * 0.3, 1, TILE * 0.4);
        }
      }
    }

    // Vignette at bottom
    const grad = ctx.createLinearGradient(0, ch - TILE * 2, 0, ch);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(0,0,0,0.35)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, ch - TILE * 2, cw, TILE * 2);

    this.textures.addCanvas('world-map', canvas);
    this.add.image(0, 0, 'world-map').setOrigin(0, 0).setDepth(0);
  }

  // ── Workstation prefab (one per station) ──────────────────────────────────
  //
  // Visual layers (back → front):
  //   sD-3.0  dark rug rectangle
  //   sD-1.5  chair (2 tiles: CHAIR_L + CHAIR_R)
  //   sD-0.5  desk surface (2 tiles: DESK_L + DESK_R)
  //   sD-0.3  monitor glow (Graphics, inactive dim / active cyan pulse)
  //   sD      agent (dynamic)
  //   sD+1.5  desk front strip (Graphics) ← covers agent lower body
  //
  _addWorkstations() {
    this.collisionRects   = [];
    this._stationMonitors = [];

    const hasFurn = this.textures.exists('furniture-tiles');

    for (let idx = 0; idx < ALL_STATIONS.length; idx++) {
      const { x, y } = ALL_STATIONS[idx];

      // ── Rug  depth 8 ────────────────────────────────────────────────────────
      const rug = this.add.graphics().setDepth(8);
      rug.fillStyle(0x1a1040, 0.82);
      rug.fillRect(x - TILE, y - TILE, 2 * TILE, 2.5 * TILE);
      rug.lineStyle(2, 0x3828aa, 0.80);
      rug.strokeRect(x - TILE + 4, y - TILE + 4, 2 * TILE - 8, 2.5 * TILE - 8);
      rug.lineStyle(1, 0x5040cc, 0.40);
      rug.strokeRect(x - TILE + 10, y - TILE + 10, 2 * TILE - 20, 2.5 * TILE - 20);

      // ── Chair  depth 9 ──────────────────────────────────────────────────────
      const chairY = y + 14;
      if (hasFurn) {
        this.add.image(x - HALF, chairY, 'furniture-tiles', F.CHAIR_L)
          .setScale(FURN_SCALE).setOrigin(0.5, 0.5).setDepth(9);
        this.add.image(x + HALF, chairY, 'furniture-tiles', F.CHAIR_R)
          .setScale(FURN_SCALE).setOrigin(0.5, 0.5).setDepth(9);
      } else {
        this.add.graphics().setDepth(9)
          .fillStyle(0x6a4020, 0.9).fillRect(x - HALF * 2, chairY - 20, HALF * 4, 40);
      }

      // ── Desk surface  depth 9.5 (behind agent — shows tabletop) ─────────────
      const deskSurfY = y - 38;
      if (hasFurn) {
        this.add.image(x - HALF, deskSurfY, 'furniture-tiles', F.DESK_L)
          .setScale(FURN_SCALE).setOrigin(0.5, 0.5).setDepth(9.5);
        this.add.image(x + HALF, deskSurfY, 'furniture-tiles', F.DESK_R)
          .setScale(FURN_SCALE).setOrigin(0.5, 0.5).setDepth(9.5);
      } else {
        const ds = this.add.graphics().setDepth(9.5);
        ds.fillStyle(0x7a4820, 1).fillRect(x - FURN_PX, deskSurfY - 22, FURN_PX * 2, 44);
        ds.lineStyle(2, 0xaa6830, 0.7).strokeRect(x - FURN_PX, deskSurfY - 22, FURN_PX * 2, 44);
      }

      // ── Monitor  depth 12 — centered on desk surface ─────────────────────────
      const monGfx = this.add.graphics().setDepth(12);
      this._drawMonitorGlow(monGfx, x, deskSurfY, false);
      this._stationMonitors.push({ gfx: monGfx, x, y: deskSurfY, active: false, tween: null });

      // ── Desk front strip  depth 11 (in front of agent — "sit-in" effect) ────
      const frontG = this.add.graphics().setDepth(11);
      frontG.fillStyle(0x4a2808, 1);
      frontG.fillRect(x - FURN_PX, y - 22, FURN_PX * 2, 22);
      frontG.fillStyle(0x8a5020, 0.75);
      frontG.fillRect(x - FURN_PX, y - 22, FURN_PX * 2, 3);
      frontG.fillStyle(0x1a0a00, 0.8);
      frontG.fillRect(x - FURN_PX, y - 1, FURN_PX * 2, 2);

      // ── Plant at desk corner  depth 9.8 ─────────────────────────────────────
      if (hasFurn) {
        const plantSide = idx < 3 ? 1 : -1;
        const px = x + plantSide * (FURN_PX * 1.6);
        this.add.image(px, deskSurfY - HALF, 'furniture-tiles', F.PLANT_TM)
          .setScale(FURN_SCALE).setOrigin(0.5, 0.5).setDepth(9.8);
        this.add.image(px, deskSurfY + HALF, 'furniture-tiles', F.PLANT_BM)
          .setScale(FURN_SCALE).setOrigin(0.5, 0.5).setDepth(9.8);
      }
    }
  }

  // ── Wall decorations (windows, bookshelves, clock along top wall) ─────────
  _addWallDecor() {
    const hasFurn = this.textures.exists('furniture-tiles');
    if (!hasFurn) return;

    // Wall decorations sit just below the baseboard (y = 2.2×TILE)
    const wy = 2.4 * TILE;   // visual centre of wall decoration

    // ── Windows (x=6 and x=13 TILE) ─────────────────────────────────────────
    for (const wx of [6 * TILE, 13 * TILE]) {
      const wD = yDepth(wy + FURN_PX);
      [-FURN_PX, 0, FURN_PX].forEach((ox, i) => {
        this.add.image(wx + ox, wy - HALF, 'furniture-tiles', F.WIN_TL + i)
          .setScale(FURN_SCALE).setOrigin(0.5, 0.5).setDepth(wD);
        this.add.image(wx + ox, wy + HALF, 'furniture-tiles', F.WIN_BL + i)
          .setScale(FURN_SCALE).setOrigin(0.5, 0.5).setDepth(wD + 0.01);
      });
    }

    // ── Bookshelves (x=2 and x=17 TILE) ──────────────────────────────────────
    for (const bx of [2 * TILE, 17 * TILE]) {
      const bD = yDepth(wy + FURN_PX);
      this.add.image(bx - HALF, wy - HALF, 'furniture-tiles', F.SHELF_TL)
        .setScale(FURN_SCALE).setOrigin(0.5, 0.5).setDepth(bD);
      this.add.image(bx + HALF, wy - HALF, 'furniture-tiles', F.SHELF_TR)
        .setScale(FURN_SCALE).setOrigin(0.5, 0.5).setDepth(bD);
      this.add.image(bx - HALF, wy + HALF, 'furniture-tiles', F.SHELF_BL)
        .setScale(FURN_SCALE).setOrigin(0.5, 0.5).setDepth(bD + 0.01);
      this.add.image(bx + HALF, wy + HALF, 'furniture-tiles', F.SHELF_BR)
        .setScale(FURN_SCALE).setOrigin(0.5, 0.5).setDepth(bD + 0.01);
    }

    // ── Grandfather clock (x=10 TILE, centre of room top) ─────────────────────
    this.add.image(10 * TILE, wy, 'furniture-tiles', F.CLOCK)
      .setScale(FURN_SCALE).setOrigin(0.5, 0.5).setDepth(yDepth(wy + FURN_PX));
  }

  // ── Monitor glow helpers ──────────────────────────────────────────────────
  _drawMonitorGlow(gfx, x, y, active) {
    gfx.clear();
    if (active) {
      gfx.fillStyle(0x00eeff, 0.22); gfx.fillRect(x - 14, y - 9, 28, 16);
      gfx.lineStyle(1.5, 0x00ffff, 0.70); gfx.strokeRect(x - 14, y - 9, 28, 16);
    } else {
      gfx.fillStyle(0x001a22, 0.55); gfx.fillRect(x - 14, y - 9, 28, 16);
      gfx.lineStyle(1, 0x003344, 0.35); gfx.strokeRect(x - 14, y - 9, 28, 16);
    }
  }

  _setMonitorActive(stationIdx, active) {
    const mon = this._stationMonitors?.[stationIdx];
    if (!mon || mon.active === active) return;
    mon.active = active;
    if (active) {
      if (mon.tween) { mon.tween.remove(); mon.tween = null; }
      const obj = { t: 0.85 };
      mon.tween = this.tweens.add({
        targets: obj, t: 0.15, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut',
        onUpdate: () => {
          mon.gfx.clear();
          mon.gfx.fillStyle(0x00eeff, obj.t * 0.28); mon.gfx.fillRect(mon.x - 14, mon.y - 9, 28, 16);
          mon.gfx.lineStyle(1.5, 0x00ffff, obj.t * 0.88); mon.gfx.strokeRect(mon.x - 14, mon.y - 9, 28, 16);
        },
      });
    } else {
      if (mon.tween) { mon.tween.remove(); mon.tween = null; }
      this._drawMonitorGlow(mon.gfx, mon.x, mon.y, false);
    }
  }

  // ── QA Cat easter egg ─────────────────────────────────────────────────────
  _addCat() {
    const cx = 10 * TILE, cy = 7 * TILE;
    const hasTex = this.textures.exists('npc-junimo');

    this._catSprite = hasTex
      ? this.add.sprite(cx, cy, 'npc-junimo', 1).setScale(2.8).setTint(0xffbb66).setDepth(15)
      : this.add.ellipse(cx, cy, 30, 30, 0xffbb66).setDepth(15);

    this._catLabel = this.add.text(cx, cy - 68, '🌿 Agent Junimo', {
      fontFamily: "'Press Start 2P', monospace", fontSize: '10px',
      color: '#ffeebb', stroke: '#000000', strokeThickness: 3,
    }).setOrigin(0.5, 1).setDepth(100);

    this.time.delayedCall(800, () => this._catWander());
  }

  _catWander() {
    if (!this._catSprite?.active) return;
    const hasTex = this.textures.exists('npc-junimo');

    if (Math.random() < 0.35) {
      // Sleep — show drifting zzz
      if (hasTex) this._catSprite.setFrame(1);
      const zzz = this.add.text(this._catSprite.x + 8, this._catSprite.y - 40, 'z z z', {
        fontFamily: 'monospace', fontSize: '10px', color: '#99ccff',
      }).setOrigin(0, 1).setDepth(100).setAlpha(0.85);
      this.tweens.add({
        targets: zzz, y: zzz.y - 22, alpha: 0, duration: 2200, ease: 'Linear',
        onComplete: () => {
          zzz.destroy();
          this.time.delayedCall(Phaser.Math.Between(1200, 3500), () => this._catWander());
        },
      });
    } else {
      // Wander to a random spot in the central corridor (between the two desk columns)
      const nx = Phaser.Math.Between(6 * TILE, 14 * TILE);
      const ny = Phaser.Math.Between(4 * TILE, 11 * TILE);
      const dur = Phaser.Math.Between(1800, 3800);

      // Always use frame 1 (safe junimo idle — layout varies by sheet)
      if (hasTex) this._catSprite.setFrame(1);

      this.tweens.add({ targets: this._catSprite, x: nx, duration: dur, ease: 'Linear' });
      this.tweens.add({
        targets: this._catSprite, y: ny, duration: dur, ease: 'Linear',
        onUpdate: () => {
          this._catSprite.setDepth(10 + this._catSprite.y / (MAP_H * TILE) * 4);
          this._catLabel.setPosition(this._catSprite.x, this._catSprite.y - 68);
        },
        onComplete: () => this.time.delayedCall(Phaser.Math.Between(400, 1800), () => this._catWander()),
      });
    }
  }

  // ── Ambient dust (warm golden motes) ─────────────────────────────────────
  _addAmbientDust() {
    const DUST = [0xffe4a0, 0xffd060, 0xfff0cc, 0xffdd80, 0xffeebb];
    for (let i = 0; i < 22; i++) {
      const x = Phaser.Math.Between(TILE * 2, this.mapPixelW - TILE * 2);
      const y = Phaser.Math.Between(TILE * 3, this.mapPixelH - TILE * 2);
      const sz  = Phaser.Math.Between(1, 3);
      const dot = this.add.image(x, y, 'particle-dot')
        .setDisplaySize(sz, sz)
        .setAlpha(Phaser.Math.FloatBetween(0.04, 0.16))
        .setTint(Phaser.Math.RND.pick(DUST)).setDepth(1.5);
      this.tweens.add({
        targets: dot,
        x: x + Phaser.Math.Between(-30, 30), y: y + Phaser.Math.Between(-20, 20),
        alpha: { from: dot.alpha, to: 0 }, duration: Phaser.Math.Between(8000, 22000),
        yoyo: true, repeat: -1, ease: 'Sine.easeInOut', delay: Phaser.Math.Between(0, 10000),
      });
    }
  }

  // ── Camera ────────────────────────────────────────────────────────────────
  _setupCamera() {
    this.cameras.main.setBounds(0, 0, this.mapPixelW, this.mapPixelH);
    const autoZoom = Math.min(this.scale.width / this.mapPixelW, this.scale.height / this.mapPixelH) * 0.92;
    this.cameras.main.setZoom(Phaser.Math.Clamp(autoZoom, 0.6, 2.0));
    this.cameras.main.centerOn(this.mapPixelW / 2, this.mapPixelH / 2);
    this.input.on('pointermove', (ptr) => {
      if (ptr.isDown) {
        this._followLocked = true;
        this.cameras.main.scrollX -= ptr.velocity.x / 2;
        this.cameras.main.scrollY -= ptr.velocity.y / 2;
      }
    });
    this.input.on('wheel', (_p, _o, _dx, dy) => {
      this.cameras.main.setZoom(Phaser.Math.Clamp(this.cameras.main.zoom - dy * 0.001, 0.4, 3.0));
    });
    this.input.on('pointerdown', (ptr) => {
      if (ptr.event.detail === 2) { this._followLocked = false; this._updateCameraFollow(); }
    });
  }

  _updateCameraFollow(immediate = false) {
    if (this._followLocked || this.agents.size === 0) return;
    let best = null, bestTime = 0;
    for (const spr of this.agents.values()) {
      const t = spr.agentData?.lastActivity || 0;
      if (t > bestTime) { bestTime = t; best = spr; }
    }
    if (!best || best === this._followTarget) return;
    this._followTarget = best;
    const cam = this.cameras.main;
    const cx  = best.sprite.x - (cam.width / cam.zoom) / 2;
    const cy  = best.sprite.y - (cam.height / cam.zoom) / 2;
    if (immediate) { cam.setScroll(cx, cy); }
    else { this.tweens.add({ targets: cam, scrollX: cx, scrollY: cy, duration: 1200, ease: 'Power2' }); }
  }

  // ── WebSocket ─────────────────────────────────────────────────────────────
  _connectWS() {
    try {
      this._ws = new WebSocket(WS_URL);
      this._ws.onopen    = () => { this._wsStatus(true);  this._log('Connected', 'success'); };
      this._ws.onmessage = (ev) => this._onEvent(JSON.parse(ev.data));
      this._ws.onclose   = () => { this._wsStatus(false); this.time.delayedCall(3000, () => this._connectWS()); };
      this._ws.onerror   = () => {};
    } catch (_) { this.time.delayedCall(3000, () => this._connectWS()); }
  }

  _onEvent(ev) {
    this.eventCount++;
    this._updateHUD();
    switch (ev.type) {
      case 'snapshot': {
        this._log(`History: ${ev.agents.length} agents`, 'success');
        const sorted = [...ev.agents].sort((a, b) => (b.lastActivity || 0) - (a.lastActivity || 0));
        sorted.slice(0, MAX_VISIBLE).forEach(a => this._getOrCreate(a));
        break;
      }
      case 'agent_created':  this._getOrCreate(ev.agent); break;
      case 'agent_updated':  this._updateSprite(ev.agent); break;
      case 'agent_spawned': {
        const p = this.agents.get(ev.parentId), c = this.agents.get(ev.childId);
        if (p && c) p.drawConnectionTo(c);
        this._log(`↳ ${ev.subType} — ${(ev.description || '').slice(0, 38)}`, 'spawn');
        break;
      }
      case 'agent_removed':  this._removeAgent(ev.agentId); break;
      case 'tool_started':   this._log(`[${ev.agentId.slice(0,8)}] ⚙ ${ev.tool}`, 'tool'); break;
      case 'tool_error': {
        this._log(`[${ev.agentId.slice(0,8)}] ❌ error`, 'error');
        const s = this.agents.get(ev.agentId);
        if (s) s.setState('error');
        break;
      }
      case 'message': {
        const s = this.agents.get(ev.from);
        if (s && ev.text) s.showMessage(ev.text.slice(0, 70));
        break;
      }
      case 'agent_message': {
        const from = this.agents.get(ev.from), to = this.agents.get(ev.to);
        if (from) from.showMessage(ev.text?.slice(0, 60));
        if (from && to) from.drawConnectionTo(to);
        this._log(`💬 ${ev.from.slice(0,8)} → ${ev.to}: ${(ev.text || '').slice(0, 35)}`, 'msg');
        break;
      }
      case 'heartbeat': this._updateHUD(); break;
    }
  }

  // ── Agent management ──────────────────────────────────────────────────────
  _getOrCreate(data) {
    if (this.agents.has(data.id)) return this.agents.get(data.id);
    if (this.agentOrder.length >= MAX_VISIBLE) {
      const oldest = this.agentOrder.shift();
      const old = this.agents.get(oldest);
      if (old) { old.destroy(); this.agents.delete(oldest); }
    }
    const stationIdx = this.occupiedStations.findIndex(v => !v);
    if (stationIdx === -1) {
      this._log(`Studio full — ${data.name} rejected`, 'error');
      return null;
    }
    this.occupiedStations[stationIdx] = true;
    const station = ALL_STATIONS[stationIdx];

    const spr = new AgentSprite(this, station.x, station.y, data, this.charIdx++, stationIdx);
    this.agents.set(data.id, spr);
    this.agentOrder.push(data.id);

    // Click sprite → open info panel
    spr.sprite.setInteractive(
      new Phaser.Geom.Rectangle(-16, -48, 32, 48),
      Phaser.Geom.Rectangle.Contains
    );
    spr.sprite.on('pointerdown', (ptr) => {
      this._showAgentPanel(data.id, ptr.event.clientX, ptr.event.clientY);
    });

    spr.sprite.setAlpha(0).setScale(0.1);
    this.tweens.add({ targets: spr.sprite, alpha: 1, scaleX: 3.5, scaleY: 3.5, duration: 400, ease: 'Back.easeOut' });

    if (data.state) {
      const s = data.state === 'working' ? (data.activity || 'working') : data.state;
      spr.setState(s);
    }
    this._log(`${data.name} → station ${stationIdx}`, 'spawn');
    this._updateCameraFollow();
    this._updateHUD();
    return spr;
  }

  _updateSprite(data) {
    const spr = this.agents.get(data.id);
    if (spr) {
      spr.updateData(data);
      spr.agentData.lastActivity = Date.now();
      if (data.state && data.state !== 'idle') this._updateCameraFollow();
      if (this._panelAgentId === data.id) this._refreshPanel(data.id);
    } else {
      this._getOrCreate(data);
    }
  }

  _removeAgent(id) {
    const spr = this.agents.get(id);
    if (!spr) return;
    this._log(`${spr.name} left`, 'msg');
    if (this._panelAgentId === id) this._hideAgentPanel();
    if (spr._stationIdx !== undefined) {
      this._setMonitorActive(spr._stationIdx, false);
      this.occupiedStations[spr._stationIdx] = false;
    }
    this.tweens.add({
      targets: spr.sprite, alpha: 0, scaleX: 0, scaleY: 0, duration: 500, ease: 'Back.easeIn',
      onComplete: () => {
        spr.destroy(); this.agents.delete(id);
        const i = this.agentOrder.indexOf(id);
        if (i !== -1) this.agentOrder.splice(i, 1);
        this._updateHUD();
      },
    });
    [spr.nameLabel, spr.badge, spr.bubble, spr.shadow]
      .forEach(o => { if (o) this.tweens.add({ targets: o, alpha: 0, duration: 300 }); });
  }

  // ── HUD ───────────────────────────────────────────────────────────────────
  _wsStatus(ok) {
    const el = document.getElementById('ws-status');
    const tx = document.getElementById('ws-text');
    if (el) el.className = ok ? 'connected' : '';
    if (tx) tx.textContent = ok ? 'live' : 'reconnecting…';
  }

  _updateHUD() {
    const ac = document.getElementById('agent-count');
    const ec = document.getElementById('event-count');
    if (ac) ac.textContent = this.agents.size;
    if (ec) ec.textContent = this.eventCount;
  }

  _log(text, cls = '') {
    const panel = document.getElementById('log-panel');
    if (!panel) return;
    const ts  = new Date().toTimeString().slice(0, 8);
    const div = Object.assign(document.createElement('div'), {
      className: `log-entry ${cls}`, textContent: `[${ts}] ${text}`,
    });
    panel.appendChild(div);
    panel.scrollTop = panel.scrollHeight;
    while (panel.children.length > 200) panel.removeChild(panel.firstChild);
  }

  // ── Agent Info Panel ──────────────────────────────────────────────────────
  _fmtElapsed(ms) {
    if (ms < 60000)   return `${Math.floor(ms / 1000)}s ago`;
    if (ms < 3600000) return `${Math.floor(ms / 60000)}m ago`;
    return `${Math.floor(ms / 3600000)}h ago`;
  }

  _getOrCreatePanel() {
    let panel = document.getElementById('agent-panel');
    if (!panel) {
      panel = document.createElement('div');
      panel.id = 'agent-panel';
      panel.innerHTML = `
        <div id="ap-header">
          <div id="ap-title">Agent Info</div>
          <div id="ap-close">✕</div>
        </div>
        <div id="ap-body">
          <div class="ap-status">
            <div class="ap-dot idle" id="ap-dot"></div>
            <span class="ap-state-text" id="ap-state">idle</span>
          </div>
          <div class="ap-row"><span class="ap-lbl">Name</span><span class="ap-val hi" id="ap-name">—</span></div>
          <div class="ap-row"><span class="ap-lbl">Role</span><span class="ap-val" id="ap-role">—</span></div>
          <div class="ap-row"><span class="ap-lbl">Tool</span><span class="ap-val" id="ap-tool">—</span></div>
          <div class="ap-row"><span class="ap-lbl">Last msg</span><span class="ap-val" id="ap-msg">—</span></div>
          <div class="ap-row"><span class="ap-lbl">Active</span><span class="ap-val dim" id="ap-active">—</span></div>
          <div class="ap-row"><span class="ap-lbl">Tools #</span><span class="ap-val" id="ap-tools">0</span></div>
          <div class="ap-row"><span class="ap-lbl">Errors</span><span class="ap-val" id="ap-errors">0</span></div>
          <div class="ap-row"><span class="ap-lbl">Session</span><span class="ap-val dim" id="ap-session">—</span></div>
        </div>
        <div id="ap-footer">
          <div class="ap-btn" id="ap-copy">Copy Path</div>
          <div class="ap-btn" id="ap-open">Open Folder</div>
        </div>
      `;
      document.body.appendChild(panel);
      this._makePanelDraggable(panel);
    }
    document.getElementById('ap-close').onclick = () => this._hideAgentPanel();
    return panel;
  }

  _showAgentPanel(agentId, clientX, clientY) {
    this._panelAgentId = agentId;
    const panel = this._getOrCreatePanel();
    // Position near click, clamped to viewport
    const pw = 280, ph = 330;
    const x = Math.min(clientX + 10, window.innerWidth  - pw - 8);
    const y = Math.min(clientY + 10, window.innerHeight - ph - 8);
    panel.style.left    = x + 'px';
    panel.style.top     = y + 'px';
    panel.style.display = 'block';
    this._refreshPanel(agentId);
  }

  _hideAgentPanel() {
    this._panelAgentId = null;
    const panel = document.getElementById('agent-panel');
    if (panel) panel.style.display = 'none';
  }

  _refreshPanel(agentId) {
    const panel = document.getElementById('agent-panel');
    if (!panel || panel.style.display === 'none') return;
    const spr = this.agents.get(agentId);
    if (!spr) { this._hideAgentPanel(); return; }

    const d     = spr.agentData || {};
    const state = d.state || 'idle';
    const role  = titleFor(d.activity);

    // Status dot
    const dot = document.getElementById('ap-dot');
    if (dot) dot.className = `ap-dot ${state}`;
    const stEl = document.getElementById('ap-state');
    if (stEl) stEl.textContent = state;

    // Panel title
    const titleEl = document.getElementById('ap-title');
    if (titleEl) titleEl.textContent = `[${role}] ${spr.name}`;

    // Helper: set field text + optional dim style
    const set = (id, val, dim = false) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.textContent = val || '—';
      el.classList.toggle('dim', dim);
    };

    set('ap-name',   spr.name);
    set('ap-role',   role);
    set('ap-tool',   d.currentTool || (state === 'thinking' ? 'thinking…' : ''), !d.currentTool);
    set('ap-msg',    (d.lastMessage || '').slice(0, 80), !d.lastMessage);
    set('ap-active', d.lastActivity ? this._fmtElapsed(Date.now() - d.lastActivity) : '', true);
    set('ap-tools',  d.toolCount  ?? 0);
    set('ap-errors', d.errorCount ?? 0);

    const sessionPath = d.sessionFile || '';
    const sessEl = document.getElementById('ap-session');
    if (sessEl) {
      sessEl.textContent = sessionPath
        ? sessionPath.split(/[\\/]/).slice(-2).join('/')
        : '—';
      sessEl.title = sessionPath;
    }

    // Button handlers
    const copyBtn = document.getElementById('ap-copy');
    if (copyBtn) copyBtn.onclick = () => {
      const p = d.sessionFile || d.projectDir || '';
      if (p) navigator.clipboard.writeText(p).catch(() => {});
    };

    const openBtn = document.getElementById('ap-open');
    if (openBtn) openBtn.onclick = () => {
      fetch(`http://localhost:8766/open-session?id=${encodeURIComponent(agentId)}`).catch(() => {});
    };
  }

  _makePanelDraggable(panel) {
    const header = panel.querySelector('#ap-header');
    if (!header) return;
    let startX = 0, startY = 0, startL = 0, startT = 0, dragging = false;
    header.addEventListener('mousedown', (e) => {
      dragging = true;
      startX = e.clientX; startY = e.clientY;
      startL = parseInt(panel.style.left) || 0;
      startT = parseInt(panel.style.top)  || 0;
      e.preventDefault();
    });
    document.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      panel.style.left = (startL + e.clientX - startX) + 'px';
      panel.style.top  = (startT + e.clientY - startY) + 'px';
    });
    document.addEventListener('mouseup', () => { dragging = false; });
  }
}
