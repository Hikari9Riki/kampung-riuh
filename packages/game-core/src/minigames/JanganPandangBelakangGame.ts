import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  type FacingDir,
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
  resolveCircleRectCollision,
  toPublicActor,
  type InternalActor,
  type MiniGame,
  type MiniGameConfig,
  type ScoreResultEntry,
} from '../MiniGameInterface';

interface GhostEntity {
  id: string;
  x: number;
  y: number;
  slowedTimer: number;
  facing: FacingDir;
}

export class JanganPandangBelakangGame implements MiniGame {
  public readonly id = 'jangan-pandang-belakang' as const;
  private config!: MiniGameConfig;
  private actors = new Map<string, InternalActor>();
  private ghosts: GhostEntity[] = [];
  private props: Array<{ id: string; x: number; y: number; w: number; h: number; kind: 'house' | 'banana' | 'pondok' | 'lamp' }> = [];
  private timeRemaining = 75;
  private elapsed = 0;
  private aiTick = 0;
  private pendingEvents: MiniGameSnapshot['events'] = [];

  public initialize(config: MiniGameConfig): void {
    this.config = config;
    this.timeRemaining = config.durationSec || 75;
    this.elapsed = 0;
    this.actors.clear();
    this.pendingEvents = [];

    // Kampung waktu malam: rumah kayu, pokok pisang, pondok lama, lampu jalan
    this.props = [
      { id: 'ng-house-1', x: 210, y: 155, w: 92, h: 66, kind: 'house' },
      { id: 'ng-house-2', x: 750, y: 155, w: 92, h: 66, kind: 'house' },
      { id: 'ng-pondok', x: 480, y: 270, w: 72, h: 56, kind: 'pondok' },
      { id: 'ng-banana-1', x: 240, y: 390, w: 54, h: 48, kind: 'banana' },
      { id: 'ng-banana-2', x: 720, y: 390, w: 54, h: 48, kind: 'banana' },
      { id: 'ng-lamp-1', x: 350, y: 250, w: 18, h: 18, kind: 'lamp' },
      { id: 'ng-lamp-2', x: 610, y: 290, w: 18, h: 18, kind: 'lamp' },
    ];

    this.ghosts = [
      { id: 'hantu-1', x: 480, y: 82, slowedTimer: 0, facing: 'down' },
    ];
  }

  public spawnPlayers(participants: ParticipantProfile[]): void {
    const spots: Record<PlayerSlot, [number, number]> = {
      1: [160, 290],
      2: [800, 290],
      3: [360, 445],
      4: [600, 445],
    };
    for (const p of participants) {
      const [sx, sy] = spots[p.slot];
      const actor = createBaseActor(p, sx, sy, 1);
      actor.stamina = 100;
      actor.battery = 100;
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
      let nearestGhost = this.ghosts[0];
      let minDist = Infinity;
      for (const g of this.ghosts) {
        const d = Math.hypot(g.x - actor.x, g.y - actor.y);
        if (d < minDist) {
          minDist = d;
          nearestGhost = g;
        }
      }
      if (!nearestGhost) continue;

      // Jika hantu terlalu dekat & bateri masih ada, suluh hantu sebentar; selain itu lari menjauh
      if (minDist < 120 && actor.battery > 20 && Math.random() < profile.reactionChance * 0.5) {
        actor.input = steerToward(actor.x, actor.y, nearestGhost.x, nearestGhost.y, profile, false, true, this.aiTick);
      } else {
        const sprint = minDist < 180 && actor.stamina > 20;
        actor.input = steerAwayFrom(actor.x, actor.y, nearestGhost.x, nearestGhost.y, profile, sprint, false, this.aiTick);
      }
    }
  }

