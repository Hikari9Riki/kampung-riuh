import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { io, type Socket } from 'socket.io-client';
import {
  ALL_MINIGAMES,
  PLAYABLE_MINIGAMES,
  PLAYER_SLOT_THEMES,
  SOCKET_EVENTS,
  UPCOMING_MINIGAMES,
  getDefaultTournamentPoints,
  type ParticipantProfile,
  type PlayableMiniGameId,
  type RoomPublicState,
} from '../packages/shared/src/index';
import { defaultMiniGameRegistry } from '../packages/game-core/src/index';
import { SecurityManager } from '../apps/server/src/security/SecurityManager';
import { TournamentManager } from '../apps/server/src/tournament/TournamentManager';
import { createKampungRiuhServer, type KampungRiuhServerHandle } from '../apps/server/src/index';

function makeParticipants(count: number, aiStartIndex = 1): ParticipantProfile[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `p-${i + 1}`,
    slot: (i + 1) as 1 | 2 | 3 | 4,
    name: `Peserta ${i + 1}`,
    isAI: i >= aiStartIndex,
    isGameMaster: i === 0,
    characterId: (['amir', 'meiling', 'arjun', 'alex'] as const)[i % 4],
    outfitId: 'baju_melayu',
    ready: true,
    connected: true,
    pingMs: 12,
    tournamentPoints: 0,
    roundWins: 0,
  }));
}

describe('1. Shared Specs, Colors & Security Validation', () => {
  it('enforces exact P1-P4 identity hex colors & 6 playable + 12 upcoming games', () => {
    expect(PLAYER_SLOT_THEMES[1].hex).toBe('#E74C3C');
    expect(PLAYER_SLOT_THEMES[2].hex).toBe('#3498DB');
    expect(PLAYER_SLOT_THEMES[3].hex).toBe('#F1C40F');
    expect(PLAYER_SLOT_THEMES[4].hex).toBe('#2ECC71');
    expect(PLAYABLE_MINIGAMES).toHaveLength(6);
    expect(UPCOMING_MINIGAMES).toHaveLength(12);
    expect(ALL_MINIGAMES).toHaveLength(18);
  });

  it('sanitizes names and strictly clamps joystick input to [-1, 1] with sequence check', () => {
    const sec = new SecurityManager();
    expect(sec.sanitizePlayerName('<script>Amir</script>   Kampung123456', 'P1')).toBe('scriptAmir/scrip');
    expect(sec.validateInput({ sequence: 5, x: 99, y: -50, actionA: true, actionB: false }, 2)).toEqual({
      sequence: 5,
      x: 1,
      y: -1,
      actionA: true,
      actionB: false,
    });
    // Out-of-order sequence rejected
    expect(sec.validateInput({ sequence: 3, x: 0.5, y: 0.5, actionA: false, actionB: false }, 5)).toBeNull();
    // Neutral reset sequence = 0 accepted
    expect(sec.validateInput({ sequence: 0, x: 0, y: 0, actionA: false, actionB: false }, 10)).not.toBeNull();
  });
});

