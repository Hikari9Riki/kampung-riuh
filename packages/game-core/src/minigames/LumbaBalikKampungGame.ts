import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  type MiniGameSnapshot,
  type ParticipantProfile,
  type PlayerInputPayload,
  type PlayerSlot,
} from '../../../shared/src/index';
import { AI_PROFILES } from '../AIEngine';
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

interface CarExtra {
  speed: number;
  finishedAt: number | null;
}

export class LumbaBalikKampungGame implements MiniGame {
  public readonly id = 'lumba-balik-kampung' as const;
  private config!: MiniGameConfig;
  private actors = new Map<string, InternalActor>();
  private cars = new Map<string, CarExtra>();
  private checkpoints: Array<{ index: number; x: number; y: number; r: number }> = [];
  private obstacles: Array<{ id: string; x: number; y: number; w: number; h: number; kind: 'cone' | 'puddle' | 'wood' }> = [];
  private readonly totalLaps = 3;
  private timeRemaining = 120;
  private elapsed = 0;
  private aiTick = 0;
  private pendingEvents: MiniGameSnapshot['events'] = [];

  public initialize(config: MiniGameConfig): void {
    this.config = config;
    this.timeRemaining = config.durationSec || 120;
    this.elapsed = 0;
    this.actors.clear();
    this.cars.clear();
    this.pendingEvents = [];

    // 6 Checkpoint mengelilingi litar kampung (Jalan tar, selekoh, jambatan kecil, sawah, jalan tanah, warung)
    this.checkpoints = [
      { index: 0, x: 480, y: 112, r: 62 }, // Jalan Tar Utara + Warung
      { index: 1, x: 810, y: 165, r: 64 }, // Selekoh Sawah Padi
      { index: 2, x: 810, y: 390, r: 64 }, // Jambatan Kecil Timur
      { index: 3, x: 480, y: 440, r: 64 }, // Jalan Tanah Selatan
      { index: 4, x: 150, y: 390, r: 64 }, // Selekoh Kebun
      { index: 5, x: 150, y: 165, r: 64 }, // Garisan Mula / Tamat
    ];

    this.obstacles = [
      { id: 'race-cone-1', x: 650, y: 112, w: 26, h: 26, kind: 'cone' },
      { id: 'race-puddle-1', x: 785, y: 275, w: 68, h: 50, kind: 'puddle' },
      { id: 'race-log-1', x: 350, y: 445, w: 46, h: 24, kind: 'wood' },
      { id: 'race-puddle-2', x: 185, y: 275, w: 62, h: 48, kind: 'puddle' },
      // Pulau tengah litar (kawasan sawah padi & pondok)
      { id: 'infield', x: 480, y: 275, w: 410, h: 175, kind: 'wood' },
    ];
  }

  public spawnPlayers(participants: ParticipantProfile[]): void {
    const startPositions: Record<PlayerSlot, [number, number]> = {
      1: [255, 100],
      2: [255, 132],
      3: [210, 100],
      4: [210, 132],
    };
    for (const p of participants) {
      const [sx, sy] = startPositions[p.slot];
      const actor = createBaseActor(p, sx, sy, 3);
      actor.angle = 0; // Menghadap kanan (timur)
      actor.lap = 1;
      actor.checkpointIndex = 0;
      this.actors.set(p.id, actor);
      this.cars.set(p.id, { speed: 0, finishedAt: null });
    }
  }

  public handleInput(playerId: string, input: PlayerInputPayload): void {
    const actor = this.actors.get(playerId);
    if (!actor) return;
    actor.input = input;
  }

