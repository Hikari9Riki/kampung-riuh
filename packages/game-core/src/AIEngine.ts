import type { AIDifficulty, PlayerInputPayload } from '../../shared/src/index';

export interface AIProfile {
  speedScale: number;
  errorJitter: number;
  reactionChance: number;
  aimAccuracy: number;
}

// 3 Tahap AI natural tanpa teleport atau kelebihan tidak adil (Seksyen 8)
export const AI_PROFILES: Record<AIDifficulty, AIProfile> = {
  mudah: {
    speedScale: 0.72,
    errorJitter: 0.34,
    reactionChance: 0.45,
    aimAccuracy: 0.6,
  },
  sederhana: {
    speedScale: 0.88,
    errorJitter: 0.16,
    reactionChance: 0.72,
    aimAccuracy: 0.82,
  },
  sukar: {
    speedScale: 0.98,
    errorJitter: 0.06,
    reactionChance: 0.93,
    aimAccuracy: 0.95,
  },
};

export function steerToward(
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  profile: AIProfile,
  actionA = false,
  actionB = false,
  seq = 0
): PlayerInputPayload {
  const dx = toX - fromX;
  const dy = toY - fromY;
  const dist = Math.hypot(dx, dy);
  if (dist < 4) {
    return { sequence: seq, x: 0, y: 0, actionA, actionB };
  }
  const jx = (Math.sin(seq * 0.37 + fromX * 0.05) * profile.errorJitter);
  const jy = (Math.cos(seq * 0.41 + fromY * 0.05) * profile.errorJitter);
  const nx = Math.max(-1, Math.min(1, (dx / dist) * profile.speedScale + jx));
  const ny = Math.max(-1, Math.min(1, (dy / dist) * profile.speedScale + jy));
  return { sequence: seq, x: nx, y: ny, actionA, actionB };
}

export function steerAwayFrom(
  fromX: number,
  fromY: number,
  threatX: number,
  threatY: number,
  profile: AIProfile,
  actionA = false,
  actionB = false,
  seq = 0
): PlayerInputPayload {
  return steerToward(threatX, threatY, fromX + (fromX - threatX), fromY + (fromY - threatY), profile, actionA, actionB, seq);
}