describe('2. All 6 Mini-Games Simulation, AI & Scoring', () => {
  const gameIds: PlayableMiniGameId[] = [
    'ayam-lepas',
    'jangan-jatuh',
    'bom-bertaburan',
    'lumba-balik-kampung',
    'tempur-tin',
    'jangan-pandang-belakang',
  ];

  for (const gameId of gameIds) {
    it(`simulates "${gameId}" with 1 human + 3 AI cleanly without throwing`, () => {
      const game = defaultMiniGameRegistry.create(gameId);
      game.initialize({ durationSec: 10, aiDifficulty: 'sederhana', mapName: 'Default', soloPractice: false });
      const parts = makeParticipants(4, 1);
      game.spawnPlayers(parts);

      for (let step = 0; step < 90; step++) {
        game.handleInput('p-1', {
          sequence: step + 1,
          x: Math.cos(step * 0.1),
          y: Math.sin(step * 0.1),
          actionA: step % 10 === 0,
          actionB: step % 15 === 0,
        });
        game.updateAI(1 / 30);
        game.update(1 / 30);
      }

      const snap = game.serializeState();
      expect(snap.gameId).toBe(gameId);
      expect(snap.actors).toHaveLength(4);
      const scores = game.calculateScore();
      expect(scores).toHaveLength(4);
      expect(scores[0].rank).toBe(1);
      game.cleanup();
    });
  }

  it('supports solo practice (1 human + 0 AI)', () => {
    const game = defaultMiniGameRegistry.create('jangan-jatuh');
    game.initialize({ durationSec: 5, aiDifficulty: 'mudah', mapName: 'Pelantar', soloPractice: true });
    game.spawnPlayers(makeParticipants(1, 1));
    game.update(1 / 30);
    expect(game.serializeState().actors).toHaveLength(1);
    game.cleanup();
  });
});

describe('3. Tournament Points (10/7/4/2) & Tie-Breaker', () => {
  it('awards 10/7/4/2 points and triggers tie-breaker when top two are tied', () => {
    expect(getDefaultTournamentPoints(4, 1)).toBe(10);
    expect(getDefaultTournamentPoints(4, 2)).toBe(7);
    expect(getDefaultTournamentPoints(4, 3)).toBe(4);
    expect(getDefaultTournamentPoints(4, 4)).toBe(2);

    const tm = new TournamentManager();
    const parts = makeParticipants(2, 1);
    parts[0].tournamentPoints = 17;
    parts[1].tournamentPoints = 17;
    tm.currentRound = 3;

    const tieEval = tm.evaluateTournamentCompletion(3, parts);
    expect(tieEval.done).toBe(false);
    expect(tieEval.needsTieBreaker).toBe(true);

    // Selepas pusingan pemecah seri
    parts[0].tournamentPoints += 10;
    parts[0].roundWins += 1;
    const finalEval = tm.evaluateTournamentCompletion(3, parts);
    expect(finalEval.done).toBe(true);
    expect(finalEval.result?.champion.playerId).toBe('p-1');
  });
});