  public updateAI(): void {
    this.aiTick++;
    const profile = AI_PROFILES[this.config.aiDifficulty];

    for (const actor of this.actors.values()) {
      if (!actor.isAI) continue;
      const car = this.cars.get(actor.id)!;
      if (car.finishedAt !== null) {
        actor.input = { sequence: this.aiTick, x: 0, y: 0, actionA: false, actionB: true };
        continue;
      }
      const nextCp = this.checkpoints[actor.checkpointIndex % this.checkpoints.length];
      const dx = nextCp.x - actor.x;
      const dy = nextCp.y - actor.y;
      const d = Math.hypot(dx, dy) || 1;
      const jitter = Math.sin(this.aiTick * 0.2 + actor.slot) * profile.errorJitter * 0.6;
      const nx = Math.max(-1, Math.min(1, (dx / d) + jitter));
      const ny = Math.max(-1, Math.min(1, (dy / d) + jitter));
      actor.input = {
        sequence: this.aiTick,
        x: nx,
        y: ny,
        actionA: Math.random() < profile.speedScale + 0.15,
        actionB: false,
      };
    }
  }

  private getSurfaceMultiplier(x: number, y: number): number {
    // Lopak air memperlahankan kereta & memberi kesan licin
    for (const obs of this.obstacles) {
      if (obs.kind === 'puddle' && Math.abs(x - obs.x) < obs.w / 2 && Math.abs(y - obs.y) < obs.h / 2) {
        return 0.62;
      }
    }
    // Jalan tanah selatan sedikit lebih perlahan daripada jalan tar utara
    if (y > 395) return 0.86;
    // Luar laluan rumput
    if (x < 68 || x > ARENA_WIDTH - 68 || y < 56 || y > ARENA_HEIGHT - 56) return 0.7;
    return 1.0;
  }

  public update(dt: number): void {
    this.elapsed += dt;
    this.timeRemaining = Math.max(0, this.timeRemaining - dt);
    this.pendingEvents = [];

    const allActors = Array.from(this.actors.values());

    for (const actor of allActors) {
      const car = this.cars.get(actor.id)!;
      if (car.finishedAt !== null) {
        car.speed *= 0.92;
        actor.anim = 'win';
        continue;
      }

      const joyMag = Math.hypot(actor.input.x, actor.input.y);
      const accel = actor.input.actionA || joyMag > 0.45;
      const brake = actor.input.actionB;

      // Stereng lancar ke arah joystick dengan kesan drift ringan
      if (joyMag > 0.15) {
        const targetAngle = Math.atan2(actor.input.y, actor.input.x);
        let diff = targetAngle - actor.angle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const turnRate = 4.2 + (Math.abs(car.speed) > 150 ? 0.9 : 0);
        actor.angle += Math.max(-turnRate * dt, Math.min(turnRate * dt, diff));
      }

      const surfaceMult = this.getSurfaceMultiplier(actor.x, actor.y);
      const maxSpeed = 248 * surfaceMult;

      if (accel && !brake) {
        car.speed = Math.min(maxSpeed, car.speed + 230 * dt);
      } else if (brake) {
        if (car.speed > 12) car.speed = Math.max(0, car.speed - 320 * dt);
        else car.speed = Math.max(-95, car.speed - 160 * dt);
      } else {
        car.speed *= Math.pow(0.25, dt);
        if (Math.abs(car.speed) < 3) car.speed = 0;
      }

      // Drift ringan: gabungkan sedikit halaju lama dengan arah baharu
      const targetVx = Math.cos(actor.angle) * car.speed;
      const targetVy = Math.sin(actor.angle) * car.speed;
      actor.vx = actor.vx * 0.22 + targetVx * 0.78;
      actor.vy = actor.vy * 0.22 + targetVy * 0.78;

      actor.x += actor.vx * dt;
      actor.y += actor.vy * dt;
      clampArena(actor, 34);

      // Pelanggaran kon, kayu & pulau tengah
      for (const obs of this.obstacles) {
        if (obs.kind === 'puddle') continue;
        if (resolveCircleRectCollision(actor, 18, obs)) {
          car.speed *= 0.55;
          this.pendingEvents.push({ type: 'car_bump', x: actor.x, y: actor.y, slot: actor.slot });
        }
      }

      // Semakan checkpoint berturutan & kiraan lap (3 lap sah)
      const cp = this.checkpoints[actor.checkpointIndex % this.checkpoints.length];
      if (Math.hypot(actor.x - cp.x, actor.y - cp.y) <= cp.r) {
        actor.checkpointIndex++;
        actor.score = actor.checkpointIndex;
        const completedLaps = Math.floor(actor.checkpointIndex / this.checkpoints.length);
        actor.lap = Math.min(this.totalLaps, completedLaps + 1);
        if (completedLaps >= this.totalLaps) {
          car.finishedAt = this.elapsed;
          actor.anim = 'win';
          this.pendingEvents.push({ type: 'race_finish', x: actor.x, y: actor.y, slot: actor.slot });
        }
      }

      actor.anim = Math.abs(car.speed) > 15 ? 'run' : 'idle';
    }

    // Pelanggaran kereta dengan kereta
    for (let i = 0; i < allActors.length; i++) {
      for (let j = i + 1; j < allActors.length; j++) {
        const a = allActors[i];
        const b = allActors[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 32 && dist > 0.1) {
          const push = (32 - dist) / 2;
          a.x -= (dx / dist) * push;
          a.y -= (dy / dist) * push;
          b.x += (dx / dist) * push;
          b.y += (dy / dist) * push;
        }
      }
    }

    // Kemas kini kedudukan perlumbaan (1st - 4th)
    const ranked = this.getOrderedRacers();
    ranked.forEach((r, idx) => {
      r.raceRank = idx + 1;
    });
  }

