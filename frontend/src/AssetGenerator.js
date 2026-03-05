/**
 * Procedural pixel-art asset generator
 * All sprites generated via Canvas — no external downloads needed
 */

export const SPRITE_W = 16;
export const SPRITE_H = 24;
export const FRAMES_PER_ANIM = 4;
export const ANIMS = ['idle', 'walk', 'cast', 'faint'];

export const AGENT_PALETTES = [
  { name: 'claude',    body: '#4488ff', robe: '#2255cc', accent: '#88ccff', skin: '#ffd4a0', hat: '#ffdd44' },
  { name: 'explorer',  body: '#44cc44', robe: '#228822', accent: '#88ff88', skin: '#ffd4a0', hat: '#ff8844' },
  { name: 'planner',   body: '#cc44cc', robe: '#882288', accent: '#ff88ff', skin: '#ffd4a0', hat: '#44ffff' },
  { name: 'coder',     body: '#ffaa00', robe: '#cc7700', accent: '#ffdd44', skin: '#ffd4a0', hat: '#ff4444' },
  { name: 'searcher',  body: '#00cccc', robe: '#008888', accent: '#44ffff', skin: '#ffd4a0', hat: '#ff88cc' },
  { name: 'general',   body: '#ff6666', robe: '#cc2222', accent: '#ff9999', skin: '#ffd4a0', hat: '#aaffaa' },
];

// Tile names mapping index → name (for frame lookup)
export const TILE_NAMES = [
  'grass', 'grass_flower', 'grass_dark', 'stone',
  'floor', 'wall', 'water', 'terminal',
  'tree', 'crystal'
];

// ─── Character Drawing ────────────────────────────────────────────────────────
function drawCharFrame(ctx, pal, anim, frame, scale = 3) {
  const w = SPRITE_W * scale;
  const h = SPRITE_H * scale;
  ctx.clearRect(0, 0, w, h);

  // helper: fill a scaled pixel-rect
  const r = (rx, ry, rw, rh, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(rx * scale, ry * scale, rw * scale, rh * scale);
  };
  const p = (px, py, color) => r(px, py, 1, 1, color);

  const bobY = (anim === 'walk') ? (frame % 2 === 0 ? 0 : 1) : 0;
  const swayX = (anim === 'walk') ? (frame % 4 < 2 ? -1 : 1) : 0;
  const castGlow = (anim === 'cast') ? frame : 0;

  if (anim === 'faint') {
    const fy = 14 + Math.min(frame * 2, 6);
    r(2, fy, 12, 4, pal.robe);
    r(3, fy - 2, 8, 3, pal.body);
    r(1, fy - 3, 5, 4, pal.skin);
    if (frame > 1) {
      p(8, fy - 6, '#ffff00');
      p(10, fy - 8, '#ffff00');
      p(12, fy - 5, '#ffff00');
    }
    return;
  }

  // Shadow
  r(4 + swayX, 21 - bobY, 8, 2, 'rgba(0,0,0,0.25)');

  // Legs
  if (anim === 'walk') {
    const lx = frame % 4 < 2 ? -1 : 1;
    r(5 + lx, 18 - bobY, 2, 4, pal.robe);
    r(9 - lx, 18 - bobY, 2, 4, pal.robe);
    r(4 + lx, 21 - bobY, 3, 2, '#333');
    r(8 - lx, 21 - bobY, 3, 2, '#333');
  } else {
    r(5, 18 - bobY, 2, 4, pal.robe);
    r(9, 18 - bobY, 2, 4, pal.robe);
    r(4, 21 - bobY, 3, 2, '#333');
    r(8, 21 - bobY, 3, 2, '#333');
  }

  // Robe
  r(3, 11 - bobY, 10, 8, pal.robe);
  r(4, 12 - bobY, 8, 2, pal.body);
  r(3, 17 - bobY, 10, 1, '#8b6914');

  // Arms
  if (anim === 'cast') {
    const armExt = Math.min(castGlow, 2);
    r(1, 12 - armExt - bobY, 2, 5, pal.body);
    r(13, 12 - armExt - bobY, 2, 5, pal.body);
    if (castGlow > 0) {
      const orbColors = ['#4488ff', '#88aaff', '#aaccff', '#ffffff'];
      const oc = orbColors[Math.min(castGlow, 3)];
      r(0, 10 - armExt - bobY, 3, 3, oc);
      r(13, 10 - armExt - bobY, 3, 3, oc);
    }
  } else {
    r(1, 13 - bobY, 2, 5, pal.body);
    r(13, 13 - bobY, 2, 5, pal.body);
  }
  r(1, 17 - bobY, 2, 2, pal.skin);
  r(13, 17 - bobY, 2, 2, pal.skin);

  // Head
  r(4 + swayX, 5 - bobY, 8, 6, pal.skin);
  r(3 + swayX, 4 - bobY, 10, 3, '#3d2200');
  r(3 + swayX, 5 - bobY, 1, 5, '#3d2200');
  r(12 + swayX, 5 - bobY, 1, 5, '#3d2200');
  p(6 + swayX, 7 - bobY, '#1a1a2e');
  p(9 + swayX, 7 - bobY, '#1a1a2e');
  p(6 + swayX, 6 - bobY, '#ffffff');
  p(9 + swayX, 6 - bobY, '#ffffff');

  // Hat
  r(3 + swayX, 1 - bobY, 10, 5, pal.hat);
  r(2 + swayX, 4 - bobY, 12, 2, pal.hat);
  r(2 + swayX, 4 - bobY, 12, 1, 'rgba(0,0,0,0.25)');

  // Cast glow overlay
  if (anim === 'cast' && castGlow > 0) {
    ctx.globalAlpha = 0.15 + castGlow * 0.1;
    ctx.fillStyle = '#4488ff';
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 1.0;
  }
}

