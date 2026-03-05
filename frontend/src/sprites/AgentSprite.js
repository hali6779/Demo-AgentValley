/**
 * AgentSprite — Phase 5: Complete NPC Sprites
 *
 * Replaced the paper-doll system (Phase 4) with full SDV NPC character sprites.
 * Each agent is assigned one NPC from the pool; overlays are no longer needed.
 *
 * NPC spritesheet layout (64px wide, 16×32 per frame, 4 cols):
 *   Row 0 = DOWN walk  (front-facing)      frames  0– 3
 *   Row 1 = UP walk                        frames  4– 7
 *   Row 2 = LEFT walk                      frames  8–11
 *   Row 3 = RIGHT walk                     frames 12–15
 *
 * Junimo (npc-junimo): 128×128 @ 32×32, 4×4 = 16 frames, same row-dir layout.
 *
 * ── Phase 4 paper-doll code is preserved in comments below ──────────────────
 */

// ── NPC Pool ──────────────────────────────────────────────────────────────────
// 10 SDV villagers + 1 Junimo (special last slot for rare agents)
const NPC_POOL = [
  { key: 'npc-abigail',  fw: 16, fh: 32, cols: 4 },
  { key: 'npc-emily',    fw: 16, fh: 32, cols: 4 },
  { key: 'npc-harvey',   fw: 16, fh: 32, cols: 4 },
  { key: 'npc-haley',    fw: 16, fh: 32, cols: 4 },
  { key: 'npc-leah',     fw: 16, fh: 32, cols: 4 },
  { key: 'npc-maru',     fw: 16, fh: 32, cols: 4 },
  { key: 'npc-sam',      fw: 16, fh: 32, cols: 4 },
  { key: 'npc-sebastian',fw: 16, fh: 32, cols: 4 },
  { key: 'npc-penny',    fw: 16, fh: 32, cols: 4 },
  { key: 'npc-robin',    fw: 16, fh: 32, cols: 4 },
  { key: 'npc-junimo',   fw: 32, fh: 32, cols: 4 },  // cute fallback / special
];

// ── Direction constants ───────────────────────────────────────────────────────
const DIR_DOWN  = 0;
const DIR_UP    = 1;
const DIR_LEFT  = 2;
const DIR_RIGHT = 3;

// Frame helpers — same formula for all NPC sheets (and Junimo)
function npcIdleFrame(dir)       { return dir * 4 + 1; }  // col 1 = neutral stance
function npcWalkSeq(dir)         { return [dir*4, dir*4+1, dir*4+2, dir*4+1]; } // smooth 4-step
function npcWorkSeq()            { return [0, 1]; }  // quick front 2-frame fidget

function dirFromDelta(dx, dy) {
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? DIR_RIGHT : DIR_LEFT;
  return dy > 0 ? DIR_DOWN : DIR_UP;
}

// ── Activity icons / state colors ─────────────────────────────────────────────
const ACTIVITY_ICONS = {
  coding: '💻', reading: '📖', searching: '🔍', spawning: '✨',
  planning: '📋', communicating: '💬', thinking: '💭',
  working: '⚙', error: '💥', idle: '', success: '⭐',
};

const STATE_RING_COLOR = {
  coding:        0x44aaff,
  reading:       0x88ee88,
  searching:     0xffdd44,
  spawning:      0xaa44ff,
  planning:      0xff9922,
  communicating: 0x44ffee,
  thinking:      0x8888ff,
  working:       0x88ccff,
  error:         0xff2222,
  success:       0x88ff44,
  idle:          0x1a2a1a,
  walk:          0x44aa88,
};

const WORK_AURA_COLOR = {
  coding:        0x2266ff,
  reading:       0x22aa44,
  searching:     0xddaa00,
  spawning:      0x7722ff,
  planning:      0xff6600,
  communicating: 0x00ccaa,
  thinking:      0x4444dd,
  working:       0x2288cc,
  success:       0x22cc66,
};