  private getOrderedRacers(): InternalActor[] {
    return Array.from(this.actors.values()).sort((a, b) => {
      const ca = this.cars.get(a.id)!;
      const cb = this.cars.get(b.id)!;
      if (ca.finishedAt !== null && cb.finishedAt !== null) return ca.finishedAt - cb.finishedAt;
      if (ca.finishedAt !== null) return -1;
      if (cb.finishedAt !== null) return 1;
      if (b.checkpointIndex !== a.checkpointIndex) return b.checkpointIndex - a.checkpointIndex;
      const cpA = this.checkpoints[a.checkpointIndex % this.checkpoints.length];
      const cpB = this.checkpoints[b.checkpointIndex % this.checkpoints.length];
      return Math.hypot(a.x - cpA.x, a.y - cpA.y) - Math.hypot(b.x - cpB.x, b.y - cpB.y);
    });
  }

  public calculateScore(): ScoreResultEntry[] {
    const ordered = this.getOrderedRacers();
    return ordered.map((a, idx) => {
      const car = this.cars.get(a.id)!;
      const label =
        car.finishedAt !== null
          ? `Tamat ${car.finishedAt.toFixed(1)}s`
          : `Lap ${a.lap}/${this.totalLaps} (${a.checkpointIndex} CP)`;
      return {
        playerId: a.id,
        rawScore: car.finishedAt !== null ? 10000 - Math.round(car.finishedAt * 10) : a.checkpointIndex * 10,
        metricLabel: label,
        rank: idx + 1,
      };
    });
  }

  public checkWinner(): { finished: boolean; winnerId: string | null; reason: string } {
    for (const [id, car] of this.cars.entries()) {
      if (car.finishedAt !== null) {
        return { finished: true, winnerId: id, reason: 'Melengkapkan 3 lap dahulu!' };
      }
    }
    if (this.timeRemaining <= 0) {
      const scores = this.calculateScore();
      return { finished: true, winnerId: scores[0]?.playerId ?? null, reason: 'Masa tamat!' };
    }
    return { finished: false, winnerId: null, reason: '' };
  }

  public serializeState(): MiniGameSnapshot {
    return {
      gameId: this.id,
      timeRemainingSec: Math.ceil(this.timeRemaining),
      elapsedSec: Math.round(this.elapsed * 10) / 10,
      actors: Array.from(this.actors.values()).map(toPublicActor),
      checkpoints: this.checkpoints,
      blocks: this.obstacles.map((o) => ({ ...o, hp: 99 })),
      events: this.pendingEvents,
    };
  }

  public cleanup(): void {
    this.actors.clear();
    this.cars.clear();
  }
}
