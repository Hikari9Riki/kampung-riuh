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
  createBaseActor,
  facingFromVector,
  toPublicActor,
  type InternalActor,
  type MiniGame,
  type MiniGameConfig,
  type ScoreResultEntry,
} from '../MiniGameInterface';

interface FloorTile {
  col: number;
  row: number;
  x: number;
  y: number;
  size: number;
  state: 0 | 1 | 2 | 3 | 4; // 0:Normal, 1:Retak, 2:Berkelip, 3:Runtuh, 4:Hilang
  timer: number;
}

export class JanganJatuhGame implements MiniGame {
  public readonly id = 'jangan-jatuh' as const;
  private config!: MiniGameConfig;
  private actors = new Map<string, InternalActor>();
  private tiles: FloorTile[] = [];
  private readonly cols = 12;
  private readonly rows = 7;
  private readonly tileSize = 58;
  private readonly originX = (ARENA_WIDTH - 12 * 58) / 2;
  private readonly originY = (ARENA_HEIGHT - 7 * 58) / 2 + 12;

  private timeRemaining = 75;
  private elapsed = 0;
  private randomDecayTimer = 0;
  private aiTick = 0;
  private pendingEvents: MiniGameSnapshot['events'] = [];

  public initialize(config: MiniGameConfig): void {
    this.config = config;
    this.timeRemaining = config.durationSec || 75;
    this.elapsed = 0;
    this.actors.clear();
    this.tiles = [];
    this.pendingEvents = [];

    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        this.tiles.push({
          col: c,
          row: r,
          x: this.originX + c * this.tileSize + this.tileSize / 2,
          y: this.originY + r * this.tileSize + this.tileSize / 2,
          size: this.tileSize,
          state: 0,
          timer: 0,
        });
      }
    }
  }

  public spawnPlayers(participants: ParticipantProfile[]): void {
    const spots: Record<PlayerSlot, [number, number]> = {
      1: [this.originX + 3 * this.tileSize, this.originY + 2 * this.tileSize],
      2: [this.originX + 9 * this.tileSize, this.originY + 2 * this.tileSize],
      3: [this.originX + 3 * this.tileSize, this.originY + 5 * this.tileSize],
      4: [this.originX + 9 * this.tileSize, this.originY + 5 * this.tileSize],
    };
    for (const p of participants) {
      const [sx, sy] = spots[p.slot];
      this.actors.set(p.id, createBaseActor(p, sx, sy, 1));
    }
  }

  public handleInput(playerId: string, input: PlayerInputPayload): void {
    const actor = this.actors.get(playerId);
    if (!actor || actor.eliminated) return;
    actor.input = input;
  }

  private tileAt(x: number, y: number): FloorTile | null {
    const c = Math.floor((x - this.originX) / this.tileSize);
    const r = Math.floor((y - this.originY) / this.tileSize);
    if (c < 0 || c >= this.cols || r < 0 || r >= this.rows) return null;
    return this.tiles[r * this.cols + c] ?? null;
  }

  public updateAI(): void {
    this.aiTick++;
    const profile = AI_PROFILES[this.config.aiDifficulty];

    for (const actor of this.actors.values()) {
      if (!actor.isAI || actor.eliminated) continue;
      const curTile = this.tileAt(actor.x, actor.y);
      const needsMove = !curTile || curTile.state >= 1;

      if (needsMove) {
        let safest: FloorTile | null = null;
        let bestScore = Infinity;
        for (const t of this.tiles) {
          if (t.state >= 3) continue;
          const dist = Math.hypot(t.x - actor.x, t.y - actor.y);
          const score = dist + t.state * 90;
          if (score < bestScore) {
            bestScore = score;
            safest = t;
          }
        }
        if (safest) {
          const jumpNeeded = (!curTile || curTile.state >= 2) && actor.zHeight <= 0 && Math.random() < profile.reactionChance;
          actor.input = steerToward(actor.x, actor.y, safest.x, safest.y, profile, jumpNeeded, true, this.aiTick);
        }
      } else {
        actor.input = { sequence: this.aiTick, x: 0, y: 0, actionA: false, actionB: false };
      }
    }
  }

  public update(dt: number): void {
    this.elapsed += dt;
    this.timeRemaining = Math.max(0, this.timeRemaining - dt);
    this.pendingEvents = [];

    // Keruntuhan jubin rawak semakin pantas mengikut masa (arena mengecil dari pinggir)
    const decayInterval = Math.max(0.28, 1.3 - this.elapsed * 0.015);
    this.randomDecayTimer += dt;
    if (this.randomDecayTimer >= decayInterval) {
      this.randomDecayTimer = 0;
      const intact = this.tiles.filter((t) => t.state === 0);
      if (intact.length > 4) {
        // Beri keutamaan kepada jubin pinggir dahulu supaya arena mengecil secara semula jadi
        intact.sort((a, b) => {
          const da = Math.hypot(a.col - this.cols / 2, a.row - this.rows / 2);
          const db = Math.hypot(b.col - this.cols / 2, b.row - this.rows / 2);
          return db - da;
        });
        const pickPool = Math.min(intact.length, 8);
        const chosen = intact[Math.floor(Math.random() * pickPool)];
        if (chosen) {
          chosen.state = 1;
          chosen.timer = 0.85;
          this.pendingEvents.push({ type: 'tile_crack', x: chosen.x, y: chosen.y });
        }
      }
    }

    // Urutan 5 fasa jubin: 0 Normal -> 1 Retak -> 2 Berkelip -> 3 Runtuh -> 4 Hilang
    for (const t of this.tiles) {
      if (t.state >= 1 && t.state <= 3) {
        t.timer -= dt;
        if (t.timer <= 0) {
          t.state = (t.state + 1) as 1 | 2 | 3 | 4;
          t.timer = t.state === 2 ? 0.75 : t.state === 3 ? 0.35 : 0;
        }
      }
    }

    for (const actor of this.actors.values()) {
      if (actor.eliminated) continue;
      actor.survivalTime += dt;
      actor.score = Math.round(actor.survivalTime * 10);
      actor.sprintCooldown = Math.max(0, actor.sprintCooldown - dt);

      const mag = Math.min(1, Math.hypot(actor.input.x, actor.input.y));
      const sprinting = actor.input.actionB && actor.stamina > 10 && mag > 0.1;
      if (sprinting) actor.stamina = Math.max(0, actor.stamina - dt * 45);
      else actor.stamina = Math.min(100, actor.stamina + dt * 28);

      const speed = sprinting ? 235 : 172;
      actor.vx = mag > 0.1 ? (actor.input.x / Math.max(1, mag)) * speed * mag : 0;
      actor.vy = mag > 0.1 ? (actor.input.y / Math.max(1, mag)) * speed * mag : 0;
      actor.x += actor.vx * dt;
      actor.y += actor.vy * dt;

      // Mekanik lompat 2.5D dengan koordinat ketinggian visual (zHeight) berasingan
      const justPressedJump = actor.input.actionA && !actor.prevActionA;
      actor.prevActionA = actor.input.actionA;
      actor.prevActionB = actor.input.actionB;

      if (justPressedJump && actor.zHeight <= 0) {
        actor.vz = 260;
        actor.zHeight = 1;
      }

      if (actor.zHeight > 0 || actor.vz !== 0) {
        actor.zHeight += actor.vz * dt;
        actor.vz -= 740 * dt;
        if (actor.zHeight <= 0) {
          actor.zHeight = 0;
          actor.vz = 0;
        }
      }

      actor.facing = facingFromVector(actor.vx, actor.vy, actor.facing);
      if (actor.zHeight > 0) actor.anim = 'jump';
      else if (sprinting) actor.anim = 'run';
      else if (mag > 0.1) actor.anim = 'walk';
      else actor.anim = 'idle';

      // Semak jubin di bawah bayang-bayang kaki apabila mendarat (zHeight === 0)
      if (actor.zHeight <= 0) {
        const tile = this.tileAt(actor.x, actor.y);
        if (!tile || tile.state === 4) {
          actor.eliminated = true;
          actor.lives = 0;
          actor.anim = 'fall';
          this.pendingEvents.push({ type: 'player_eliminated', x: actor.x, y: actor.y, slot: actor.slot });
        } else if (tile.state === 0) {
          tile.state = 1;
          tile.timer = 0.7;
          this.pendingEvents.push({ type: 'tile_crack', x: tile.x, y: tile.y });
        }
      }
    }
  }

  public calculateScore(): ScoreResultEntry[] {
    const list = Array.from(this.actors.values()).sort((a, b) => {
      if (a.eliminated !== b.eliminated) return a.eliminated ? 1 : -1;
      return b.survivalTime - a.survivalTime;
    });
    return list.map((a, idx) => ({
      playerId: a.id,
      rawScore: Math.round(a.survivalTime * 10),
      metricLabel: `${a.survivalTime.toFixed(1)}s bertahan`,
      rank: idx + 1,
    }));
  }

  public checkWinner(): { finished: boolean; winnerId: string | null; reason: string } {
    const alive = Array.from(this.actors.values()).filter((a) => !a.eliminated);
    if (this.config.soloPractice) {
      if (alive.length === 0 || this.timeRemaining <= 0) {
        return { finished: true, winnerId: alive[0]?.id ?? null, reason: alive.length === 0 ? 'Anda terjatuh!' : 'Rekod latihan tamat!' };
      }
      return { finished: false, winnerId: null, reason: '' };
    }
    if (alive.length <= 1 || this.timeRemaining <= 0) {
      const scores = this.calculateScore();
      return { finished: true, winnerId: scores[0]?.playerId ?? null, reason: alive.length <= 1 ? 'Peserta terakhir bertahan!' : 'Masa tamat!' };
    }
    return { finished: false, winnerId: null, reason: '' };
  }

  public serializeState(): MiniGameSnapshot {
    return {
      gameId: this.id,
      timeRemainingSec: Math.ceil(this.timeRemaining),
      elapsedSec: Math.round(this.elapsed * 10) / 10,
      actors: Array.from(this.actors.values()).map(toPublicActor),
      tiles: this.tiles.map((t) => ({ col: t.col, row: t.row, x: t.x, y: t.y, size: t.size, state: t.state })),
      events: this.pendingEvents,
    };
  }

  public cleanup(): void {
    this.actors.clear();
    this.tiles = [];
  }
}