// Scale: 16×32 frame × 3.5 = 56×112 px world — same height as original farmer
const SPRITE_SCALE = 3.5;

// ─────────────────────────────────────────────────────────────────────────────
export default class AgentSprite {
  constructor(scene, x, y, agentData, paletteIndex, stationIdx = 0) {
    this.scene       = scene;
    this.agentData   = { ...agentData };
    this.id          = agentData.id;
    this._npc        = NPC_POOL[paletteIndex % NPC_POOL.length];
    // Nickname from NPC character: npc-abigail → Abigail
    this.name        = this._npc.key.replace('npc-', '').replace(/^\w/, c => c.toUpperCase());
    this.state       = 'idle';
    this.homeX       = x;
    this.homeY       = y;
    this._stationIdx = stationIdx;
    this._moveDir    = DIR_DOWN;
    this._animTimer      = null;
    this._workTween      = null;
    this._emoteTween     = null;
    this._idleBlinkTimer = null;
    this._ringAlpha  = 0.12;
    this._ringColor = STATE_RING_COLOR.idle;
    this._auraColor = 0x4488ff;
    this._auraAlpha = 0;
    this._auraRadius = 54;

    this._build(x, y);
    this._showIdle();
  }

  // ── Build ──────────────────────────────────────────────────────────────────
  _build(x, y) {
    // Shadow ellipse
    this.shadow = this.scene.add.ellipse(x, y, 32, 9, 0x000000, 0.40).setDepth(8.5);

    // Work aura + state ring (world-space Graphics)
    this._aura = this.scene.add.graphics().setDepth(9.5).setVisible(false);
    this._ring = this.scene.add.graphics().setDepth(10.2);
    this._drawRing(STATE_RING_COLOR.idle, 0.12);

    // ── NPC sprite inside a Container ─────────────────────────────────────
    // Container is the single positionable/scaleable handle for the agent.
    this.sprite = this.scene.add.container(x, y)
      .setDepth(10)
      .setScale(SPRITE_SCALE);

    // Check texture exists (graceful fallback to first farmer base)
    const texKey = this.scene.textures.exists(this._npc.key)
      ? this._npc.key
      : 'characters';
    this.baseSprite = this.scene.add.sprite(0, 0, texKey, npcIdleFrame(DIR_DOWN))
      .setOrigin(0.5, 1);
    this.sprite.add(this.baseSprite);

    // Bob tween on Container
    this._bobTween = this.scene.tweens.add({
      targets: this.sprite, y: y - 6, duration: 1400,
      yoyo: true, repeat: -1, ease: 'Sine.easeInOut',
    });

    // Name label — tight above character head
    this.nameLabel = this.scene.add.text(x, y - 85, `[Agent] ${this.name}`, {
      fontFamily: "'Press Start 2P', monospace", fontSize: '11px',
      color: '#e8f4ff', stroke: '#000000', strokeThickness: 4,
    }).setOrigin(0.5, 1).setDepth(100).setAlpha(0.8);

    // Activity badge (emoji)
    this.badge = this.scene.add.text(x, y - 100, '', {
      fontSize: '20px',
    }).setOrigin(0.5, 1).setDepth(101);

    // Emote bubble — floats above head
    this._emoteTxt = this.scene.add.text(x, y - 125, '', {
      fontSize: '26px',
    }).setOrigin(0.5, 1).setDepth(110).setAlpha(0);

    this._buildProgressBar(x, y);
    this._buildBubble(x, y);
  }

