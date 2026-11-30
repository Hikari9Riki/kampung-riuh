import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  type MiniGameSnapshot,
  type ParticipantProfile,
  type PlayerInputPayload,
  type PlayerSlot,
} from '../../../shared/src/index';
import { AI_PROFILES, steerToward } from '../AIEngine';
import {
  clampArena,
  createBaseActor,
  resolveCircleRectCollision,
  toPublicActor,
  type InternalActor,
  type MiniGame,
  type MiniGameConfig,
  type ScoreResultEntry,
} from '../MiniGameInterface';

interface ArenaBlock {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  kind: 'stone' | 'brick' | 'wood' | 'grass';
  hp: number;
}

interface TankBullet {
  id: string;
  ownerId: string;
  slot: PlayerSlot;
  x: number;
  y: number;
  vx: number;
  vy: number;
  ttl: number;
}

interface PowerUpItem {
  id: string;
  x: number;
  y: number;
  kind: 'speed' | 'rapid' | 'heal';
}

export class TempurTinGame implements MiniGame {
  public readonly id = 'tempur-tin' as const;
  private config!: MiniGameConfig;
  private actors = new Map<string, InternalActor>();
  private blocks: ArenaBlock[] = [];
  private bullets: TankBullet[] = [];
  private powerups: PowerUpItem[] = [];
  private rapidTimers = new Map<string, number>();
  private speedTimers = new Map<string, number>();
  private timeRemaining = 90;
  private elapsed = 0;
  private powerupSpawnTimer = 6;
  private seq = 1;
  private aiTick = 0;
  private pendingEvents: MiniGameSnapshot['events'] = [];

  public initialize(config: MiniGameConfig): void {
    this.config = config;
    this.timeRemaining = config.durationSec || 90;
    this.elapsed = 0;
    this.actors.clear();
    this.bullets = [];
    this.powerups = [];
    this.rapidTimers.clear();
    this.speedTimers.clear();
    this.pendingEvents = [];

    // Susunan arena arked kereta kebal: batu kekal, tembok bata & kotak kayu boleh musnah, rumput
    this.blocks = [
      { id: 'st-1', x: 480, y: 270, w: 68, h: 68, kind: 'stone', hp: 999 },
      { id: 'br-1', x: 310, y: 170, w: 64, h: 36, kind: 'brick', hp: 2 },
      { id: 'br-2', x: 650, y: 170, w: 64, h: 36, kind: 'brick', hp: 2 },
      { id: 'br-3', x: 310, y: 370, w: 64, h: 36, kind: 'brick', hp: 2 },
      { id: 'br-4', x: 650, y: 370, w: 64, h: 36, kind: 'brick', hp: 2 },
      { id: 'wd-1', x: 480, y: 135, w: 50, h: 42, kind: 'wood', hp: 1 },
      { id: 'wd-2', x: 480, y: 405, w: 50, h: 42, kind: 'wood', hp: 1 },
      { id: 'wd-3', x: 225, y: 270, w: 46, h: 52, kind: 'wood', hp: 1 },
      { id: 'wd-4', x: 735, y: 270, w: 46, h: 52, kind: 'wood', hp: 1 },
      { id: 'gr-1', x: 380, y: 270, w: 56, h: 56, kind: 'grass', hp: 999 },
      { id: 'gr-2', x: 580, y: 270, w: 56, h: 56, kind: 'grass', hp: 999 },
    ];
  }

  public spawnPlayers(participants: ParticipantProfile[]): void {
    const spots: Record<PlayerSlot, [number, number, number]> = {
      1: [110, 105, 0],
      2: [ARENA_WIDTH - 110, 105, Math.PI],
      3: [110, ARENA_HEIGHT - 105, 0],
      4: [ARENA_WIDTH - 110, ARENA_HEIGHT - 105, Math.PI],
    };
    for (const p of participants) {
      const [sx, sy, ang] = spots[p.slot];
      const actor = createBaseActor(p, sx, sy, 4);
      actor.angle = ang;
      this.actors.set(p.id, actor);
    }
  }

  public handleInput(playerId: string, input: PlayerInputPayload): void {
    const actor = this.actors.get(playerId);
    if (!actor || actor.eliminated) return;
    actor.input = input;
  }

