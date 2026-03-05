export default class BootScene extends Phaser.Scene {
  constructor() { super({ key: 'BootScene' }); }

  preload() {
    const { width, height } = this.scale;
    this.add.rectangle(width/2, height/2, width, height, 0x0a0a1a);
    this.add.text(width/2, height/2 - 60, 'AGENT CHRONICLES', {
      fontFamily: "'Press Start 2P', monospace", fontSize: '18px',
      color: '#00ff88', stroke: '#001a0a', strokeThickness: 4,
    }).setOrigin(0.5);
    this.add.text(width/2, height/2 - 28, 'RPG Visualizer', {
      fontFamily: "'Press Start 2P', monospace", fontSize: '9px',
      color: '#446655',
    }).setOrigin(0.5);

    const loadText = this.add.text(width/2, height/2 + 16, 'Loading…', {
      fontFamily: "'Press Start 2P', monospace", fontSize: '9px', color: '#448866',
    }).setOrigin(0.5);
    const barFill = this.add.rectangle(width/2 - 160, height/2 + 46, 2, 8, 0x00ff88).setOrigin(0, 0.5);
    this.add.rectangle(width/2, height/2 + 46, 322, 10, 0x111111).setOrigin(0.5).setDepth(-1);

    this.load.on('progress', v => {
      barFill.width = 320 * v;
      loadText.setText(`Loading… ${Math.floor(v*100)}%`);
    });

    // Characters: farmer boy + girl (384×672, 32×32, RPG Maker XP layout)
    this.load.spritesheet('characters',      '/assets/stardew-characters.png',      { frameWidth: 32, frameHeight: 32 });
    this.load.spritesheet('characters-girl', '/assets/stardew-characters-girl.png', { frameWidth: 32, frameHeight: 32 });

    // Buildings
    this.load.image('sdv-houses', '/assets/sdv-houses.png');
    this.load.image('sdv-shed',   '/assets/sdv-shed.png');
    this.load.image('sdv-silo',   '/assets/sdv-silo.png');
    this.load.image('sdv-well',   '/assets/sdv-well.png');

    // ── Paper-doll overlays (Phase 4 — commented out, replaced by NPC sprites) ──
    // this.load.spritesheet('farmer-hair',   '/assets/farmer-hair.png',   { frameWidth: 32, frameHeight: 32 });
    // this.load.spritesheet('farmer-shirts', '/assets/farmer-shirts.png', { frameWidth: 32, frameHeight: 32 });

    // ── Interior tileset + furniture (Phase 6 — Cozy Studio) ─────────────────
    this.load.image('interior-tiles', '/assets/interior-tiles.png');
    this.load.spritesheet('furniture-tiles', '/assets/furniture-tiles.png', { frameWidth: 16, frameHeight: 16 });

    // ── NPC / character sprites (Phase 5) ────────────────────────────────────
    // SDV NPCs: 64px wide, 16×32 per frame, 4 cols per row
    //   Row 0 = DOWN walk, Row 1 = UP walk, Row 2 = LEFT walk, Row 3 = RIGHT walk
    const NPC_NAMES = ['abigail','emily','harvey','haley','leah','maru','sam','sebastian','penny','robin'];
    NPC_NAMES.forEach(n =>
      this.load.spritesheet('npc-'+n, '/assets/npc-'+n+'.png', { frameWidth: 16, frameHeight: 32 })
    );
    // Junimo: 128×128 @ 32×32 per frame (4×4)
    this.load.spritesheet('npc-junimo', '/assets/npc-junimo.png', { frameWidth: 32, frameHeight: 32 });

    this.load.on('complete', () => loadText.setText('Ready!').setColor('#00ff88'));
    this.load.on('loaderror', f => console.warn('[Boot] Failed:', f.key));
  }

  create() {
    this._genParticles();
    this.cameras.main.fade(400, 0, 0, 0);
    this.time.delayedCall(400, () => this.scene.start('WorldScene'));
  }

  _genParticles() {
    const star = document.createElement('canvas'); star.width = star.height = 12;
    const sc = star.getContext('2d');
    [[5,0],[5,10],[0,5],[10,5],[3,3],[7,3],[3,7],[7,7]].forEach(([x,y]) => {
      sc.fillStyle = '#ffdd44'; sc.fillRect(x,y,2,2);
    });
    this.textures.addCanvas('particle-star', star);

    const spark = document.createElement('canvas'); spark.width = spark.height = 8;
    const sp = spark.getContext('2d');
    sp.fillStyle = '#ff4444'; sp.fillRect(3,0,2,8); sp.fillRect(0,3,8,2);
    this.textures.addCanvas('particle-spark', spark);

    const dot = document.createElement('canvas'); dot.width = dot.height = 6;
    const dc = dot.getContext('2d');
    dc.fillStyle = '#88ccff'; dc.fillRect(1,1,4,4);
    this.textures.addCanvas('particle-dot', dot);
  }
}