  _buildProgressBar(x, y) {
    this._pbContainer = this.scene.add.container(x, y - 125).setDepth(9999).setVisible(false);
    const bg = this.scene.add.graphics();
    bg.fillStyle(0x000814, 0.87);
    bg.fillRoundedRect(-46, -8, 92, 16, 5);
    bg.lineStyle(1, 0x224466, 0.9);
    bg.strokeRoundedRect(-46, -8, 92, 16, 5);
    this._pbFill  = this.scene.add.graphics();
    this._pbLabel = this.scene.add.text(0, -1, '', {
      fontFamily: 'monospace', fontSize: '11px', color: '#88bbdd', align: 'center',
    }).setOrigin(0.5, 0.5);
    this._pbContainer.add([bg, this._pbFill, this._pbLabel]);
    this._pbPhase = 0; this._pbTimer = null; this._pbBarColor = 0x4488ff;
  }

  _buildBubble(x, y) {
    this.bubble = this.scene.add.container(x, y - 140).setDepth(120).setVisible(false);
    const bg = this.scene.add.graphics();
    bg.fillStyle(0x000c1e, 0.95);
    bg.fillRoundedRect(-106, -44, 212, 40, 7);
    bg.lineStyle(1.5, 0x4488ff, 1);
    bg.strokeRoundedRect(-106, -44, 212, 40, 7);
    bg.fillStyle(0x000c1e, 0.95);
    bg.fillTriangle(-6, 0, 6, 0, 0, 9);
    this.bubbleText = this.scene.add.text(0, -24, '', {
      fontFamily: 'monospace', fontSize: '14px',
      color: '#c8e8ff', align: 'center', wordWrap: { width: 200 },
    }).setOrigin(0.5, 0.5);
    this.bubble.add([bg, this.bubbleText]);
    this._bubbleTimer = null;
  }

  // ── Ring ───────────────────────────────────────────────────────────────────
  _drawRing(color, alpha) {
    this._ring.clear();
    this._ring.lineStyle(3, color, alpha);
    const sx = this.sprite?.x ?? this.homeX;
    const sy = (this.sprite?.y ?? this.homeY) - 52;
    this._ring.strokeCircle(sx, sy, 44);
  }

  _startRingPulse(color) {
    if (this._ringTween) { this._ringTween.remove(); this._ringTween = null; }
    this._ringColor = color;
    const obj = { a: 0.9 };
    this._ringTween = this.scene.tweens.add({
      targets: obj, a: 0.2, duration: 700, yoyo: true, repeat: -1,
      ease: 'Sine.easeInOut',
      onUpdate: () => { this._ringAlpha = obj.a; this._drawRing(color, obj.a); },
    });
  }

  _stopRingPulse() {
    if (this._ringTween) { this._ringTween.remove(); this._ringTween = null; }
    this._ringColor = STATE_RING_COLOR.idle;
    this._ringAlpha = 0.12;
    this._drawRing(STATE_RING_COLOR.idle, 0.12);
  }

  // ── Work Aura ──────────────────────────────────────────────────────────────
  _drawAura() {
    const sx = this.sprite?.x ?? this.homeX;
    const sy = (this.sprite?.y ?? this.homeY) - 36;
    this._aura.clear();
    if (this._auraAlpha <= 0) return;
    this._aura.fillStyle(this._auraColor, this._auraAlpha * 0.10);
    this._aura.fillCircle(sx, sy, this._auraRadius);
    this._aura.lineStyle(4, this._auraColor, this._auraAlpha);
    this._aura.strokeCircle(sx, sy, this._auraRadius);
    this._aura.lineStyle(2, this._auraColor, this._auraAlpha * 0.35);
    this._aura.strokeCircle(sx, sy, this._auraRadius - 11);
  }

  _startAura(color) {
    if (this._auraTween) { this._auraTween.remove(); this._auraTween = null; }
    this._auraColor = color; this._auraAlpha = 0.85; this._auraRadius = 50;
    this._aura.setVisible(true);
    this._drawAura();
    const obj = { a: 0.85, r: 50 };
    this._auraTween = this.scene.tweens.add({
      targets: obj, a: 0.25, r: 60, duration: 900, yoyo: true, repeat: -1,
      ease: 'Sine.easeInOut',
      onUpdate: () => { this._auraAlpha = obj.a; this._auraRadius = obj.r; this._drawAura(); },
    });
  }

