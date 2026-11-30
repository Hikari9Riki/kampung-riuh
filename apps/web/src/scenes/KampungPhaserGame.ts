import Phaser from 'phaser';
import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  PLAYER_SLOT_THEMES,
  type EntityActorSnapshot,
  type MiniGameSnapshot,
  type PlayableMiniGameId,
} from '../../../../packages/shared/src/index';
import { getCharacterTextureKey, registerPixelArtTextures } from '../assets/PixelArtGenerator';

interface ActorVisual {
  container: Phaser.GameObjects.Container;
  shadow: Phaser.GameObjects.Ellipse;
  sprite: Phaser.GameObjects.Image;
  badge: Phaser.GameObjects.Text;
  shieldRing: Phaser.GameObjects.Arc;
  targetX: number;
  targetY: number;
  targetZ: number;
  targetAngle: number;
}

class KampungScene extends Phaser.Scene {
  private bgLayer!: Phaser.GameObjects.Container;
  private worldGraphics!: Phaser.GameObjects.Graphics;
  private fxGraphics!: Phaser.GameObjects.Graphics;
  private nightOverlay!: Phaser.GameObjects.Graphics;

  private actorVisuals = new Map<string, ActorVisual>();
  private dynamicSprites = new Map<string, Phaser.GameObjects.Image>();
  private backdropItems: Array<{ obj: Phaser.GameObjects.Image; baseX: number; speed: number; kind: string }> = [];

  private mode: 'backdrop' | 'game' = 'backdrop';
  private activeGameId: PlayableMiniGameId | null = null;
  private latestSnapshot: MiniGameSnapshot | null = null;
  private animTick = 0;
  private reducedMotion = false;
  private onSoundEvent?: (type: string) => void;

  constructor() {
    super({ key: 'KampungScene' });
  }

  public configure(opts: { onSoundEvent?: (type: string) => void; reducedMotion?: boolean }): void {
    this.onSoundEvent = opts.onSoundEvent;
    this.reducedMotion = Boolean(opts.reducedMotion);
  }

  public create(): void {
    registerPixelArtTextures(this);
    this.bgLayer = this.add.container(0, 0);
    this.worldGraphics = this.add.graphics();
    this.fxGraphics = this.add.graphics().setDepth(900);
    this.nightOverlay = this.add.graphics().setDepth(850);
    this.buildLivingKampungBackdrop();
  }

