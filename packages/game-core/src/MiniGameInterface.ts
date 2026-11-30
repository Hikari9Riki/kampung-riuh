import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  type AIDifficulty,
  type EntityActorSnapshot,
  type FacingDir,
  type MiniGameSnapshot,
  type ParticipantProfile,
  type PlayableMiniGameId,
  type PlayerInputPayload,
} from '../../shared/src/index';

export interface MiniGameConfig {
  durationSec: number;
  aiDifficulty: AIDifficulty;
  mapName: string;
  soloPractice: boolean;
}

export interface ScoreResultEntry {
  playerId: string;
  rawScore: number;
  metricLabel: string;
  rank: number;
}

// Antara muka piawai mini-game (Seksyen 30)
export interface MiniGame {
  readonly id: PlayableMiniGameId;
  initialize(config: MiniGameConfig): void;
  spawnPlayers(participants: ParticipantProfile[]): void;
  handleInput(playerId: string, input: PlayerInputPayload): void;
  update(dt: number): void;
  updateAI(dt: number): void;
  calculateScore(): ScoreResultEntry[];
  checkWinner(): { finished: boolean; winnerId: string | null; reason: string };
  serializeState(): MiniGameSnapshot;
  cleanup(): void;
}

export interface InternalActor extends EntityActorSnapshot {
  vx: number;
  vy: number;
  vz: number;
  survivalTime: number;
  actionCooldown: number;
  invulnerableTimer: number;
  shieldTimer: number;
  shieldCooldown: number;
  prevActionA: boolean;
  prevActionB: boolean;
  input: PlayerInputPayload;
  checkpointIndex: number;
  hitFlashTimer: number;
  carryingChickenId: string | null;
}

export function createBaseActor(p: ParticipantProfile, x: number, y: number, lives = 3): InternalActor {
  return {
    id: p.id,
    slot: p.slot,
    name: p.name,
    isAI: p.isAI,
    characterId: p.characterId,
    outfitId: p.outfitId,
    x,
    y,
    zHeight: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    angle: 0,
    facing: 'down',
    anim: 'idle',
    score: 0,
    lives,
    eliminated: false,
    invulnerable: false,
    shieldActive: false,
    carryingItem: false,
    stamina: 100,
    battery: 100,
    flashlightOn: false,
    lap: 1,
    raceRank: p.slot,
    sprintCooldown: 0,
    survivalTime: 0,
    actionCooldown: 0,
    invulnerableTimer: 0,
    shieldTimer: 0,
    shieldCooldown: 0,
    prevActionA: false,
    prevActionB: false,
    input: { sequence: 0, x: 0, y: 0, actionA: false, actionB: false },
    checkpointIndex: 0,
    hitFlashTimer: 0,
    carryingChickenId: null,
  };
}

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function clampArena(actor: InternalActor, margin = 28): void {
  actor.x = clamp(actor.x, margin, ARENA_WIDTH - margin);
  actor.y = clamp(actor.y, margin, ARENA_HEIGHT - margin);
}

export function facingFromVector(dx: number, dy: number, fallback: FacingDir): FacingDir {
  if (Math.hypot(dx, dy) < 0.08) return fallback;
  if (Math.abs(dx) > Math.abs(dy)) return dx >= 0 ? 'right' : 'left';
  return dy >= 0 ? 'down' : 'up';
}

export function toPublicActor(a: InternalActor): EntityActorSnapshot {
  return {
    id: a.id,
    slot: a.slot,
    name: a.name,
    isAI: a.isAI,
    characterId: a.characterId,
    outfitId: a.outfitId,
    x: Math.round(a.x * 10) / 10,
    y: Math.round(a.y * 10) / 10,
    zHeight: Math.round(a.zHeight * 10) / 10,
    angle: Math.round(a.angle * 100) / 100,
    facing: a.facing,
    anim: a.anim,
    score: a.score,
    lives: a.lives,
    eliminated: a.eliminated,
    invulnerable: a.invulnerableTimer > 0,
    shieldActive: a.shieldTimer > 0,
    carryingItem: a.carryingChickenId !== null,
    stamina: Math.round(a.stamina),
    battery: Math.round(a.battery),
    flashlightOn: a.flashlightOn,
    lap: a.lap,
    raceRank: a.raceRank,
    sprintCooldown: Math.round(a.sprintCooldown * 10) / 10,
  };
}

export function resolveCircleRectCollision(
  actor: { x: number; y: number },
  radius: number,
  rect: { x: number; y: number; w: number; h: number }
): boolean {
  const halfW = rect.w / 2;
  const halfH = rect.h / 2;
  const closestX = clamp(actor.x, rect.x - halfW, rect.x + halfW);
  const closestY = clamp(actor.y, rect.y - halfH, rect.y + halfH);
  const dx = actor.x - closestX;
  const dy = actor.y - closestY;
  const distSq = dx * dx + dy * dy;
  if (distSq < radius * radius) {
    const dist = Math.sqrt(distSq);
    if (dist > 0.001) {
      const push = radius - dist;
      actor.x += (dx / dist) * push;
      actor.y += (dy / dist) * push;
    } else {
      actor.y -= radius;
    }
    return true;
  }
  return false;
}