  public updateAI(): void {
    this.aiTick++;
    const profile = AI_PROFILES[this.config.aiDifficulty];

    for (const actor of this.actors.values()) {
      if (!actor.isAI || actor.eliminated) continue;

      // Cari sasaran pemain lawan terdekat
      let target: InternalActor | null = null;
      let minDist = Infinity;
      for (const other of this.actors.values()) {
        if (other.id === actor.id || other.eliminated) continue;
        const d = Math.hypot(other.x - actor.x, other.y - actor.y);
        if (d < minDist) {
          minDist = d;
          target = other;
        }
      }

      // Aktifkan perisai jika peluru menghampiri
      const incomingBullet = this.bullets.some(
        (b) => b.ownerId !== actor.id && Math.hypot(b.x - actor.x, b.y - actor.y) < 75
      );
      const useShield = incomingBullet && actor.shieldCooldown <= 0 && Math.random() < profile.reactionChance;

      if (target) {
        const shouldFire = minDist < 420 && actor.actionCooldown <= 0 && Math.random() < profile.aimAccuracy;
        if (minDist < 170) {
          // Bergerak ke tepi sambil menghala lawan
          actor.input = steerToward(actor.x, actor.y, target.x + 80, target.y - 60, profile, shouldFire, useShield, this.aiTick);
        } else {
          actor.input = steerToward(actor.x, actor.y, target.x, target.y, profile, shouldFire, useShield, this.aiTick);
        }
      }
    }
  }