  public update(dt: number): void {
    this.elapsed += dt;
    this.timeRemaining = Math.max(0, this.timeRemaining - dt);
    this.pendingEvents = [];

    // Hantu kedua muncul selepas 32 saat untuk cabaran tambahan
    if (this.elapsed > 32 && this.ghosts.length < 2) {
      this.ghosts.push({ id: 'hantu-2', x: 480, y: ARENA_HEIGHT - 60, slowedTimer: 0, facing: 'up' });
    }

    for (const actor of this.actors.values()) {
      if (actor.eliminated) continue;
      actor.survivalTime += dt;
      actor.score = Math.round(actor.survivalTime * 10);

      const mag = Math.min(1, Math.hypot(actor.input.x, actor.input.y));
      // Butang A: Pecut (guna stamina terhad)
      const sprinting = actor.input.actionA && actor.stamina > 5 && mag > 0.1;
      if (sprinting) actor.stamina = Math.max(0, actor.stamina - dt * 36);
      else actor.stamina = Math.min(100, actor.stamina + dt * 18);

      // Butang B: Lampu Suluh (guna bateri terhad, memperlahankan hantu di hadapan!)
      actor.flashlightOn = actor.input.actionB && actor.battery > 2;
      if (actor.flashlightOn) actor.battery = Math.max(0, actor.battery - dt * 22);
      else actor.battery = Math.min(100, actor.battery + dt * 5);

      const speed = sprinting ? 228 : 162;
      if (mag > 0.1) {
        actor.angle = Math.atan2(actor.input.y, actor.input.x);
        actor.vx = (actor.input.x / Math.max(1, mag)) * speed * mag;
        actor.vy = (actor.input.y / Math.max(1, mag)) * speed * mag;
        actor.facing = facingFromVector(actor.vx, actor.vy, actor.facing);
        actor.anim = sprinting ? 'run' : 'walk';
      } else {
        actor.vx = 0;
        actor.vy = 0;
        actor.anim = 'idle';
      }

      actor.x += actor.vx * dt;
      actor.y += actor.vy * dt;
      clampArena(actor, 30);

      for (const prop of this.props) {
        if (prop.kind === 'lamp') continue;
        resolveCircleRectCollision(actor, 16, prop);
      }

      // Periksa pancaran kon lampu suluh terhadap hantu
      if (actor.flashlightOn) {
        for (const g of this.ghosts) {
          const dx = g.x - actor.x;
          const dy = g.y - actor.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 210 && dist > 1) {
            const angleToGhost = Math.atan2(dy, dx);
            let diff = angleToGhost - actor.angle;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            if (Math.abs(diff) < 0.58) {
              g.slowedTimer = 0.6;
            }
          }
        }
      }
    }

    // AI Hantu mengejar pemain hidup terdekat & semakin pantas mengikut masa
    const alivePlayers = Array.from(this.actors.values()).filter((a) => !a.eliminated);
    for (const g of this.ghosts) {
      g.slowedTimer = Math.max(0, g.slowedTimer - dt);
      let target: InternalActor | null = null;
      let minDist = Infinity;
      for (const p of alivePlayers) {
        const d = Math.hypot(p.x - g.x, p.y - g.y);
        if (d < minDist) {
          minDist = d;
          target = p;
        }
      }
      if (!target) continue;

      const baseGhostSpeed = Math.min(182, 108 + this.elapsed * 1.15);
      const ghostSpeed = g.slowedTimer > 0 ? baseGhostSpeed * 0.35 : baseGhostSpeed;
      const dx = target.x - g.x;
      const dy = target.y - g.y;
      const dist = Math.hypot(dx, dy) || 1;
      g.x += (dx / dist) * ghostSpeed * dt;
      g.y += (dy / dist) * ghostSpeed * dt;
      g.facing = facingFromVector(dx, dy, g.facing);

      // Tangkap pemain jika bersentuhan
      if (dist < 26) {
        target.eliminated = true;
        target.lives = 0;
        target.anim = 'fall';
        this.pendingEvents.push({ type: 'player_eliminated', x: target.x, y: target.y, slot: target.slot });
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
      metricLabel: `${a.survivalTime.toFixed(1)}s selamat`,
      rank: idx + 1,
    }));
  }

  public checkWinner(): { finished: boolean; winnerId: string | null; reason: string } {
    const alive = Array.from(this.actors.values()).filter((a) => !a.eliminated);
    if (this.config.soloPractice) {
      if (alive.length === 0 || this.timeRemaining <= 0) {
        return { finished: true, winnerId: alive[0]?.id ?? null, reason: alive.length === 0 ? 'Ditangkap hantu!' : 'Berjaya selamat hingga fajar!' };
      }
      return { finished: false, winnerId: null, reason: '' };
    }
    if (alive.length <= 1 || this.timeRemaining <= 0) {
      const scores = this.calculateScore();
      return { finished: true, winnerId: scores[0]?.playerId ?? null, reason: alive.length <= 1 ? 'Penyelamat terakhir!' : 'Fajar menjelma!' };
    }
    return { finished: false, winnerId: null, reason: '' };
  }

  public serializeState(): MiniGameSnapshot {
    return {
      gameId: this.id,
      timeRemainingSec: Math.ceil(this.timeRemaining),
      elapsedSec: Math.round(this.elapsed * 10) / 10,
      actors: Array.from(this.actors.values()).map(toPublicActor),
      blocks: this.props.map((p) => ({ ...p, hp: 99 })),
      ghosts: this.ghosts.map((g) => ({
        id: g.id,
        x: Math.round(g.x),
        y: Math.round(g.y),
        slowed: g.slowedTimer > 0,
        facing: g.facing,
      })),
      events: this.pendingEvents,
    };
  }

  public cleanup(): void {
    this.actors.clear();
    this.ghosts = [];
  }
}
