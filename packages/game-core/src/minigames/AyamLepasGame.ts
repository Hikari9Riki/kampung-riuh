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
  facingFromVector,
  resolveCircleRectCollision,
  toPublicActor,
  type InternalActor,
  type MiniGame,
  type MiniGameConfig,
  type ScoreResultEntry,
} from '../MiniGameInterface';

interface ChickenEntity {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  golden: boolean;
  capturedBy: string | null;
  wanderTimer: number;
}

interface PenZone {
  slot: PlayerSlot;
  x: number;
  y: number;
  w: number;
  h: number;
}

export class AyamLepasGame implements MiniGame {
  public readonly id = 'ayam-lepas' as const;
  private config!: MiniGameConfig;
  private actors = new Map<string, InternalActor>();
  private chickens: ChickenEntity[] = [];
  private pens: PenZone[] = [];
  private obstacles: Array<{ id: string; x: number; y: number; w: number; h: number; kind: 'wood' | 'puddle' | 'grass' }> = [];
  private timeRemaining = 90;
  private elapsed = 0;
  private spawnTimer = 0;
  private chickenSeq = 1;
  private aiTick = 0;
  private pendingEvents: MiniGameSnapshot['events'] = [];

  public initialize(config: MiniGameConfig): void {
    this.config = config;
    this.timeRemaining = config.durationSec || 90;
    this.elapsed = 0;
    this.actors.clear();
    this.chickens = [];
    this.pendingEvents = [];

    this.pens = [
      { slot: 1, x: 86, y: 86, w: 112, h: 92 },
      { slot: 2, x: ARENA_WIDTH - 86, y: 86, w: 112, h: 92 },
      { slot: 3, x: 86, y: ARENA_HEIGHT - 86, w: 112, h: 92 },
      { slot: 4, x: ARENA_WIDTH - 86, y: ARENA_HEIGHT - 86, w: 112, h: 92 },
    ];

    this.obstacles = [
      { id: 'obs-1', x: 340, y: 190, w: 56, h: 42, kind: 'wood' },
      { id: 'obs-2', x: 620, y: 190, w: 56, h: 42, kind: 'wood' },
      { id: 'obs-3', x: 480, y: 270, w: 72, h: 52, kind: 'puddle' },
      { id: 'obs-4', x: 340, y: 360, w: 56, h: 42, kind: 'wood' },
      { id: 'obs-5', x: 620, y: 360, w: 56, h: 42, kind: 'wood' },
    ];

    for (let i = 0; i < 8; i++) {
      this.spawnChicken(i === 0);
    }
  }

  private spawnChicken(forceGolden = false): void {
    if (this.chickens.length >= 12) return;
    const golden = forceGolden || Math.random() < 0.2;
    const cx = 200 + Math.random() * (ARENA_WIDTH - 400);
    const cy = 120 + Math.random() * (ARENA_HEIGHT - 240);
    const angle = Math.random() * Math.PI * 2;
    this.chickens.push({
      id: `ayam-${this.chickenSeq++}`,
      x: cx,
      y: cy,
      vx: Math.cos(angle) * 75,
      vy: Math.sin(angle) * 75,
      golden,
      capturedBy: null,
      wanderTimer: 1 + Math.random() * 1.5,
    });
  }

  public spawnPlayers(participants: ParticipantProfile[]): void {
    const spawns: Record<PlayerSlot, [number, number]> = {
      1: [175, 130],
      2: [ARENA_WIDTH - 175, 130],
      3: [175, ARENA_HEIGHT - 130],
      4: [ARENA_WIDTH - 175, ARENA_HEIGHT - 130],
    };
    for (const p of participants) {
      const [sx, sy] = spawns[p.slot];
      this.actors.set(p.id, createBaseActor(p, sx, sy, 3));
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
      const ownPen = this.pens.find((p) => p.slot === actor.slot)!;

      if (actor.carryingChickenId) {
        const distPen = Math.hypot(ownPen.x - actor.x, ownPen.y - actor.y);
        const dropNow = distPen < 55;
        const useSprint = distPen > 120 && actor.sprintCooldown <= 0 && Math.random() < profile.reactionChance;
        actor.input = steerToward(actor.x, actor.y, ownPen.x, ownPen.y, profile, dropNow, useSprint, this.aiTick);
      } else {
        let best: ChickenEntity | null = null;
        let bestScore = Infinity;
        for (const ch of this.chickens) {
          if (ch.capturedBy) continue;
          const d = Math.hypot(ch.x - actor.x, ch.y - actor.y) * (ch.golden ? 0.65 : 1.0);
          if (d < bestScore) {
            bestScore = d;
            best = ch;
          }
        }
        if (best) {
          const d = Math.hypot(best.x - actor.x, best.y - actor.y);
          const catchNow = d < 42;
          const sprintNow = d > 95 && d < 220 && actor.sprintCooldown <= 0 && Math.random() < profile.reactionChance * 0.3;
          actor.input = steerToward(actor.x, actor.y, best.x, best.y, profile, catchNow, sprintNow, this.aiTick);
        } else {
          actor.input = { sequence: this.aiTick, x: 0, y: 0, actionA: false, actionB: false };
        }
      }
    }
  }

