import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  type MiniGameSnapshot,
  type ParticipantProfile,
  type PlayerInputPayload,
  type PlayerSlot,
} from '../../../shared/src/index';
import { AI_PROFILES, steerAwayFrom, steerToward } from '../AIEngine';
import {
  clampArena,
  createBaseActor,
  facingFromVector,
  toPublicActor,
  type InternalActor,
  type MiniGame,
  type MiniGameConfig,
  type ScoreResultEntry,
} from '../MiniGameInterface';

interface FallingBomb {
  id: string;
  x: number;
  y: number;
  timer: number;
  duration: number;
  radius: number;
  exploding: boolean;
  explodeTimer: number;
}

export class BomBertaburanGame implements MiniGame {
  public readonly id = 'bom-bertaburan' as const;
  private config!: MiniGameConfig;
  private actors = new Map<string, InternalActor>();
  private bombs: FallingBomb[] = [];
  private timeRemaining = 75;
  private elapsed = 0;
  private spawnTimer = 0;
  private bombSeq = 1;
  private aiTick = 0;
  private pendingEvents: MiniGameSnapshot['events'] = [];

  public initialize(config: MiniGameConfig): void {
    this.config = config;
    this.timeRemaining = config.durationSec || 75;
    this.elapsed = 0;
    this.actors.clear();
    this.bombs = [];
    this.pendingEvents = [];
  }

  public spawnPlayers(participants: ParticipantProfile[]): void {
    const spots: Record<PlayerSlot, [number, number]> = {
      1: [340, 210],
      2: [620, 210],
      3: [340, 350],
      4: [620, 350],
    };
    for (const p of participants) {
      const [sx, sy] = spots[p.slot];
      this.actors.set(p.id, createBaseActor(p, sx, sy, 3)); // 3 nyawa setiap pemain
    }
  }

  public handleInput(playerId: string, input: PlayerInputPayload): void {
    const actor = this.actors.get(playerId);
    if (!actor || actor.eliminated) return;
    actor.input = input;
  }

  private spawnBomb(): void {
    const x = 90 + Math.random() * (ARENA_WIDTH - 180);
    const y = 90 + Math.random() * (ARENA_HEIGHT - 180);
    const dur = Math.max(0.9, 1.75 - this.elapsed * 0.01);
    this.bombs.push({
      id: `bom-${this.bombSeq++}`,
      x,
      y,
      timer: dur,
      duration: dur,
      radius: 56 + Math.random() * 16,
      exploding: false,
      explodeTimer: 0.4,
    });
  }

  public updateAI(): void {
    this.aiTick++;
    const profile = AI_PROFILES[this.config.aiDifficulty];

    for (const actor of this.actors.values()) {
      if (!actor.isAI || actor.eliminated) continue;
      let danger: FallingBomb | null = null;
      let minDist = Infinity;
      for (const b of this.bombs) {
        const d = Math.hypot(b.x - actor.x, b.y - actor.y);
        if (d < b.radius + 45 && d < minDist) {
          minDist = d;
          danger = b;
        }
      }

      if (danger) {
        const dodgeJump = minDist < danger.radius && danger.timer < 0.35 && Math.random() < profile.reactionChance;
        actor.input = steerAwayFrom(actor.x, actor.y, danger.x, danger.y, profile, dodgeJump, true, this.aiTick);
      } else {
        actor.input = steerToward(actor.x, actor.y, ARENA_WIDTH / 2, ARENA_HEIGHT / 2, profile, false, false, this.aiTick);
      }
    }
  }