  // Latar Belakang Kampung Malaysia Hidup di Halaman Utama & Lobi (Seksyen 5)
  public buildLivingKampungBackdrop(): void {
    this.mode = 'backdrop';
    this.activeGameId = null;
    this.latestSnapshot = null;
    this.clearGameEntities();
    this.bgLayer.removeAll(true);
    this.worldGraphics.clear();
    this.fxGraphics.clear();
    this.nightOverlay.clear();
    this.backdropItems = [];

    const g = this.worldGraphics;
    // Langit pagi tropika & sawah hijau
    g.fillStyle(0x52a8e8, 1);
    g.fillRect(0, 0, ARENA_WIDTH, 165);
    g.fillStyle(0x8bd8f5, 1);
    g.fillRect(0, 110, ARENA_WIDTH, 60);
    // Bukit jauh & rumput kampung
    g.fillStyle(0x2f7d44, 1);
    g.fillEllipse(200, 175, 420, 90);
    g.fillEllipse(760, 175, 460, 95);
    g.fillStyle(0x46a64c, 1);
    g.fillRect(0, 165, ARENA_WIDTH, ARENA_HEIGHT - 165);

    // Sungai kecil melengkung + pantulan air
    g.fillStyle(0x3b9bd1, 1);
    g.fillRoundedRect(695, 165, 92, ARENA_HEIGHT - 165, 12);
    g.fillStyle(0x73eff7, 0.45);
    for (let y = 185; y < ARENA_HEIGHT; y += 36) {
      g.fillRect(715 + (y % 20), y, 34, 4);
    }

    // Jalan kampung tanah & jambatan kayu
    g.fillStyle(0xc8965d, 1);
    g.fillRect(0, 325, ARENA_WIDTH, 62);
    g.fillStyle(0x8d5524, 1);
    g.fillRect(685, 318, 112, 76);

    // Warung kampung (kiri bawah)
    g.fillStyle(0x7c4120, 1);
    g.fillRect(108, 415, 108, 56);
    for (let sx = 102; sx < 220; sx += 16) {
      g.fillStyle((sx / 16) % 2 === 0 ? 0xe74c3c : 0xfff8e7, 1);
      g.fillRect(sx, 398, 16, 20);
    }

    // Bendera & hiasan pesta (panji-panji warna-warni)
    const flagColors = [0xe74c3c, 0x3498db, 0xf1c40f, 0x2ecc71];
    g.lineStyle(2, 0x2c3e50, 0.9);
    g.beginPath();
    g.moveTo(40, 200);
    g.lineTo(ARENA_WIDTH - 40, 200);
    g.strokePath();
    for (let fx = 60, i = 0; fx < ARENA_WIDTH - 60; fx += 34, i++) {
      g.fillStyle(flagColors[i % 4], 1);
      g.fillTriangle(fx, 200, fx + 20, 200, fx + 10, 222);
    }

    // Bunga-bunga kecil di rumput
    for (let i = 0; i < 28; i++) {
      const fx = 45 + ((i * 89) % (ARENA_WIDTH - 90));
      const fy = 210 + ((i * 53) % 290);
      if (fy > 315 && fy < 395) continue;
      if (fx > 680 && fx < 800) continue;
      g.fillStyle(i % 2 === 0 ? 0xffe066 : 0xf472b6, 1);
      g.fillRect(fx, fy, 4, 4);
    }

    // Rumah kayu bertiang & pokok kelapa
    const houses = [
      [185, 250],
      [485, 240],
      [865, 255],
    ];
    for (const [hx, hy] of houses) {
      const img = this.add.image(hx, hy, 'kampung_house').setScale(1.35);
      this.bgLayer.add(img);
    }

    const palms = [
      [68, 220],
      [330, 215],
      [625, 228],
      [818, 420],
      [345, 445],
    ];
    for (const [px, py] of palms) {
      const tree = this.add.image(px, py, 'coconut_tree').setScale(1.35);
      this.bgLayer.add(tree);
      this.backdropItems.push({ obj: tree, baseX: px, speed: 1, kind: 'palm' });
    }

    // Ayam berjalan di halaman + penduduk kampung berjalan
    for (let i = 0; i < 4; i++) {
      const ch = this.add.image(250 + i * 110, 418 + (i % 2) * 32, i === 0 ? 'chicken_gold' : 'chicken_white').setScale(1.35);
      this.bgLayer.add(ch);
      this.backdropItems.push({ obj: ch, baseX: 250 + i * 110, speed: 24 + i * 7, kind: 'chicken' });
    }

    const villagers: Array<[string, number, number]> = [
      ['char_amir_1_0', 180, 352],
      ['char_meiling_2_0', 460, 358],
      ['char_arjun_3_0', 610, 350],
    ];
    for (const [tex, vx, vy] of villagers) {
      const v = this.add.image(vx, vy, tex).setScale(1.45);
      this.bgLayer.add(v);
      this.backdropItems.push({ obj: v, baseX: vx, speed: 32, kind: 'villager' });
    }
  }