// ─── Tile Drawing ─────────────────────────────────────────────────────────────
function drawTile(ctx, tileIndex, x, y, scale = 3) {
  const s = scale;
  const fill = (rx, ry, rw, rh, c) => {
    ctx.fillStyle = c;
    ctx.fillRect(x + rx * s, y + ry * s, rw * s, rh * s);
  };
  const dot = (px, py, c) => fill(px, py, 1, 1, c);

  switch (tileIndex) {
    case 0: // Grass
      fill(0, 0, 16, 16, '#3a7d44');
      for (let i = 0; i < 12; i++) {
        const gx = (i * 11 + 3) % 14 + 1;
        const gy = (i * 7 + 2) % 14 + 1;
        dot(gx, gy, '#4d9f5a');
        dot(gx + 1, gy - 1, '#2d6133');
      }
      break;

    case 1: // Grass + flower
      fill(0, 0, 16, 16, '#3a7d44');
      for (let i = 0; i < 8; i++) {
        dot((i * 5 + 2) % 13 + 1, (i * 7 + 3) % 13 + 1, '#4d9f5a');
      }
      dot(7, 5, '#ffdd00');
      dot(6, 6, '#ffdd00'); dot(7, 6, '#ff8800'); dot(8, 6, '#ffdd00');
      dot(7, 7, '#ffdd00');
      fill(7, 8, 1, 4, '#2d6133');
      // Second flower
      dot(12, 11, '#ff88ff');
      dot(11, 12, '#ff88ff'); dot(12, 12, '#cc44cc'); dot(13, 12, '#ff88ff');
      dot(12, 13, '#ff88ff');
      break;

    case 2: // Dark grass
      fill(0, 0, 16, 16, '#2a5c34');
      for (let i = 0; i < 6; i++) {
        dot((i * 4 + 1) % 14, (i * 6 + 2) % 14, '#1a3c22');
      }
      break;

    case 3: // Stone path
      fill(0, 0, 16, 16, '#aaaaaa');
      fill(1, 1, 6, 6, '#bbbbbb');
      fill(9, 1, 6, 6, '#c0c0c0');
      fill(1, 9, 6, 6, '#b8b8b8');
      fill(9, 9, 6, 6, '#c0c0c0');
      fill(0, 7, 16, 2, '#888');
      fill(7, 0, 2, 16, '#888');
      // grout lines
      for (let i = 0; i < 16; i += 8) {
        fill(i, 0, 1, 16, '#999');
        fill(0, i, 16, 1, '#999');
      }
      break;

    case 4: // Office floor
      fill(0, 0, 16, 16, '#c8b89a');
      fill(0, 0, 16, 1, '#b0a08a');
      fill(0, 0, 1, 16, '#b0a08a');
      for (let i = 0; i < 4; i++) {
        for (let j = 0; j < 4; j++) {
          fill(i * 4, j * 4, 3, 3, '#d4c4aa');
        }
      }
      break;

    case 5: // Brick wall
      fill(0, 0, 16, 16, '#6b5010');
      for (let row = 0; row < 4; row++) {
        const off = (row % 2) * 4;
        for (let col = -1; col < 3; col++) {
          fill(col * 6 + off, row * 4, 5, 3, '#a07820');
          fill(col * 6 + off, row * 4 + 3, 5, 1, '#5a4010');
        }
      }
      fill(0, 15, 16, 1, '#4a3008');
      break;

    case 6: // Water
      fill(0, 0, 16, 16, '#1a3a8f');
      for (let i = 0; i < 10; i++) {
        const wx = (i * 5) % 13;
        const wy = (i * 7) % 13;
        dot(wx, wy, '#4488ff');
        dot(wx + 1, wy, '#88aaff');
      }
      // Wave highlights
      fill(2, 4, 4, 1, '#5599ff');
      fill(10, 8, 4, 1, '#5599ff');
      fill(4, 12, 5, 1, '#5599ff');
      break;

    case 7: // Terminal/computer
      fill(0, 0, 16, 16, '#1a1a2e');
      fill(1, 2, 14, 10, '#111122');
      fill(2, 3, 12, 8, '#0a1628');
      // Screen glow
      fill(3, 4, 4, 1, '#00ff88');
      fill(3, 6, 6, 1, '#00ff88');
      fill(3, 8, 3, 1, '#00ee77');
      fill(3, 5, 2, 1, '#004422');
      fill(3, 7, 5, 1, '#004422');
      // Keyboard
      fill(6, 12, 4, 2, '#333344');
      fill(4, 14, 8, 2, '#444455');
      // Screen glow ambient
      ctx.globalAlpha = 0.15;
      fill(0, 0, 16, 16, '#00ff88');
      ctx.globalAlpha = 1;
      break;

    case 8: // Tree (16×16 — just the base, not a full 2-tile tree)
      fill(6, 8, 4, 8, '#5a3a1a');
      fill(2, 1, 12, 9, '#2d8a3a');
      fill(4, 0, 8, 3, '#3aaa44');
      fill(0, 4, 2, 6, '#228833');
      fill(14, 4, 2, 6, '#228833');
      fill(5, 2, 4, 4, '#44cc55');
      break;

    case 9: // Crystal / portal
      fill(5, 0, 6, 16, '#4466ee');
      fill(3, 4, 10, 8, '#4466ee');
      fill(6, 0, 4, 16, '#6688ff');
      fill(6, 1, 4, 3, '#aaccff');
      ctx.globalAlpha = 0.25;
      fill(0, 0, 16, 16, '#4488ff');
      ctx.globalAlpha = 1;
      break;

    default: // fallback: dark grass
      fill(0, 0, 16, 16, '#2a5c34');
      break;
  }
}

