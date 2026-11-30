import crypto from 'crypto';
import type { PlayerInputPayload } from '../../../../packages/shared/src/index';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export class SecurityManager {
  private rateBuckets = new Map<string, { count: number; windowStart: number }>();

  public generateRoomCode(existing: Set<string>): string {
    for (let attempt = 0; attempt < 50; attempt++) {
      let code = '';
      for (let i = 0; i < 6; i++) {
        code += CODE_CHARS[crypto.randomInt(0, CODE_CHARS.length)];
      }
      if (!existing.has(code)) return code;
    }
    return crypto.randomBytes(3).toString('hex').toUpperCase();
  }

  public generateSecretToken(): string {
    return crypto.randomBytes(18).toString('hex');
  }

  public generatePairingCode(): string {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += CODE_CHARS[crypto.randomInt(0, CODE_CHARS.length)];
    }
    return code;
  }

  public sanitizePlayerName(raw: string, fallback: string): string {
    const clean = String(raw || '')
      .replace(/[<>&"'`]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 16);
    return clean.length > 0 ? clean : fallback;
  }

  public validateInput(raw: unknown, lastSequence: number): PlayerInputPayload | null {
    if (!raw || typeof raw !== 'object') return null;
    const obj = raw as Record<string, unknown>;
    const sequence = Number(obj.sequence);
    if (!Number.isFinite(sequence) || sequence < 0) return null;
    // Abaikan paket lama (out-of-order) kecuali reset neutral sequence = 0
    if (sequence !== 0 && sequence < lastSequence) return null;

    const rawX = Number(obj.x);
    const rawY = Number(obj.y);
    const x = Number.isFinite(rawX) ? Math.max(-1, Math.min(1, rawX)) : 0;
    const y = Number.isFinite(rawY) ? Math.max(-1, Math.min(1, rawY)) : 0;

    return {
      sequence,
      x: Math.abs(x) < 0.08 ? 0 : x, // Dead zone pelayan
      y: Math.abs(y) < 0.08 ? 0 : y,
      actionA: Boolean(obj.actionA),
      actionB: Boolean(obj.actionB),
    };
  }

  public checkRateLimit(key: string, maxPerSecond: number): boolean {
    const now = Date.now();
    const bucket = this.rateBuckets.get(key);
    if (!bucket || now - bucket.windowStart >= 1000) {
      this.rateBuckets.set(key, { count: 1, windowStart: now });
      return true;
    }
    bucket.count++;
    return bucket.count <= maxPerSecond;
  }

  public clearSocketRate(socketId: string): void {
    for (const key of Array.from(this.rateBuckets.keys())) {
      if (key.startsWith(`${socketId}:`)) {
        this.rateBuckets.delete(key);
      }
    }
  }
}