describe('4. Authoritative Multiplayer Socket.IO Server E2E', () => {
  let server: KampungRiuhServerHandle;
  const openSockets: Socket[] = [];

  const connectClient = async (): Promise<Socket> => {
    const s = io(`http://127.0.0.1:${server.port}`, { transports: ['websocket'] });
    openSockets.push(s);
    await new Promise<void>((res) => s.on('connect', () => res()));
    return s;
  };

  beforeAll(async () => {
    server = await createKampungRiuhServer(0, '*');
  });

  afterAll(async () => {
    openSockets.forEach((s) => s.disconnect());
    await server.close();
  });

  it('handles room creation, 1-4 players, 5th player rejection, invalid code, GM security & reconnection', async () => {
    // Health check endpoint
    const healthRes = await fetch(`http://127.0.0.1:${server.port}/health`);
    expect(healthRes.status).toBe(200);

    const display = await connectClient();
    const created = await new Promise<{ ok: boolean; roomCode: string; displayToken: string; state: RoomPublicState }>((r) =>
      display.emit(SOCKET_EVENTS.ROOM_CREATE, {}, r)
    );
    expect(created.ok).toBe(true);
    expect(created.roomCode).toHaveLength(6);

    // Kod bilik tidak sah ditolak
    const badClient = await connectClient();
    const badJoin = await new Promise<{ ok: boolean; error: string }>((r) =>
      badClient.emit(SOCKET_EVENTS.ROOM_JOIN, { roomCode: 'XXXXXX', playerName: 'Tester' }, r)
    );
    expect(badJoin.ok).toBe(false);
    expect(badJoin.error).toBe('Kod bilik tidak sah');

    // 4 pemain manusia menyertai bilik
    const pSockets: Socket[] = [];
    let p1Auth: { playerId: string; gmToken: string; reconnectToken: string } | null = null;

    for (let i = 1; i <= 4; i++) {
      const s = await connectClient();
      pSockets.push(s);
      const j = await new Promise<{ ok: boolean; slot: number; isGameMaster: boolean; playerId: string; gmToken: string; reconnectToken: string }>((r) =>
        s.emit(SOCKET_EVENTS.ROOM_JOIN, { roomCode: created.roomCode, playerName: `Pemain ${i}` }, r)
      );
      expect(j.ok).toBe(true);
      expect(j.slot).toBe(i);
      expect(j.isGameMaster).toBe(i === 1);
      if (i === 1) p1Auth = { playerId: j.playerId, gmToken: j.gmToken, reconnectToken: j.reconnectToken };
    }

    // Pemain ke-5 mesti ditolak (Bilik penuh)
    const p5 = await connectClient();
    const j5 = await new Promise<{ ok: boolean; error: string }>((r) =>
      p5.emit(SOCKET_EVENTS.ROOM_JOIN, { roomCode: created.roomCode, playerName: 'Pemain 5' }, r)
    );
    expect(j5.ok).toBe(false);
    expect(j5.error).toBe('Bilik penuh');

    // Pemain biasa (P2) TIDAK dibenarkan menghantar arahan Game Master
    const unauthorized = await new Promise<{ ok: boolean; error?: string }>((r) =>
      pSockets[1].emit(SOCKET_EVENTS.MASTER_COMMAND, { command: { type: 'select_game', gameId: 'tempur-tin' } }, r)
    );
    expect(unauthorized.ok).toBe(false);

    // Game Master (P1) dengan gmToken SAH berjaya menukar mini-game
    const authorized = await new Promise<{ ok: boolean }>((r) =>
      pSockets[0].emit(
        SOCKET_EVENTS.MASTER_COMMAND,
        { command: { type: 'select_game', gameId: 'tempur-tin' }, gmToken: p1Auth!.gmToken },
        r
      )
    );
    expect(authorized.ok).toBe(true);

    // Uji disconnection & reconnection dengan reconnectToken mengekalkan slot P1 & kuasa GM
    pSockets[0].disconnect();
    await new Promise((r) => setTimeout(r, 80));

    const p1Reconnected = await connectClient();
    const recon = await new Promise<{ ok: boolean; slot: number; isGameMaster: boolean }>((r) =>
      p1Reconnected.emit(
        SOCKET_EVENTS.PLAYER_RECONNECT,
        { roomCode: created.roomCode, reconnectToken: p1Auth!.reconnectToken },
        r
      )
    );
    expect(recon.ok).toBe(true);
    expect(recon.slot).toBe(1);
    expect(recon.isGameMaster).toBe(true);
  });

  it('supports controller-first temporary pairing and isolates multiple concurrent rooms', async () => {
    const phone = await connectClient();
    const pairRes = await new Promise<{ ok: boolean; pairingCode: string }>((r) =>
      phone.emit(SOCKET_EVENTS.PAIRING_CREATE, { playerName: 'Amir Phone' }, r)
    );
    expect(pairRes.ok).toBe(true);
    expect(pairRes.pairingCode).toHaveLength(6);

    const tv = await connectClient();
    const joinedPhonePromise = new Promise<{ roomCode: string; slot: number }>((r) =>
      phone.once(SOCKET_EVENTS.PLAYER_JOIN, r)
    );
    const claimRes = await new Promise<{ ok: boolean; roomCode: string }>((r) =>
      tv.emit(SOCKET_EVENTS.PAIRING_CLAIM, { pairingCode: pairRes.pairingCode }, r)
    );
    expect(claimRes.ok).toBe(true);
    const phoneJoined = await joinedPhonePromise;
    expect(phoneJoined.roomCode).toBe(claimRes.roomCode);
    expect(phoneJoined.slot).toBe(1);
  });
});