// ─── Export: load all into Phaser scene ──────────────────────────────────────
export function loadGeneratedAssets(scene) {
  const scale = 3;
  const tilePx = 16 * scale; // 48

  // 1. Generate sprite frames for each palette
  for (const pal of AGENT_PALETTES) {
    for (let ai = 0; ai < ANIMS.length; ai++) {
      for (let fi = 0; fi < FRAMES_PER_ANIM; fi++) {
        const key = `${pal.name}-${ANIMS[ai]}-${fi}`;
        const c = document.createElement('canvas');
        c.width  = SPRITE_W * scale;
        c.height = SPRITE_H * scale;
        drawCharFrame(c.getContext('2d'), pal, ANIMS[ai], fi, scale);
        scene.textures.addCanvas(key, c);
      }
    }
  }

  // 2. Generate individual tile textures
  for (let i = 0; i < TILE_NAMES.length; i++) {
    const key = `tile-${TILE_NAMES[i]}`;
    const c = document.createElement('canvas');
    c.width  = tilePx;
    c.height = tilePx;
    drawTile(c.getContext('2d'), i, 0, 0, scale);
    scene.textures.addCanvas(key, c);
  }

  // 3. Particle: gold star
  const starC = document.createElement('canvas');
  starC.width = 12; starC.height = 12;
  const sc = starC.getContext('2d');
  const sp = (x, y, col) => { sc.fillStyle = col; sc.fillRect(x, y, 2, 2); };
  sp(5,0,'#ffff00'); sp(5,10,'#ffff00');
  sp(0,5,'#ffff00'); sp(10,5,'#ffff00');
  sp(4,4,'#ffffff'); sp(6,4,'#ffffff');
  sp(4,6,'#ffffff'); sp(6,6,'#ffffff');
  scene.textures.addCanvas('particle-star', starC);

  // 4. Particle: red spark
  const spkC = document.createElement('canvas');
  spkC.width = 8; spkC.height = 8;
  const spc = spkC.getContext('2d');
  spc.fillStyle = '#ff4444';
  spc.fillRect(3,0,2,8); spc.fillRect(0,3,8,2);
  scene.textures.addCanvas('particle-spark', spkC);

  // 5. Particle: dot
  const dotC = document.createElement('canvas');
  dotC.width = 6; dotC.height = 6;
  const dc = dotC.getContext('2d');
  dc.fillStyle = '#88ccff';
  dc.fillRect(1,1,4,4);
  scene.textures.addCanvas('particle-dot', dotC);

  console.log(`[Assets] Generated ${AGENT_PALETTES.length * ANIMS.length * FRAMES_PER_ANIM} sprite frames + ${TILE_NAMES.length} tiles + particles`);
}

// Export tile drawer so WorldScene can build map canvas
export { drawTile };