  public applySnapshot(snap: MiniGameSnapshot): void {
    if (this.mode !== 'game' || this.activeGameId !== snap.gameId) {
      this.mode = 'game';
      this.activeGameId = snap.gameId;
      this.clearGameEntities();
      this.bgLayer.removeAll(true);
      this.backdropItems = [];
      this.drawMiniGameStaticArena(snap.gameId);
    }

    this.latestSnapshot = snap;

    // Bunyi kesan khas daripada event pelayan
    for (const ev of snap.events) {
      this.onSoundEvent?.(ev.type);
    }

    // Segerakkan watak pemain/AI
    const seenIds = new Set<string>();
    for (const actor of snap.actors) {
      seenIds.add(actor.id);
      let vis = this.actorVisuals.get(actor.id);
      if (!vis) {
        vis = this.createActorVisual(actor, snap.gameId);
        this.actorVisuals.set(actor.id, vis);
      }
      vis.targetX = actor.x;
      vis.targetY = actor.y;
      vis.targetZ = actor.zHeight;
      vis.targetAngle = actor.angle;
      vis.container.setVisible(!actor.eliminated);
      vis.shieldRing.setVisible(actor.shieldActive);

      if (snap.gameId === 'lumba-balik-kampung') {
        vis.sprite.setTexture(`car_${actor.slot}`);
        vis.sprite.setRotation(actor.angle);
      } else if (snap.gameId === 'tempur-tin') {
        vis.sprite.setTexture(`tank_${actor.slot}`);
        vis.sprite.setRotation(actor.angle);
      } else {
        const moving = actor.anim === 'walk' || actor.anim === 'run';
        vis.sprite.setTexture(getCharacterTextureKey(actor.characterId, actor.slot, moving, this.animTick));
        vis.sprite.setRotation(0);
        vis.sprite.setFlipX(actor.facing === 'left');
      }

      vis.sprite.setAlpha(actor.invulnerable && Math.floor(this.animTick / 4) % 2 === 0 ? 0.45 : 1);
    }

    for (const [id, vis] of this.actorVisuals.entries()) {
      if (!seenIds.has(id)) {
        vis.container.destroy();
        this.actorVisuals.delete(id);
      }
    }
  }

  private createActorVisual(actor: EntityActorSnapshot, gameId: PlayableMiniGameId): ActorVisual {
    const theme = PLAYER_SLOT_THEMES[actor.slot];
    const container = this.add.container(actor.x, actor.y);
    const shadow = this.add.ellipse(0, 14, 28, 12, 0x0f172a, 0.38);
    const initTex =
      gameId === 'lumba-balik-kampung'
        ? `car_${actor.slot}`
        : gameId === 'tempur-tin'
          ? `tank_${actor.slot}`
          : `char_${actor.characterId}_${actor.slot}_0`;
    const sprite = this.add.image(0, 0, initTex).setScale(1.4);
    const shieldRing = this.add.circle(0, 0, 27, 0x38bdf8, 0.25).setStrokeStyle(3, 0x73eff7, 0.95).setVisible(false);

    // Lencana P1/P2/P3/P4 berkontras tinggi (mesra buta warna & TV jauh!)
    const badge = this.add
      .text(0, -30, `${theme.code}${actor.isAI ? ' AI' : ''}`, {
        fontFamily: 'Nunito, sans-serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: theme.textHex,
        backgroundColor: theme.hex,
        padding: { x: 5, y: 1 },
      })
      .setOrigin(0.5);

    container.add([shadow, shieldRing, sprite, badge]);
    return {
      container,
      shadow,
      sprite,
      badge,
      shieldRing,
      targetX: actor.x,
      targetY: actor.y,
      targetZ: actor.zHeight,
      targetAngle: actor.angle,
    };
  }