  _stopAura() {
    if (this._auraTween) { this._auraTween.remove(); this._auraTween = null; }
    this._auraAlpha = 0; this._aura.clear(); this._aura.setVisible(false);
  }

  // ── Idle blink ─────────────────────────────────────────────────────────────
  _startIdleBlink() {
    this._stopIdleBlink();
    const schedule = () => {
      this._idleBlinkTimer = this.scene.time.delayedCall(
        Phaser.Math.Between(1800, 4500), () => {
          if (this.state !== 'idle') return;
          // Briefly switch to the adjacent frame (small fidget), then snap back
          this.baseSprite.setFrame(npcIdleFrame(this._moveDir) - 1);
          this.scene.time.delayedCall(90, () => {
            if (this.state === 'idle') this.baseSprite.setFrame(npcIdleFrame(this._moveDir));
            this._idleBlinkTimer = null;
            if (this.state === 'idle') schedule();
          });
        }
      );
    };
    schedule();
  }

  _stopIdleBlink() {
    if (this._idleBlinkTimer) { this._idleBlinkTimer.remove(); this._idleBlinkTimer = null; }
  }

  // ── Progress Bar ───────────────────────────────────────────────────────────
  _startProgressBar(activity, hexColor) {
    this._pbBarColor = hexColor || 0x4488ff;
    this._pbLabel.setText((activity || 'working').slice(0, 9));
    this._pbContainer.setVisible(true);
    if (this._pbTimer) this._pbTimer.remove();
    this._pbPhase = 0;
    this._pbTimer = this.scene.time.addEvent({
      delay: 55, loop: true,
      callback: () => {
        this._pbPhase = (this._pbPhase + 1) % 100;
        this._pbFill.clear();
        const pos = Math.round(((Math.sin((this._pbPhase / 100) * Math.PI * 2) + 1) / 2) * 68);
        this._pbFill.fillStyle(this._pbBarColor, 0.22);
        this._pbFill.fillRoundedRect(-42, -5, pos + 4, 10, 3);
        this._pbFill.fillStyle(this._pbBarColor, 0.9);
        this._pbFill.fillRoundedRect(-42 + pos, -5, 18, 10, 3);
      },
    });
  }

  _stopProgressBar() {
    if (this._pbTimer) { this._pbTimer.remove(); this._pbTimer = null; }
    this._pbFill.clear(); this._pbContainer.setVisible(false);
  }

  // ── Animation helpers ─────────────────────────────────────────────────────
  _showIdle() {
    if (this._animTimer) { this._animTimer.remove(); this._animTimer = null; }
    this._stopWorkTween();
    this.baseSprite.setFrame(npcIdleFrame(this._moveDir));
    this._bobTween.resume();
  }

  _playWalkAnim() {
    if (this._animTimer) this._animTimer.remove();
    this._stopWorkTween();
    this._bobTween.pause();
    const seq = npcWalkSeq(this._moveDir);
    let i = 0;
    // 8 fps = 125 ms/frame
    this._animTimer = this.scene.time.addEvent({
      delay: 125, loop: true,
      callback: () => this.baseSprite.setFrame(seq[i++ % seq.length]),
    });
  }

  _playCastAnim() {
    if (this._animTimer) this._animTimer.remove();
    this._bobTween.pause();
    // Quick front-facing fidget at 10 fps (100ms)
    const seq = npcWorkSeq();
    let i = 0;
    this._animTimer = this.scene.time.addEvent({
      delay: 100, loop: true,
      callback: () => this.baseSprite.setFrame(seq[i++ % seq.length]),
    });
    // Scale pulse: 3.5 → 3.6 → 3.5 to simulate focused-work energy
    this._stopWorkTween();
    this._workTween = this.scene.tweens.add({
      targets: this.sprite,
      scaleX: SPRITE_SCALE * 1.028,
      scaleY: SPRITE_SCALE * 1.028,
      duration: 380, yoyo: true, repeat: -1, ease: 'Sine.easeInOut',
    });
  }