  public update(dt: number): void {
    this.elapsed += dt;
    this.timeRemaining = Math.max(0, this.timeRemaining - dt);
    this.pendingEvents = [];

    this.spawnTimer += dt;
    if (this.spawnTimer >= 5.5) {
      this.spawnTimer = 0;
      this.spawnChicken();
    }

    // Kemas kini semua pemain
    for (const actor of this.actors.values()) {
      actor.sprintCooldown = Math.max(0, actor.sprintCooldown - dt);
      actor.hitFlashTimer = Math.max(0, actor.hitFlashTimer - dt);

      const mag = Math.min(1, Math.hypot(actor.input.x, actor.input.y));
      const sprinting = actor.input.actionB && actor.sprintCooldown <= 0 && mag > 0.1;
      if (sprinting) {
        actor.sprintCooldown = 2.6;
        actor.stamina = 15;
      } else {
        actor.stamina = Math.min(100, actor.stamina + dt * 36);
      }

      const boostActive = actor.sprintCooldown > 1.85;
      const baseSpeed = actor.carryingChickenId ? 158 : 196;
      const speed = boostActive ? baseSpeed * 1.48 : baseSpeed;

      actor.vx = mag > 0.1 ? (actor.input.x / Math.max(1, mag)) * speed * mag : 0;
      actor.vy = mag > 0.1 ? (actor.input.y / Math.max(1, mag)) * speed * mag : 0;
      actor.x += actor.vx * dt;
      actor.y += actor.vy * dt;
      clampArena(actor, 30);

      // Pelanggaran halangan — melanggar lopak air / tong kayu ketika membawa ayam boleh membuatkan ayam terlepas!
      for (const obs of this.obstacles) {
        const hit = resolveCircleRectCollision(actor, 18, obs);
        if (hit && obs.kind === 'puddle' && actor.carryingChickenId && actor.hitFlashTimer <= 0) {
          const ch = this.chickens.find((c) => c.id === actor.carryingChickenId);
          if (ch) {
            ch.capturedBy = null;
            ch.vx = (Math.random() - 0.5) * 200;
            ch.vy = (Math.random() - 0.5) * 200;
          }
          actor.carryingChickenId = null;
          actor.hitFlashTimer = 0.8;
          this.pendingEvents.push({ type: 'chicken_escape', x: actor.x, y: actor.y, slot: actor.slot });
        }
      }

      actor.facing = facingFromVector(actor.vx, actor.vy, actor.facing);
      if (actor.hitFlashTimer > 0.3) actor.anim = 'hit';
      else if (boostActive) actor.anim = 'run';
      else if (mag > 0.12) actor.anim = 'walk';
      else actor.anim = 'idle';

      // Butang A: Tangkap ayam berdekatan ATAU lepaskan ke reban
      const justPressedA = actor.input.actionA && !actor.prevActionA;
      actor.prevActionA = actor.input.actionA;
      actor.prevActionB = actor.input.actionB;

      const ownPen = this.pens.find((p) => p.slot === actor.slot)!;
      const inOwnPen =
        Math.abs(actor.x - ownPen.x) <= ownPen.w / 2 + 12 &&
        Math.abs(actor.y - ownPen.y) <= ownPen.h / 2 + 12;

      if (actor.carryingChickenId) {
        const held = this.chickens.find((c) => c.id === actor.carryingChickenId);
        if (held) {
          held.x = actor.x;
          held.y = actor.y - 16;
          if (inOwnPen || justPressedA) {
            if (inOwnPen) {
              actor.score += held.golden ? 3 : 1;
              actor.anim = 'cheer';
              this.chickens = this.chickens.filter((c) => c.id !== held.id);
              actor.carryingChickenId = null;
              this.pendingEvents.push({ type: 'chicken_scored', x: ownPen.x, y: ownPen.y, slot: actor.slot });
              this.spawnChicken();
            } else {
              held.capturedBy = null;
              held.vx = Math.cos(actor.angle) * 120;
              held.vy = Math.sin(actor.angle) * 120;
              actor.carryingChickenId = null;
            }
          }
        }
      } else if (justPressedA) {
        let nearest: ChickenEntity | null = null;
        let minDist = 46;
        for (const ch of this.chickens) {
          if (ch.capturedBy) continue;
          const d = Math.hypot(ch.x - actor.x, ch.y - actor.y);
          if (d < minDist) {
            minDist = d;
            nearest = ch;
          }
        }
        if (nearest) {
          nearest.capturedBy = actor.id;
          actor.carryingChickenId = nearest.id;
          actor.anim = 'catch';
          this.pendingEvents.push({ type: 'chicken_caught', x: actor.x, y: actor.y, slot: actor.slot });
        }
      }
    }

    // AI Ayam berlari bebas & cuba mengelak pemain berhampiran
    for (const ch of this.chickens) {
      if (ch.capturedBy) continue;
      ch.wanderTimer -= dt;
      if (ch.wanderTimer <= 0) {
        ch.wanderTimer = 0.8 + Math.random() * 1.4;
        const a = Math.random() * Math.PI * 2;
        const spd = ch.golden ? 125 : 85;
        ch.vx = Math.cos(a) * spd;
        ch.vy = Math.sin(a) * spd;
      }

      // Mengelak pemain yang menghampiri
      for (const actor of this.actors.values()) {
        const dx = ch.x - actor.x;
        const dy = ch.y - actor.y;
        const d = Math.hypot(dx, dy);
        if (d < 115 && d > 1) {
          const fleeSpeed = ch.golden ? 155 : 112;
          ch.vx = (dx / d) * fleeSpeed;
          ch.vy = (dy / d) * fleeSpeed;
        }
      }

      ch.x += ch.vx * dt;
      ch.y += ch.vy * dt;
      if (ch.x < 145 || ch.x > ARENA_WIDTH - 145) ch.vx *= -1;
      if (ch.y < 105 || ch.y > ARENA_HEIGHT - 105) ch.vy *= -1;
      ch.x = Math.max(145, Math.min(ARENA_WIDTH - 145, ch.x));
      ch.y = Math.max(105, Math.min(ARENA_HEIGHT - 105, ch.y));
    }
  }