  private drawMiniGameStaticArena(gameId: PlayableMiniGameId): void {
    const g = this.worldGraphics;
    g.clear();
    this.nightOverlay.clear();

    if (gameId === 'ayam-lepas') {
      g.fillStyle(0x52a648, 1);
      g.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);
      g.fillStyle(0xc89b66, 1);
      g.fillRoundedRect(140, 95, ARENA_WIDTH - 280, ARENA_HEIGHT - 190, 26);
      // Pagar kayu keliling halaman
      g.lineStyle(8, 0x6b4226, 1);
      g.strokeRect(14, 14, ARENA_WIDTH - 28, ARENA_HEIGHT - 28);
    } else if (gameId === 'jangan-jatuh') {
      // Kolam kampung berair biru-hijau di bawah pelantar kayu
      g.fillStyle(0x1f6f8b, 1);
      g.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);
      g.fillStyle(0x38a3c7, 0.45);
      for (let y = 30; y < ARENA_HEIGHT; y += 44) {
        g.fillRect(30 + (y % 70), y, 80, 5);
        g.fillRect(540 + (y % 50), y + 12, 95, 5);
      }
    } else if (gameId === 'bom-bertaburan') {
      // Padang pesta kampung berpanji-panji
      g.fillStyle(0x4b9e44, 1);
      g.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);
      g.lineStyle(4, 0xfef08a, 0.7);
      g.strokeRoundedRect(46, 46, ARENA_WIDTH - 92, ARENA_HEIGHT - 92, 18);
      g.strokeCircle(ARENA_WIDTH / 2, ARENA_HEIGHT / 2, 76);
    } else if (gameId === 'lumba-balik-kampung') {
      // Litar kampung: Sawah padi, jalan tar utara, jalan tanah selatan, sungai & jambatan kecil
      g.fillStyle(0x54a846, 1);
      g.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);
      // Sawah padi di tengah litar
      g.fillStyle(0x8cc63f, 1);
      g.fillRoundedRect(275, 190, 410, 170, 16);
      // Laluan litar utama
      g.lineStyle(88, 0x4b5563, 1);
      g.strokeRoundedRect(130, 112, 700, 326, 72);
      // Bahagian jalan tanah selatan
      g.fillStyle(0xb98552, 1);
      g.fillRect(190, 396, 580, 86);
      // Sungai kecil & jambatan kayu di timur
      g.fillStyle(0x3898c8, 1);
      g.fillRect(790, 230, 170, 62);
      g.fillStyle(0x8b5a2b, 1);
      g.fillRect(784, 224, 92, 74);
      // Garisan mula / penamat berpetak
      for (let i = 0; i < 8; i++) {
        g.fillStyle(i % 2 === 0 ? 0xffffff : 0x111827, 1);
        g.fillRect(285, 72 + i * 10, 10, 10);
      }
    } else if (gameId === 'tempur-tin') {
      // Arena kereta kebal arked tanah liat + sempadan batu
      g.fillStyle(0x8e795c, 1);
      g.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);
      g.lineStyle(12, 0x475569, 1);
      g.strokeRect(8, 8, ARENA_WIDTH - 16, ARENA_HEIGHT - 16);
    } else if (gameId === 'jangan-pandang-belakang') {
      // Kampung waktu malam biru-gelap dengan laluan kecil
      g.fillStyle(0x162426, 1);
      g.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);
      g.fillStyle(0x283635, 1);
      g.fillRect(90, 250, ARENA_WIDTH - 180, 46);
      g.fillRect(450, 70, 56, ARENA_HEIGHT - 140);
    }
  }

  private clearGameEntities(): void {
    for (const vis of this.actorVisuals.values()) vis.container.destroy();
    this.actorVisuals.clear();
    for (const sp of this.dynamicSprites.values()) sp.destroy();
    this.dynamicSprites.clear();
  }

  public update(_time: number, delta: number): void {
    this.animTick++;
    const dt = Math.min(0.05, delta / 1000);

    if (this.mode === 'backdrop') {
      if (!this.reducedMotion) {
        for (const item of this.backdropItems) {
          if (item.kind === 'palm') {
            item.obj.rotation = Math.sin(this.animTick * 0.03 + item.baseX) * 0.04;
          } else if (item.kind === 'chicken' || item.kind === 'villager') {
            item.obj.x += item.speed * dt;
            if (item.obj.x > ARENA_WIDTH + 30) item.obj.x = -30;
          }
        }
      }
      return;
    }

    // Interpolasi lancar kedudukan watak & depth sorting 2.5D mengikut kaki watak
    for (const vis of this.actorVisuals.values()) {
      vis.container.x = Phaser.Math.Linear(vis.container.x, vis.targetX, 0.35);
      vis.container.y = Phaser.Math.Linear(vis.container.y, vis.targetY, 0.35);
      vis.sprite.y = -vis.targetZ; // Ketinggian 2.5D semasa lompat!
      vis.badge.y = -32 - vis.targetZ;
      const shadowScale = Math.max(0.45, 1 - vis.targetZ / 95);
      vis.shadow.setScale(shadowScale, shadowScale);
      vis.container.setDepth(Math.floor(vis.container.y));
    }

    // Render elemen dinamik setiap mini-game
    this.fxGraphics.clear();
    this.nightOverlay.clear();
    const snap = this.latestSnapshot;
    if (!snap) return;

    // 1. Reban Ayam (Ayam Lepas!)
    if (snap.pens) {
      for (const pen of snap.pens) {
        const theme = PLAYER_SLOT_THEMES[pen.slot];
        this.fxGraphics.fillStyle(Phaser.Display.Color.HexStringToColor(theme.hex).color, 0.28);
        this.fxGraphics.fillRoundedRect(pen.x - pen.w / 2, pen.y - pen.h / 2, pen.w, pen.h, 8);
        this.fxGraphics.lineStyle(4, Phaser.Display.Color.HexStringToColor(theme.hex).color, 0.95);
        this.fxGraphics.strokeRoundedRect(pen.x - pen.w / 2, pen.y - pen.h / 2, pen.w, pen.h, 8);
      }
    }

    // 2. Jubin Lantai Runtuh (Jangan Jatuh!)
    if (snap.tiles) {
      for (const t of snap.tiles) {
        if (t.state === 4) continue;
        let color = 0xc8965d;
        if (t.state === 1) color = 0xe09f3e; // Mula retak
        else if (t.state === 2) color = Math.floor(this.animTick / 4) % 2 === 0 ? 0xe74c3c : 0xfacc15; // Berkelip amaran
        else if (t.state === 3) color = 0x7f1d1d; // Runtuh
        const shrink = t.state === 3 ? 10 : 3;
        this.fxGraphics.fillStyle(color, 1);
        this.fxGraphics.fillRect(t.x - t.size / 2 + shrink, t.y - t.size / 2 + shrink, t.size - shrink * 2, t.size - shrink * 2);
        this.fxGraphics.lineStyle(2, 0x4e2c14, 0.8);
        this.fxGraphics.strokeRect(t.x - t.size / 2 + shrink, t.y - t.size / 2 + shrink, t.size - shrink * 2, t.size - shrink * 2);
      }
    }

    // 3. Blok Halangan & Prop Arena
    if (snap.blocks) {
      for (const b of snap.blocks) {
        if (b.kind === 'puddle') {
          this.fxGraphics.fillStyle(0x38bdf8, 0.55);
          this.fxGraphics.fillEllipse(b.x, b.y, b.w, b.h);
        } else if (b.kind === 'stone') {
          this.fxGraphics.fillStyle(0x64748b, 1);
          this.fxGraphics.fillRect(b.x - b.w / 2, b.y - b.h / 2, b.w, b.h);
        } else if (b.kind === 'brick') {
          this.fxGraphics.fillStyle(b.hp === 1 ? 0x991b1b : 0xb45309, 1);
          this.fxGraphics.fillRect(b.x - b.w / 2, b.y - b.h / 2, b.w, b.h);
          this.fxGraphics.lineStyle(2, 0x451a03, 1);
          this.fxGraphics.strokeRect(b.x - b.w / 2, b.y - b.h / 2, b.w, b.h);
        } else if (b.kind === 'wood') {
          this.fxGraphics.fillStyle(0x9a6434, 1);
          this.fxGraphics.fillRect(b.x - b.w / 2, b.y - b.h / 2, b.w, b.h);
          this.fxGraphics.lineStyle(2, 0x5c3a1e, 1);
          this.fxGraphics.strokeRect(b.x - b.w / 2, b.y - b.h / 2, b.w, b.h);
        } else if (b.kind === 'grass') {
          this.fxGraphics.fillStyle(0x2ecc71, 0.52);
          this.fxGraphics.fillRect(b.x - b.w / 2, b.y - b.h / 2, b.w, b.h);
        } else if (b.kind === 'cone') {
          this.fxGraphics.fillStyle(0xf97316, 1);
          this.fxGraphics.fillTriangle(b.x, b.y - 12, b.x - 10, b.y + 10, b.x + 10, b.y + 10);
        } else if (b.kind === 'house' || b.kind === 'pondok') {
          this.fxGraphics.fillStyle(0x5d3a1a, 1);
          this.fxGraphics.fillRect(b.x - b.w / 2, b.y - b.h / 2, b.w, b.h);
          this.fxGraphics.fillStyle(0x334155, 1);
          this.fxGraphics.fillTriangle(b.x - b.w / 2 - 6, b.y - b.h / 2 + 8, b.x + b.w / 2 + 6, b.y - b.h / 2 + 8, b.x, b.y - b.h / 2 - 22);
        } else if (b.kind === 'banana') {
          this.fxGraphics.fillStyle(0x2e7d32, 1);
          this.fxGraphics.fillCircle(b.x, b.y, b.w / 2);
        } else if (b.kind === 'lamp') {
          this.fxGraphics.fillStyle(0xfef08a, 0.24);
          this.fxGraphics.fillCircle(b.x, b.y, 68);
          this.fxGraphics.fillStyle(0xfacc15, 1);
          this.fxGraphics.fillCircle(b.x, b.y, 7);
        }
      }
    }

    // 4. Power-ups & Projektil Kereta Kebal
    if (snap.powerups) {
      for (const pw of snap.powerups) {
        const col = pw.kind === 'speed' ? 0x38bdf8 : pw.kind === 'rapid' ? 0xfacc15 : 0x2ecc71;
        this.fxGraphics.fillStyle(col, 1);
        this.fxGraphics.fillCircle(pw.x, pw.y, 12);
        this.fxGraphics.lineStyle(2, 0xffffff, 1);
        this.fxGraphics.strokeCircle(pw.x, pw.y, 12);
      }
    }
    if (snap.projectiles) {
      for (const pr of snap.projectiles) {
        const col = Phaser.Display.Color.HexStringToColor(PLAYER_SLOT_THEMES[pr.slot].hex).color;
        this.fxGraphics.fillStyle(col, 1);
        this.fxGraphics.fillCircle(pr.x, pr.y, 6);
        this.fxGraphics.lineStyle(2, 0xfff8e7, 1);
        this.fxGraphics.strokeCircle(pr.x, pr.y, 6);
      }
    }

    // 5. Bom Kartun & Bayang Amaran (Bom Bertaburan!)
    const activeDynKeys = new Set<string>();
    if (snap.bombs) {
      for (const b of snap.bombs) {
        if (b.exploding) {
          this.fxGraphics.fillStyle(0xf97316, 0.78);
          this.fxGraphics.fillCircle(b.x, b.y, b.radius);
          this.fxGraphics.fillStyle(0xfef08a, 0.85);
          this.fxGraphics.fillCircle(b.x, b.y, b.radius * 0.55);
        } else {
          this.fxGraphics.fillStyle(0xe74c3c, 0.2 + b.progress * 0.25);
          this.fxGraphics.fillCircle(b.x, b.y, b.radius * (0.4 + b.progress * 0.6));
          this.fxGraphics.lineStyle(2, 0xef4444, 0.9);
          this.fxGraphics.strokeCircle(b.x, b.y, b.radius);
          const fallY = b.y - (1 - b.progress) * 180;
          activeDynKeys.add(b.id);
          this.upsertDynamicSprite(b.id, b.x, fallY, 'bomb_cartoon', 1.35, 920);
        }
      }
    }

    // 6. Ayam Kampung (Ayam Lepas!)
    if (snap.chickens) {
      for (const ch of snap.chickens) {
        activeDynKeys.add(ch.id);
        const sp = this.upsertDynamicSprite(
          ch.id,
          ch.x,
          ch.y,
          ch.golden ? 'chicken_gold' : 'chicken_white',
          1.35,
          Math.floor(ch.y) + 2
        );
        sp.setFlipX(ch.vx < 0);
      }
    }

    // 7. Hantu Kartun & Pancaran Lampu Suluh (Jangan Pandang Belakang!)
    if (snap.gameId === 'jangan-pandang-belakang') {
      // Kabus malam ringan
      this.nightOverlay.fillStyle(0x0b1021, 0.32);
      this.nightOverlay.fillRect(0, 0, ARENA_WIDTH, ARENA_HEIGHT);

      for (const a of snap.actors) {
        if (!a.eliminated && a.flashlightOn) {
          const coneLen = 195;
          const a1 = a.angle - 0.48;
          const a2 = a.angle + 0.48;
          this.fxGraphics.fillStyle(0xfef08a, 0.34);
          this.fxGraphics.fillTriangle(
            a.x,
            a.y,
            a.x + Math.cos(a1) * coneLen,
            a.y + Math.sin(a1) * coneLen,
            a.x + Math.cos(a2) * coneLen,
            a.y + Math.sin(a2) * coneLen
          );
        }
      }
      if (snap.ghosts) {
        for (const gh of snap.ghosts) {
          activeDynKeys.add(gh.id);
          this.upsertDynamicSprite(
            gh.id,
            gh.x,
            gh.y - Math.sin(this.animTick * 0.14) * 5,
            gh.slowed ? 'ghost_slowed' : 'ghost_normal',
            1.5,
            Math.floor(gh.y) + 5
          );
        }
      }
    }

    for (const [key, sp] of this.dynamicSprites.entries()) {
      if (!activeDynKeys.has(key)) {
        sp.destroy();
        this.dynamicSprites.delete(key);
      }
    }
  }

  private upsertDynamicSprite(
    id: string,
    x: number,
    y: number,
    tex: string,
    scale: number,
    depth: number
  ): Phaser.GameObjects.Image {
    let sp = this.dynamicSprites.get(id);
    if (!sp) {
      sp = this.add.image(x, y, tex).setScale(scale);
      this.dynamicSprites.set(id, sp);
    } else {
      sp.setPosition(x, y);
      if (sp.texture.key !== tex) sp.setTexture(tex);
    }
    sp.setDepth(depth);
    return sp;
  }
}

export class KampungPhaserHost {
  private game: Phaser.Game;
  private sceneRef: KampungScene;

  constructor(containerId: string, onSoundEvent?: (type: string) => void) {
    this.sceneRef = new KampungScene();
    this.sceneRef.configure({ onSoundEvent });

    this.game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: containerId,
      width: ARENA_WIDTH,
      height: ARENA_HEIGHT,
      pixelArt: true,
      roundPixels: true,
      backgroundColor: '#1e3c24',
      scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH,
      },
      scene: [this.sceneRef],
    });
  }

  public showBackdrop(): void {
    this.sceneRef.buildLivingKampungBackdrop();
  }

  public renderGameSnapshot(snap: MiniGameSnapshot): void {
    this.sceneRef.applySnapshot(snap);
  }

  public setReducedMotion(val: boolean): void {
    this.sceneRef.configure({ reducedMotion: val });
  }

  public destroy(): void {
    this.game.destroy(true);
  }
}