  _playErrorAnim() {
    if (this._animTimer) this._animTimer.remove();
    this._stopWorkTween();
    this._bobTween.pause();
    this.baseSprite.setFrame(npcIdleFrame(DIR_DOWN));
    this.sprite.setAlpha(1);
    this.scene.tweens.add({
      targets: this.sprite, alpha: 0.3, duration: 90, yoyo: true, repeat: 5,
      onComplete: () => this.sprite.setAlpha(1),
    });
  }

  _stopWorkTween() {
    if (this._workTween) {
      this._workTween.stop();
      this._workTween = null;
      this.sprite.setScale(SPRITE_SCALE);
    }
  }

  // ── State machine ─────────────────────────────────────────────────────────
  setState(newState) {
    if (this.state === newState) return;
    this.state = newState;
    this._clearEmote();
    this._stopIdleBlink();
    this.scene.tweens.killTweensOf(this.sprite);
    this._stopWorkTween();
    this.sprite.setAlpha(1).setScale(SPRITE_SCALE);
    this.badge.setText(ACTIVITY_ICONS[newState] || '');

    const ringColor = STATE_RING_COLOR[newState] || STATE_RING_COLOR.working;
    const auraColor = WORK_AURA_COLOR[newState]  || WORK_AURA_COLOR.working;

    // Station mode — face south (toward viewer) when stationed at desk
    const isWorking = !['idle', 'thinking', 'walk'].includes(newState);
    if (newState !== 'walk') this._moveDir = DIR_DOWN;

    // Trigger monitor glow on the agent's workstation
    if (this.scene._setMonitorActive) {
      this.scene._setMonitorActive(this._stationIdx, isWorking);
    }

    if (newState === 'idle') {
      this._stopRingPulse(); this._stopAura(); this._stopProgressBar();
    } else if (newState === 'walk') {
      this._stopAura(); this._stopProgressBar();
    } else {
      this._startRingPulse(ringColor);
      this._startAura(auraColor);
      this._startProgressBar(newState, auraColor);
    }

    switch (newState) {
      case 'idle':
        this._showIdle();
        this._startIdleBlink();
        break;
      case 'thinking':
        this._showEmote('💭', '#aaaaff');
        this._emoteTween = this.scene.tweens.add({
          targets: this._emoteTxt, alpha: 0.25, duration: 700,
          yoyo: true, repeat: -1, ease: 'Sine.easeInOut',
        });
        this._showIdle();
        break;
      case 'walk':
        this._playWalkAnim();
        break;
      case 'error':
        this._showEmote('❗', '#ff3333');
        this._emoteTween = this.scene.tweens.add({
          targets: this._emoteTxt, alpha: 0.1, duration: 130,
          yoyo: true, repeat: 7,
          onComplete: () => this._clearEmote(),
        });
        this._playErrorAnim();
        this._doErrorFX();
        this.scene.time.delayedCall(3000, () => { if (this.state === 'error') this.setState('idle'); });
        break;
      case 'success':
        this._showEmote('⭐', '#ffdd44');
        this._emoteTween = this.scene.time.delayedCall(2200, () => this._clearEmote());
        this.celebrate();
        this._playCastAnim();
        this._doSuccessFX();
        this.scene.time.delayedCall(2000, () => { if (this.state === 'success') this.setState('idle'); });
        break;
      default:
        this._showEmote('⚙', '#88ccff');
        this._emoteTween = this.scene.tweens.add({
          targets: this._emoteTxt, alpha: 0.35, duration: 550,
          yoyo: true, repeat: -1, ease: 'Sine.easeInOut',
        });
        this._playCastAnim();
        break;
    }
  }