  public calculateScore(): ScoreResultEntry[] {
    const list = Array.from(this.actors.values()).sort((a, b) => b.score - a.score);
    return list.map((a, idx) => ({
      playerId: a.id,
      rawScore: a.score,
      metricLabel: `${a.score} mata ayam`,
      rank: idx + 1,
    }));
  }

  public checkWinner(): { finished: boolean; winnerId: string | null; reason: string } {
    if (this.timeRemaining <= 0) {
      const scores = this.calculateScore();
      return {
        finished: true,
        winnerId: scores[0]?.playerId ?? null,
        reason: 'Masa tamat!',
      };
    }
    return { finished: false, winnerId: null, reason: '' };
  }

  public serializeState(): MiniGameSnapshot {
    return {
      gameId: this.id,
      timeRemainingSec: Math.ceil(this.timeRemaining),
      elapsedSec: Math.round(this.elapsed * 10) / 10,
      actors: Array.from(this.actors.values()).map(toPublicActor),
      chickens: this.chickens.map((c) => ({
        id: c.id,
        x: Math.round(c.x),
        y: Math.round(c.y),
        golden: c.golden,
        capturedBy: c.capturedBy,
        vx: Math.round(c.vx),
        vy: Math.round(c.vy),
      })),
      pens: this.pens,
      blocks: this.obstacles.map((o) => ({ ...o, hp: 99 })),
      events: this.pendingEvents,
    };
  }

  public cleanup(): void {
    this.actors.clear();
    this.chickens = [];
  }
}