  public update(dt: number): void {
    this.elapsed += dt;
    this.timeRemaining = Math.max(0, this.timeRemaining - dt);
    this.pendingEvents = [];

    // Power-up berkala
    this.powerupSpawnTimer -= dt;
    if (this.powerupSpawnTimer <= 0 && this.powerups.length < 3) {
      this.powerupSpawnTimer = 11;
      const kinds: Array<'speed' | 'rapid' | 'heal'> = ['speed', 'rapid', 'heal'];
      this.powerups.push({
        id: `pw-${this.seq++}`,
        x: 190 + Math.random() * (ARENA_WIDTH - 380),
        y: 120 + Math.random() * (ARENA_HEIGHT - 240),
        kind: kinds[Math.floor(Math.random() * kinds.length)],
      });
    }

    for (const actor of this.actors.values()) {
      if (actor.eliminated) continue;
      actor.survivalTime += dt;
      actor.actionCooldown = Math.max(0, actor.actionCooldown - dt);
      actor.shieldTimer = Math.max(0, actor.shieldTimer - dt);
      actor.shieldCooldown = Math.max(0, actor.shieldCooldown - dt);
      actor.invulnerableTimer = Math.max(0, actor.invulnerableTimer - dt);

      const rapidT = Math.max(0, (this.rapidTimers.get(actor.id) || 0) - dt);
      const speedT = Math.max(0, (this.speedTimers.get(actor.id) || 0) - dt);
      this.rapidTimers.set(actor.id, rapidT);
      this.speedTimers.set(actor.id, speedT);

      const mag = Math.min(1, Math.hypot(actor.input.x, actor.input.y));
      const spd = speedT > 0 ? 220 : 162;
      if (mag > 0.14) {
        actor.angle = Math.atan2(actor.input.y, actor.input.x);
        actor.vx = (actor.input.x / Math.max(1, mag)) * spd * mag;
        actor.vy = (actor.input.y / Math.max(1, mag)) * spd * mag;
        actor.anim = 'walk';
      } else {
        actor.vx = 0;
        actor.vy = 0;
        actor.anim = 'idle';
      }

      actor.x += actor.vx * dt;
      actor.y += actor.vy * dt;
      clampArena(actor, 32);

      for (const blk of this.blocks) {
        if (blk.kind === 'grass') continue;
        resolveCircleRectCollision(actor, 20, blk);
      }

      // Kutip power-up
      for (let i = this.powerups.length - 1; i >= 0; i--) {
        const pw = this.powerups[i];
        if (Math.hypot(actor.x - pw.x, actor.y - pw.y) < 30) {
          if (pw.kind === 'speed') this.speedTimers.set(actor.id, 7);
          if (pw.kind === 'rapid') this.rapidTimers.set(actor.id, 7);
          if (pw.kind === 'heal') actor.lives = Math.min(5, actor.lives + 1);
          this.powerups.splice(i, 1);
          this.pendingEvents.push({ type: 'powerup_pickup', x: pw.x, y: pw.y, slot: actor.slot });
        }
      }

      // Butang A: Tembak peluru kartun + kesan recoil ringan
      if (actor.input.actionA && actor.actionCooldown <= 0) {
        actor.actionCooldown = rapidT > 0 ? 0.34 : 0.68;
        const bx = actor.x + Math.cos(actor.angle) * 24;
        const by = actor.y + Math.sin(actor.angle) * 24;
        this.bullets.push({
          id: `bul-${this.seq++}`,
          ownerId: actor.id,
          slot: actor.slot,
          x: bx,
          y: by,
          vx: Math.cos(actor.angle) * 410,
          vy: Math.sin(actor.angle) * 410,
          ttl: 2.0,
        });
        // Recoil ringan
        actor.x -= Math.cos(actor.angle) * 4;
        actor.y -= Math.sin(actor.angle) * 4;
        this.pendingEvents.push({ type: 'tank_fire', x: bx, y: by, slot: actor.slot });
      }

      // Butang B: Perisai Sementara
      if (actor.input.actionB && actor.shieldCooldown <= 0) {
        actor.shieldTimer = 2.2;
        actor.shieldCooldown = 6.5;
        this.pendingEvents.push({ type: 'shield_on', x: actor.x, y: actor.y, slot: actor.slot });
      }
    }

    // Kemas kini projektil & pelanggaran halangan / kereta kebal
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.ttl -= dt;

      if (b.ttl <= 0 || b.x < 12 || b.x > ARENA_WIDTH - 12 || b.y < 12 || b.y > ARENA_HEIGHT - 12) {
        this.bullets.splice(i, 1);
        continue;
      }

      let removed = false;
      for (let j = this.blocks.length - 1; j >= 0; j--) {
        const blk = this.blocks[j];
        if (blk.kind === 'grass') continue;
        if (Math.abs(b.x - blk.x) <= blk.w / 2 + 5 && Math.abs(b.y - blk.y) <= blk.h / 2 + 5) {
          if (blk.kind === 'wood' || blk.kind === 'brick') {
            blk.hp -= 1;
            if (blk.hp <= 0) {
              this.pendingEvents.push({ type: 'block_break', x: blk.x, y: blk.y });
              this.blocks.splice(j, 1);
            }
          }
          this.bullets.splice(i, 1);
          removed = true;
          break;
        }
      }
      if (removed) continue;

      for (const actor of this.actors.values()) {
        if (actor.id === b.ownerId || actor.eliminated) continue;
        if (Math.hypot(b.x - actor.x, b.y - actor.y) < 22) {
          if (actor.shieldTimer <= 0 && actor.invulnerableTimer <= 0) {
            actor.lives = Math.max(0, actor.lives - 1);
            actor.invulnerableTimer = 0.65;
            actor.anim = 'hit';
            const shooter = this.actors.get(b.ownerId);
            if (shooter) shooter.score += 1;
            this.pendingEvents.push({ type: 'tank_hit', x: actor.x, y: actor.y, slot: actor.slot });
            if (actor.lives <= 0) {
              actor.eliminated = true;
              actor.anim = 'fall';
              if (shooter) shooter.score += 3;
              this.pendingEvents.push({ type: 'player_eliminated', x: actor.x, y: actor.y, slot: actor.slot });
            }
          }
          this.bullets.splice(i, 1);
          break;
        }
      }
    }
  }

  public calculateScore(): ScoreResultEntry[] {
    const list = Array.from(this.actors.values()).sort((a, b) => {
      if (a.eliminated !== b.eliminated) return a.eliminated ? 1 : -1;
      if (b.score !== a.score) return b.score - a.score;
      return b.lives - a.lives;
    });
    return list.map((a, idx) => ({
      playerId: a.id,
      rawScore: a.score * 50 + a.lives * 20,
      metricLabel: `${a.lives} nyawa • ${a.score} skor`,
      rank: idx + 1,
    }));
  }

  public checkWinner(): { finished: boolean; winnerId: string | null; reason: string } {
    const alive = Array.from(this.actors.values()).filter((a) => !a.eliminated);
    if (this.config.soloPractice) {
      if (alive.length === 0 || this.timeRemaining <= 0) {
        return { finished: true, winnerId: alive[0]?.id ?? null, reason: 'Latihan selesai!' };
      }
      return { finished: false, winnerId: null, reason: '' };
    }
    if (alive.length <= 1 || this.timeRemaining <= 0) {
      const scores = this.calculateScore();
      return { finished: true, winnerId: scores[0]?.playerId ?? null, reason: alive.length <= 1 ? 'Kereta kebal terakhir!' : 'Masa tamat!' };
    }
    return { finished: false, winnerId: null, reason: '' };
  }

  public serializeState(): MiniGameSnapshot {
    return {
      gameId: this.id,
      timeRemainingSec: Math.ceil(this.timeRemaining),
      elapsedSec: Math.round(this.elapsed * 10) / 10,
      actors: Array.from(this.actors.values()).map(toPublicActor),
      projectiles: this.bullets.map((b) => ({
        id: b.id,
        ownerId: b.ownerId,
        slot: b.slot,
        x: Math.round(b.x),
        y: Math.round(b.y),
      })),
      blocks: this.blocks,
      powerups: this.powerups,
      events: this.pendingEvents,
    };
  }

  public cleanup(): void {
    this.actors.clear();
    this.bullets = [];
    this.blocks = [];
    this.powerups = [];
  }
}