  showMessage(text) {
    if (!text || text.length < 3) return;
    this.bubbleText.setText(text.slice(0, 50) + (text.length > 50 ? '…' : ''));
    this.bubble.setVisible(true);
    if (this._bubbleTimer) this._bubbleTimer.remove();
    this._bubbleTimer = this.scene.time.delayedCall(5000, () => this.bubble.setVisible(false));
  }

  updateData(data) {
    this.agentData = { ...this.agentData, ...data };
    const s = data.state === 'working' ? (data.activity || 'working') : (data.state || this.state);
    this.setState(s);
    if (data.lastMessage) this.showMessage(data.lastMessage);
    const act = this.agentData.activity || this.state || 'idle';
    this.nameLabel.setText(`[${this._titleFor(act)}] ${this.name}`);
  }

  moveTo(x, y) {
    const dx = x - this.sprite.x, dy = y - this.sprite.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 8) return;

    this._moveDir = dirFromDelta(dx, dy);

    const prev = this.state;
    if (prev === 'idle') this.setState('walk');
    const dur = Phaser.Math.Clamp(dist * 4, 500, 2500);

    this.scene.tweens.add({
      targets: [this.sprite, this.shadow], x,
      duration: dur, ease: 'Linear',
      onUpdate:   () => this._syncLabels(),
      onComplete: () => { if (this.state === 'walk') this.setState('idle'); this._syncLabels(); },
    });
    this.scene.tweens.add({ targets: [this.nameLabel, this.badge, this.bubble, this._pbContainer], x, duration: dur, ease: 'Linear' });
    this.scene.tweens.add({ targets: this.nameLabel,    y: y - 85,  duration: dur, ease: 'Linear' });
    this.scene.tweens.add({ targets: this.badge,        y: y - 100, duration: dur, ease: 'Linear' });
    this.scene.tweens.add({ targets: this.bubble,       y: y - 140, duration: dur, ease: 'Linear' });
    this.scene.tweens.add({ targets: this._pbContainer, y: y - 125, duration: dur, ease: 'Linear' });
    this.scene.tweens.add({ targets: this.shadow,       y,           duration: dur, ease: 'Linear' });
  }

  drawConnectionTo(other) {
    if (!other?.sprite) return;
    const x1 = this.sprite.x, y1 = this.sprite.y - 52;
    const x2 = other.sprite.x, y2 = other.sprite.y - 52;
    const g = this.scene.add.graphics().setDepth(5);
    g.lineStyle(1.5, 0x4488ff, 0.4);
    g.lineBetween(x1, y1, x2, y2);
    for (let i = 0; i < 4; i++) {
      const dot = this.scene.add.image(x1, y1, 'particle-dot').setDisplaySize(7, 7).setDepth(25).setAlpha(0);
      this.scene.tweens.add({
        targets: dot, x: x2, y: y2, alpha: { from: 0.9, to: 0 },
        duration: 520, delay: i * 110, ease: 'Linear',
        onComplete: () => dot.destroy(),
      });
    }
    this.scene.time.delayedCall(650, () => g.destroy());
  }

  // ── Effects ────────────────────────────────────────────────────────────────
  _doSuccessFX() {
    const { x, y } = this.sprite;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const s = this.scene.add.image(x, y - 52, 'particle-star').setDisplaySize(16, 16).setDepth(50);
      this.scene.tweens.add({
        targets: s,
        x: x + Math.cos(a) * Phaser.Math.Between(50, 100),
        y: y - 52 + Math.sin(a) * Phaser.Math.Between(40, 70),
        alpha: 0, angle: 360,
        duration: Phaser.Math.Between(600, 1100), ease: 'Power2',
        onComplete: () => s.destroy(),
      });
    }
  }

  _doErrorFX() {
    const { x, y } = this.sprite;
    this.scene.cameras.main.shake(200, 0.018);
    for (let i = 0; i < 6; i++) {
      const sp = this.scene.add.image(x, y - 28, 'particle-spark').setDisplaySize(12, 12).setDepth(50);
      this.scene.tweens.add({
        targets: sp,
        x: x + Phaser.Math.Between(-50, 50), y: y - Phaser.Math.Between(10, 70),
        alpha: 0, duration: 600, onComplete: () => sp.destroy(),
      });
    }
    const flash = document.getElementById('error-flash');
    if (flash) {
      flash.style.background = 'rgba(255,0,0,0.35)';
      flash.style.transition  = 'background 0.05s';
      setTimeout(() => {
        flash.style.background = 'rgba(255,0,0,0.12)';
        flash.style.transition  = 'background 0.9s';
        setTimeout(() => { flash.style.background = 'rgba(255,0,0,0)'; }, 900);
      }, 80);
    }
  }

  // ── Dynamic Title ──────────────────────────────────────────────────────────
  _titleFor(activity) {
    const a = (activity || '').toLowerCase();
    if (/bash|cmd|terminal|shell|exec|run/.test(a))     return 'Terminal';
    if (/search|query|grep|find|research|explor/.test(a)) return 'Research';
    if (/cod|edit|writ|creat|fix|patch/.test(a))        return 'Dev';
    if (/plan|design|arch/.test(a))                     return 'Planner';
    if (/read|review|fetch|load|parse/.test(a))         return 'Reader';
    if (/spawn|delegat|sub/.test(a))                    return 'Manager';
    return 'Agent';
  }

  // ── Emote Bubbles ──────────────────────────────────────────────────────────
  _showEmote(icon, color = '#ffffff') {
    this._emoteTxt.setText(icon).setColor(color).setAlpha(1).setScale(1);
  }

  _clearEmote() {
    if (this._emoteTween) {
      try { this._emoteTween.remove(); } catch (_) {}
      this._emoteTween = null;
    }
    this._emoteTxt?.setAlpha(0).setText('');
  }

  // ── Celebrate (success jump + foot sparks) ─────────────────────────────────
  celebrate() {
    if (this._bobTween) this._bobTween.pause();
    const baseY = this.sprite.y;
    this.scene.tweens.add({
      targets: this.sprite, y: baseY - 20, duration: 210,
      ease: 'Power2', yoyo: true,
      onComplete: () => { this.sprite.y = baseY; if (this._bobTween) this._bobTween.resume(); },
    });
    const SPARKS = [0xffdd44, 0xffaa00, 0xff8822, 0xffffff, 0x88ffcc];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const sp = this.scene.add.image(this.sprite.x, this.sprite.y, 'particle-star')
        .setDisplaySize(10, 10).setDepth(30)
        .setTint(SPARKS[i % SPARKS.length]);
      this.scene.tweens.add({
        targets: sp,
        x: this.sprite.x + Math.cos(a) * Phaser.Math.Between(24, 60),
        y: this.sprite.y + Math.sin(a) * Phaser.Math.Between(-28, 8),
        alpha: 0, duration: Phaser.Math.Between(420, 620), ease: 'Power2',
        onComplete: () => sp.destroy(),
      });
    }
  }

  // ── Internals ──────────────────────────────────────────────────────────────
  _syncLabels() {
    const sx = this.sprite.x, sy = this.sprite.y;
    this.nameLabel.setPosition(sx, sy - 85);
    this.badge.setPosition(sx, sy - 100);
    this.shadow.setPosition(sx, sy);
    this._pbContainer.setPosition(sx, sy - 125);
    this._drawRing(this._ringColor, this._ringAlpha);
    if (this._aura.visible) this._drawAura();
  }

  destroy() {
    [this._animTimer, this._bubbleTimer, this._ringTween, this._auraTween, this._pbTimer, this._idleBlinkTimer]
      .forEach(t => t?.remove?.());
    this._clearEmote();
    if (this._bobTween) this._bobTween.remove();
    this._stopWorkTween();
    [this.sprite, this.nameLabel, this.badge, this._emoteTxt, this.bubble, this.shadow, this._ring, this._aura, this._pbContainer]
      .forEach(o => o?.destroy?.());
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// ── Phase 4: Paper-Doll Code (commented out, preserved for reference) ────────
// ══════════════════════════════════════════════════════════════════════════════
/*
const CHAR_COLS     = 12;
const CHAR_PER_ROW  = 4;
const SAFE_CHARS    = 4;       // only charIndex 0 has valid walking frames in farmer_base
const HAIR_COLS     = 4;
const SHIRT_COLS    = 4;

const ROLE_SHIRT_TINTS = [
  0x88aaf8, // blue   — coding
  0x66ddaa, // green  — searching
  0xffaa55, // orange — planning
  0xcc88ff, // purple — spawning
];

// farmer_base: RPG Maker XP 12-col sheet (4 chars × 3 walk × 4 dirs)
// NOTE: only charIndex=0 (cols 0–2) has the correct walking animation in SDV farmer_base.
//       charIndex 1–3 map to non-walk content causing "shredding" overlap.
function charFrames(charIndex, dir = 0) {
  const col  = charIndex % CHAR_PER_ROW;
  const row  = Math.floor(charIndex / CHAR_PER_ROW);
  const base = (row * 4 + dir) * CHAR_COLS + col * 3;
  return [base, base + 1, base + 2];
}

// farmer-hair: 4-col sheet (styles), rows grouped: dir*3 to dir*3+2
function hairFrames(hairIndex, dir = 0) {
  const base = dir * 3 * HAIR_COLS + hairIndex;
  return [base, base + HAIR_COLS, base + HAIR_COLS * 2];
}

// farmer-shirts: 4-col × 7-row static overlay — setTint for role colour
function shirtFrame(shirtIndex) { return shirtIndex % SHIRT_COLS; }

function roleTint(agentData, paletteIndex) {
  const n = ((agentData.name||'')+(agentData.subType||'')+(agentData.activity||'')).toLowerCase();
  if (/plan|task|team/.test(n))            return ROLE_SHIRT_TINTS[2];
  if (/search|grep|find|explore/.test(n)) return ROLE_SHIRT_TINTS[1];
  if (/cod|edit|write|bash/.test(n))      return ROLE_SHIRT_TINTS[0];
  if (/spawn|child|sub/.test(n))          return ROLE_SHIRT_TINTS[3];
  return ROLE_SHIRT_TINTS[Math.floor(paletteIndex / 2) % ROLE_SHIRT_TINTS.length];
}

// Paper-doll _build() snippet:
//   this._texKey   = (paletteIndex % 2 === 0) ? 'characters' : 'characters-girl';
//   this.charIndex = 0;  // ALWAYS 0 — only valid walk frames in farmer_base
//   this.hairIndex = paletteIndex % HAIR_COLS;
//
//   this.sprite    = scene.add.container(x, y).setScale(SPRITE_SCALE);
//   this.baseSprite  = scene.add.sprite(0, 0, this._texKey, charFrames(0)[1]).setOrigin(0.5, 1);
//   this.shirtSprite = scene.textures.exists('farmer-shirts')
//     ? scene.add.sprite(0, 0, 'farmer-shirts', shirtFrame(this.charIndex)).setOrigin(0.5,1)
//         .setTint(roleTint(agentData, paletteIndex))
//     : null;
//   this.hairSprite  = scene.textures.exists('farmer-hair')
//     ? scene.add.sprite(0, 0, 'farmer-hair', hairFrames(this.hairIndex)[1]).setOrigin(0.5, 1)
//     : null;
//   this.sprite.add([this.baseSprite, this.shirtSprite, this.hairSprite].filter(Boolean));
//
// _setAllFrames(dir, walkFrame):
//   this.baseSprite.setFrame(charFrames(0, dir)[walkFrame]);
//   if (this.hairSprite) this.hairSprite.setFrame(hairFrames(this.hairIndex, dir)[walkFrame]);
//   // shirtSprite is static
*/