  public update(dt: number): void {
    this.elapsed += dt;
    this.timeRemaining = Math.max(0, this.timeRemaining - dt);
    this.pendingEvents = [];

    // Kekerapan bom meningkat mengikut masa
    const interval = Math.max(0.24, 0.95 - this.elapsed * 0.011);
    this.spawnTimer += dt;
    if (this.spawnTimer >= interval) {
      this.spawnTimer = 0;
      this.spawnBomb();
      if (this.elapsed > 28 && Math.random() < 0.45) this.spawnBomb();
    }

    for (const actor of this.actors.values()) {
      if (actor.eliminated) continue;
      actor.survivalTime += dt;
      actor.score = actor.lives * 100 + Math.round(actor.survivalTime * 5);
      actor.invulnerableTimer = Math.max(0, actor.invulnerableTimer - dt);

      const mag = Math.min(1, Math.hypot(actor.input.x, actor.input.y));
      const sprinting = actor.input.actionB && actor.stamina > 8 && mag > 0.1;
      if (sprinting) actor.stamina = Math.max(0, actor.stamina - dt * 42);
      else actor.stamina = Math.min(100, actor.stamina + dt * 30);

      const speed = sprinting ? 245 : 185;
      actor.vx = mag > 0.1 ? (actor.input.x / Math.max(1, mag)) * speed * mag : 0;
      actor.vy = mag > 0.1 ? (actor.input.y / Math.max(1, mag)) * speed * mag : 0;
      actor.x += actor.vx * dt;
      actor.y += actor.vy * dt;
      clampArena(actor, 36);

      const justJump = actor.input.actionA && !actor.prevActionA;
      actor.prevActionA = actor.input.actionA;
      actor.prevActionB = actor.input.actionB;

      if (justJump && actor.zHeight <= 0) {
        actor.vz = 250;
        actor.zHeight = 1;
      }
      if (actor.zHeight > 0 || actor.vz !== 0) {
        actor.zHeight += actor.vz * dt;
        actor.vz -= 760 * dt;
        if (actor.zHeight <= 0) {
          actor.zHeight = 0;
          actor.vz = 0;
        }
      }

      actor.facing = facingFromVector(actor.vx, actor.vy, actor.facing);
      if (actor.invulnerableTimer > 1.0) actor.anim = 'hit';
      else if (actor.zHeight > 0) actor.anim = 'jump';
      else if (sprinting) actor.anim = 'run';
      else if (mag > 0.1) actor.anim = 'walk';
      else actor.anim = 'idle';
    }

    // Kemas kini bom & letupan kartun
    for (let i = this.bombs.length - 1; i >= 0; i--) {
      const b = this.bombs[i];
      if (!b.exploding) {
        b.timer -= dt;
        if (b.timer <= 0) {
          b.exploding = true;
          this.pendingEvents.push({ type: 'bomb_explode', x: b.x, y: b.y });
          for (const actor of this.actors.values()) {
            if (actor.eliminated || actor.invulnerableTimer > 0) continue;
            const d = Math.hypot(actor.x - b.x, actor.y - b.y);
            // Lompat tinggi di tepi letupan boleh mengelak gelombang rendah!
            const effectiveRadius = actor.zHeight > 22 ? b.radius * 0.62 : b.radius;
            if (d <= effectiveRadius) {
              actor.lives = Math.max(0, actor.lives - 1);
              actor.invulnerableTimer = 1.6;
              actor.anim = 'hit';
              if (actor.lives <= 0) {
                actor.eliminated = true;
                actor.anim = 'fall';
                this.pendingEvents.push({ type: 'player_eliminated', x: actor.x, y: actor.y, slot: actor.slot });
              }
            }
          }
        }
      } else {
        b.explodeTimer -= dt;
        if (b.explodeTimer <= 0) {
          this.bombs.splice(i, 1);
        }
      }
    }
  }

  public calculateScore(): ScoreResultEntry[] {
    const list = Array.from(this.actors.values()).sort((a, b) => {
      if (a.eliminated !== b.eliminated) return a.eliminated ? 1 : -1;
      if (b.lives !== a.lives) return b.lives - a.lives;
      return b.survivalTime - a.survivalTime;
    });
    return list.map((a, idx) => ({
      playerId: a.id,
      rawScore: a.lives * 100 + Math.round(a.survivalTime),
      metricLabel: `${a.lives} nyawa • ${a.survivalTime.toFixed(1)}s`,
      rank: idx + 1,
    }));
  }

  public checkWinner(): { finished: boolean; winnerId: string | null; reason: string } {
    const alive = Array.from(this.actors.values()).filter((a) => !a.eliminated);
    if (this.config.soloPractice) {
      if (alive.length === 0 || this.timeRemaining <= 0) {
        return { finished: true, winnerId: alive[0]?.id ?? null, reason: alive.length === 0 ? 'Nyawa habis!' : 'Masa latihan tamat!' };
      }
      return { finished: false, winnerId: null, reason: '' };
    }
    if (alive.length <= 1 || this.timeRemaining <= 0) {
      const scores = this.calculateScore();
      return { finished: true, winnerId: scores[0]?.playerId ?? null, reason: alive.length <= 1 ? 'Juara bertahan!' : 'Masa tamat!' };
    }
    return { finished: false, winnerId: null, reason: '' };
  }

  public serializeState(): MiniGameSnapshot {
    return {
      gameId: this.id,
      timeRemainingSec: Math.ceil(this.timeRemaining),
      elapsedSec: Math.round(this.elapsed * 10) / 10,
      actors: Array.from(this.actors.values()).map(toPublicActor),
      bombs: this.bombs.map((b) => ({
        id: b.id,
        x: Math.round(b.x),
        y: Math.round(b.y),
        progress: b.exploding ? 1 : Math.max(0, Math.min(1, 1 - b.timer / b.duration)),
        radius: Math.round(b.radius),
        exploding: b.exploding,
      })),
      events: this.pendingEvents,
    };
  }

  public cleanup(): void {
    this.actors.clear();
    this.bombs = [];
  }
}
