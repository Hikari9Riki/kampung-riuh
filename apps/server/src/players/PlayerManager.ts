import {
  CHARACTERS,
  type CharacterId,
  type OutfitId,
  type ParticipantProfile,
  type PlayerSlot,
} from '../../../../packages/shared/src/index';

export interface HumanPlayerRecord extends ParticipantProfile {
  socketId: string | null;
  reconnectToken: string;
  gmToken: string | null;
  lastSequence: number;
  disconnectedAt: number | null;
  replacedByAI: boolean;
}

const AI_NAMES = ['Bot Pak Din', 'Bot Kak Timah', 'Bot Along', 'Bot Adik'];

export class PlayerManager {
  public humans: HumanPlayerRecord[] = [];
  public aiParticipants: ParticipantProfile[] = [];

  public getNextAvailableSlot(): PlayerSlot | null {
    const used = new Set(this.humans.map((h) => h.slot));
    for (const slot of [1, 2, 3, 4] as PlayerSlot[]) {
      if (!used.has(slot)) return slot;
    }
    return null;
  }

  public addHuman(params: {
    id: string;
    socketId: string;
    name: string;
    reconnectToken: string;
    gmToken: string | null;
    isGameMaster: boolean;
  }): HumanPlayerRecord | null {
    const slot = this.getNextAvailableSlot();
    if (!slot) return null;
    const defaultChar = CHARACTERS[(slot - 1) % CHARACTERS.length];
    const rec: HumanPlayerRecord = {
      id: params.id,
      socketId: params.socketId,
      slot,
      name: params.name,
      isAI: false,
      isGameMaster: params.isGameMaster,
      characterId: defaultChar.id,
      outfitId: defaultChar.defaultOutfit,
      ready: false,
      connected: true,
      pingMs: 0,
      tournamentPoints: 0,
      roundWins: 0,
      reconnectToken: params.reconnectToken,
      gmToken: params.gmToken,
      lastSequence: 0,
      disconnectedAt: null,
      replacedByAI: false,
    };
    this.humans.push(rec);
    this.humans.sort((a, b) => a.slot - b.slot);
    return rec;
  }

  public findBySocket(socketId: string): HumanPlayerRecord | undefined {
    return this.humans.find((h) => h.socketId === socketId);
  }

  public findById(playerId: string): HumanPlayerRecord | undefined {
    return this.humans.find((h) => h.id === playerId);
  }

  public findByReconnectToken(token: string): HumanPlayerRecord | undefined {
    return this.humans.find((h) => h.reconnectToken === token);
  }

  public updateCustomize(playerId: string, characterId: CharacterId, outfitId: OutfitId, name?: string): boolean {
    const p = this.findById(playerId);
    if (!p) return false;
    p.characterId = characterId;
    p.outfitId = outfitId;
    if (name) p.name = name;
    return true;
  }

  public removeHuman(playerId: string): boolean {
    const idx = this.humans.findIndex((h) => h.id === playerId);
    if (idx === -1) return false;
    const removed = this.humans.splice(idx, 1)[0];
    // Jika GM keluar, pindahkan kuasa GM kepada pemain manusia seterusnya yang masih aktif
    if (removed.isGameMaster && this.humans.length > 0) {
      this.humans[0].isGameMaster = true;
      this.humans[0].gmToken = removed.gmToken;
    }
    return true;
  }

  // Segerakkan peserta AI supaya jumlah keseluruhan peserta aktif tidak melebihi 4 (Seksyen 8)
  public rebuildAIFill(requestedAiCount: number, gmOperatorOnly: boolean): void {
    const activeHumans = this.humans.filter((h) => !(gmOperatorOnly && h.isGameMaster));
    const maxAi = Math.max(0, 4 - activeHumans.length);
    const desired = Math.max(0, Math.min(requestedAiCount, maxAi));

    const usedSlots = new Set<PlayerSlot>(activeHumans.map((h) => h.slot));
    const nextAi: ParticipantProfile[] = [];
    const existingById = new Map(this.aiParticipants.map((a) => [a.id, a]));

    for (const slot of [1, 2, 3, 4] as PlayerSlot[]) {
      if (nextAi.length >= desired) break;
      if (usedSlots.has(slot)) continue;
      const aiId = `ai-slot-${slot}`;
      const prev = existingById.get(aiId);
      const char = CHARACTERS[(slot - 1) % CHARACTERS.length];
      nextAi.push(
        prev ?? {
          id: aiId,
          slot,
          name: AI_NAMES[(slot - 1) % AI_NAMES.length],
          isAI: true,
          isGameMaster: false,
          characterId: char.id,
          outfitId: char.defaultOutfit,
          ready: true,
          connected: true,
          pingMs: 0,
          tournamentPoints: 0,
          roundWins: 0,
        }
      );
      usedSlots.add(slot);
    }
    this.aiParticipants = nextAi;
  }

  public getAllPublicParticipants(gmOperatorOnly: boolean): ParticipantProfile[] {
    const list: ParticipantProfile[] = [
      ...this.humans.map((h) => ({
        id: h.id,
        slot: h.slot,
        name: h.name,
        isAI: h.replacedByAI,
        isGameMaster: h.isGameMaster,
        characterId: h.characterId,
        outfitId: h.outfitId,
        ready: h.ready || h.replacedByAI,
        connected: h.connected,
        pingMs: h.pingMs,
        tournamentPoints: h.tournamentPoints,
        roundWins: h.roundWins,
      })),
      ...this.aiParticipants,
    ];
    return list
      .filter((p) => !(gmOperatorOnly && p.isGameMaster && this.humans.length > 1))
      .sort((a, b) => a.slot - b.slot);
  }

  public areAllHumansReady(): boolean {
    if (this.humans.length === 0) return false;
    return this.humans.every((h) => h.ready || h.replacedByAI);
  }
}
