import {
  PLAYABLE_MINIGAMES,
  type CharacterId,
  type MasterCommandPayload,
  type MiniGameSnapshot,
  type OutfitId,
  type PlayableMiniGameId,
  type PlayerInputPayload,
  type RoomFlowState,
  type RoomPublicState,
  type RoomSettings,
  type RoomStatusText,
  type RoundResult,
  type TournamentResult,
} from '../../../../packages/shared/src/index';
import { defaultMiniGameRegistry, type MiniGame } from '../../../../packages/game-core/src/index';
import { PlayerManager, type HumanPlayerRecord } from '../players/PlayerManager';
import { SecurityManager } from '../security/SecurityManager';
import { TournamentManager } from '../tournament/TournamentManager';

export interface RoomBroadcaster {
  emitRoomUpdate: (roomCode: string, state: RoomPublicState) => void;
  emitCountdown: (roomCode: string, value: number) => void;
  emitGameState: (roomCode: string, snap: MiniGameSnapshot) => void;
  emitRoundResult: (roomCode: string, result: RoundResult) => void;
  emitTournamentResult: (roomCode: string, result: TournamentResult) => void;
  emitRoomClosed: (roomCode: string, reason: string) => void;
}

export class GameRoom {
  public readonly roomCode: string;
  public readonly createdAt = Date.now();
  public lastActivityAt = Date.now();
  public displaySocketId: string | null = null;
  public displayToken: string;

  public flowState: RoomFlowState = 'LOBI';
  public paused = false;
  public countdownValue = 3;
  public gmMenuCursor = 0;

  public readonly players = new PlayerManager();
  public readonly tournament = new TournamentManager();
  public settings: RoomSettings = {
    mode: 'pesta_kampung',
    selectedGame: 'ayam-lepas',
    aiCount: 3, // Cadangan lalai untuk solo pertandingan: 1 manusia + 3 AI
    aiDifficulty: 'sederhana',
    totalRounds: 3,
    roundDurationSec: 75,
    selectedMap: 'Halaman Kampung',
    gmOperatorOnly: false,
    colorblindMode: false,
  };

  private activeMiniGame: MiniGame | null = null;
  private countdownTimer: ReturnType<typeof setInterval> | null = null;
  private simInterval: ReturnType<typeof setInterval> | null = null;
  private simTickCounter = 0;

  constructor(
    roomCode: string,
    displaySocketId: string | null,
    displayToken: string,
    private readonly broadcaster: RoomBroadcaster
  ) {
    this.roomCode = roomCode;
    this.displaySocketId = displaySocketId;
    this.displayToken = displayToken;
    this.players.rebuildAIFill(this.settings.aiCount, this.settings.gmOperatorOnly);
  }

  public touch(): void {
    this.lastActivityAt = Date.now();
  }

  public getStatusText(): RoomStatusText {
    if (this.flowState === 'PERMAINAN' || this.flowState === 'KIRAAN_MUNDUR') {
      return 'Permainan sedang berlangsung';
    }
    if (this.players.humans.length === 0) return 'Menunggu Game Master';
    if (this.players.humans.some((h) => !h.connected && !h.replacedByAI)) return 'Pemain terputus';
    if (this.players.humans.length >= 4) {
      return this.players.areAllHumansReady() ? 'Semua pemain sudah bersedia' : 'Bilik penuh';
    }
    if (this.players.areAllHumansReady()) return 'Semua pemain sudah bersedia';
    return 'Pemain bersambung';
  }

  public getPublicState(): RoomPublicState {
    this.players.rebuildAIFill(this.settings.aiCount, this.settings.gmOperatorOnly);
    return {
      roomCode: this.roomCode,
      flowState: this.flowState,
      statusText: this.getStatusText(),
      displayConnected: this.displaySocketId !== null,
      paused: this.paused,
      currentRound: this.tournament.currentRound,
      totalRounds: this.settings.mode === 'pesta_kampung' ? this.settings.totalRounds : 1,
      countdownValue: this.countdownValue,
      settings: { ...this.settings },
      participants: this.players.getAllPublicParticipants(this.settings.gmOperatorOnly),
      gmMenuCursor: this.gmMenuCursor,
      tieBreakerActive: this.tournament.tieBreakerActive,
      lastRoundResult: this.tournament.lastRoundResult,
      tournamentResult: this.tournament.tournamentResult,
    };
  }

  public broadcastRoom(): void {
    this.broadcaster.emitRoomUpdate(this.roomCode, this.getPublicState());
  }

  public verifyGM(socketId: string, providedGmToken?: string): boolean {
    if (socketId === this.displaySocketId) return true; // Paparan utama dengan tetikus/papan kekunci juga dibenarkan
    const p = this.players.findBySocket(socketId);
    if (!p || !p.isGameMaster) return false;
    if (providedGmToken && p.gmToken && providedGmToken !== p.gmToken) return false;
    return true;
  }

  public handleMasterCommand(
    socketId: string,
    cmd: MasterCommandPayload,
    gmToken?: string
  ): { ok: boolean; error?: string } {
    this.touch();
    if (!this.verifyGM(socketId, gmToken)) {
      return { ok: false, error: 'Hanya Game Master dibenarkan mengubah tetapan ini.' };
    }

    if (cmd.type === 'menu_nav') {
      const totalItems = PLAYABLE_MINIGAMES.length;
      const step = cmd.dx !== 0 ? (cmd.dx > 0 ? 1 : -1) : cmd.dy > 0 ? 1 : -1;
      this.gmMenuCursor = (this.gmMenuCursor + step + totalItems) % totalItems;
      this.settings.selectedGame = PLAYABLE_MINIGAMES[this.gmMenuCursor].id as PlayableMiniGameId;
      this.broadcastRoom();
      return { ok: true };
    }

    if (cmd.type === 'menu_confirm') {
      if (this.flowState === 'LOBI' || this.flowState === 'PEMILIHAN_PERMAINAN') {
        return this.startRoundFlow();
      }
      if (this.flowState === 'ARAHAN_PERMAINAN') {
        this.beginCountdown();
        return { ok: true };
      }
      if (this.flowState === 'KEPUTUSAN_PUSINGAN') {
        return this.advanceNextRound();
      }
      if (this.flowState === 'KEPUTUSAN_AKHIR') {
        return this.returnToLobby();
      }
      return { ok: true };
    }

    if (cmd.type === 'menu_back') {
      if (this.flowState === 'ARAHAN_PERMAINAN' || this.flowState === 'PEMILIHAN_PERMAINAN') {
        this.flowState = 'LOBI';
        this.broadcastRoom();
      }
      return { ok: true };
    }

    if (cmd.type === 'select_game') {
      const meta = PLAYABLE_MINIGAMES.find((g) => g.id === cmd.gameId);
      if (!meta) return { ok: false, error: 'Mini-game tidak sah atau Akan Datang.' };
      this.settings.selectedGame = cmd.gameId;
      this.settings.selectedMap = meta.mapOptions[0];
      this.settings.roundDurationSec = meta.defaultDurationSec;
      this.gmMenuCursor = PLAYABLE_MINIGAMES.findIndex((g) => g.id === cmd.gameId);
      this.broadcastRoom();
      return { ok: true };
    }

    if (cmd.type === 'update_settings') {
      const patch = cmd.patch;
      if (patch.mode) {
        this.settings.mode = patch.mode;
        if (patch.mode === 'latihan_solo') {
          this.settings.aiCount = 0;
          this.settings.totalRounds = 1;
        } else if (patch.mode === 'permainan_pantas') {
          this.settings.totalRounds = 1;
        } else if (this.settings.totalRounds === 1) {
          this.settings.totalRounds = 3;
        }
      }
      if (typeof patch.aiCount === 'number') {
        this.settings.aiCount = Math.max(0, Math.min(3, Math.floor(patch.aiCount)));
      }
      if (patch.aiDifficulty) this.settings.aiDifficulty = patch.aiDifficulty;
      if (patch.totalRounds && [1, 3, 5, 7].includes(patch.totalRounds)) {
        this.settings.totalRounds = patch.totalRounds;
      }
      if (typeof patch.roundDurationSec === 'number') {
        this.settings.roundDurationSec = Math.max(25, Math.min(180, Math.floor(patch.roundDurationSec)));
      }
      if (patch.selectedMap) this.settings.selectedMap = patch.selectedMap;
      if (typeof patch.gmOperatorOnly === 'boolean') this.settings.gmOperatorOnly = patch.gmOperatorOnly;
      if (typeof patch.colorblindMode === 'boolean') this.settings.colorblindMode = patch.colorblindMode;
      this.players.rebuildAIFill(this.settings.aiCount, this.settings.gmOperatorOnly);
      this.broadcastRoom();
      return { ok: true };
    }

    if (cmd.type === 'start_game') {
      return this.startRoundFlow();
    }

    if (cmd.type === 'pause_game') {
      if (this.flowState === 'PERMAINAN') {
        this.paused = true;
        this.broadcastRoom();
      }
      return { ok: true };
    }

    if (cmd.type === 'resume_game') {
      if (this.flowState === 'PERMAINAN') {
        this.paused = false;
        this.broadcastRoom();
      }
      return { ok: true };
    }

    if (cmd.type === 'next_round') {
      return this.advanceNextRound();
    }

    if (cmd.type === 'restart_game') {
      this.stopSimulation();
      this.resetAllTournamentPoints();
      return this.startRoundFlow();
    }

    if (cmd.type === 'return_lobby') {
      return this.returnToLobby();
    }

    if (cmd.type === 'kick_player') {
      const target = this.players.findById(cmd.targetPlayerId);
      if (!target || target.isGameMaster) return { ok: false, error: 'Tidak boleh mengeluarkan Game Master.' };
      this.players.removeHuman(cmd.targetPlayerId);
      this.broadcastRoom();
      return { ok: true };
    }

    if (cmd.type === 'replace_disconnected_with_ai') {
      const target = this.players.findById(cmd.targetPlayerId);
      if (!target) return { ok: false, error: 'Pemain tidak dijumpai.' };
      target.replacedByAI = true;
      target.ready = true;
      this.broadcastRoom();
      return { ok: true };
    }

    if (cmd.type === 'close_room') {
      this.destroy('Bilik ditutup oleh Game Master.');
      return { ok: true };
    }

    return { ok: true };
  }

  private resetAllTournamentPoints(): void {
    this.tournament.reset();
    for (const h of this.players.humans) {
      h.tournamentPoints = 0;
      h.roundWins = 0;
    }
    for (const a of this.players.aiParticipants) {
      a.tournamentPoints = 0;
      a.roundWins = 0;
    }
  }

  public startRoundFlow(): { ok: boolean; error?: string } {
    if (this.players.humans.length === 0) {
      return { ok: false, error: 'Sekurang-kurangnya seorang pemain manusia diperlukan.' };
    }
    if (!this.players.areAllHumansReady()) {
      return { ok: false, error: 'Semua pemain manusia mesti menekan Sedia dahulu!' };
    }

    this.players.rebuildAIFill(this.settings.aiCount, this.settings.gmOperatorOnly);
    const activeParticipants = this.players.getAllPublicParticipants(this.settings.gmOperatorOnly);

    // Mod pertandingan memerlukan sekurang-kurangnya 2 peserta (manusia atau AI) — Seksyen 8
    if (this.settings.mode !== 'latihan_solo' && activeParticipants.length < 2) {
      return { ok: false, error: 'Mod pertandingan memerlukan sekurang-kurangnya 2 peserta (tambah AI atau tunggu rakan).' };
    }

    if (this.flowState === 'LOBI' || this.flowState === 'KEPUTUSAN_AKHIR') {
      this.resetAllTournamentPoints();
    }

    this.flowState = 'ARAHAN_PERMAINAN';
    this.broadcastRoom();

    // Tunjukkan skrin arahan selama 2.5 saat sebelum kiraan mundur 3..2..1..MULA!
    setTimeout(() => {
      if (this.flowState === 'ARAHAN_PERMAINAN') {
        this.beginCountdown();
      }
    }, 2400);

    return { ok: true };
  }

  public beginCountdown(): void {
    this.stopSimulation();
    this.flowState = 'KIRAAN_MUNDUR';
    this.countdownValue = 3;
    this.broadcastRoom();
    this.broadcaster.emitCountdown(this.roomCode, this.countdownValue);

    this.countdownTimer = setInterval(() => {
      this.countdownValue -= 1;
      if (this.countdownValue <= 0) {
        if (this.countdownTimer) clearInterval(this.countdownTimer);
        this.countdownTimer = null;
        this.launchMiniGame();
      } else {
        this.broadcaster.emitCountdown(this.roomCode, this.countdownValue);
        this.broadcastRoom();
      }
    }, 850);
  }

  private launchMiniGame(): void {
    const participants = this.players.getAllPublicParticipants(this.settings.gmOperatorOnly);
    const game = defaultMiniGameRegistry.create(this.settings.selectedGame);
    game.initialize({
      durationSec: this.settings.roundDurationSec,
      aiDifficulty: this.settings.aiDifficulty,
      mapName: this.settings.selectedMap,
      soloPractice: this.settings.mode === 'latihan_solo',
    });
    game.spawnPlayers(participants);

    this.activeMiniGame = game;
    this.flowState = 'PERMAINAN';
    this.paused = false;
    this.simTickCounter = 0;
    this.broadcastRoom();

    // Fixed timestep 30Hz pada server, siar snapshot 15-20Hz kepada Paparan Utama
    const fixedDt = 1 / 30;
    this.simInterval = setInterval(() => {
      if (this.paused || !this.activeMiniGame) return;
      this.simTickCounter++;
      this.activeMiniGame.updateAI(fixedDt);
      this.activeMiniGame.update(fixedDt);

      // Siar snapshot setiap tick (30Hz -> sangat lancar di rangkaian tempatan & cloud)
      this.broadcaster.emitGameState(this.roomCode, this.activeMiniGame.serializeState());

      const winCheck = this.activeMiniGame.checkWinner();
      if (winCheck.finished) {
        this.finishCurrentRound();
      }
    }, Math.round(1000 / 30));
  }

  public handlePlayerInput(socketId: string, input: PlayerInputPayload): void {
    const p = this.players.findBySocket(socketId);
    if (!p || p.replacedByAI) return;
    p.lastSequence = input.sequence;
    this.touch();
    if (this.flowState === 'PERMAINAN' && !this.paused && this.activeMiniGame) {
      this.activeMiniGame.handleInput(p.id, input);
    }
  }

  private finishCurrentRound(): void {
    if (!this.activeMiniGame) return;
    const scores = this.activeMiniGame.calculateScore();
    const participants = this.players.getAllPublicParticipants(this.settings.gmOperatorOnly);
    this.stopSimulation();

    const roundRes = this.tournament.applyRoundResult(
      this.settings.selectedGame,
      scores,
      participants,
      (playerId, pts, wonRound) => {
        const h = this.players.findById(playerId);
        if (h) {
          h.tournamentPoints += pts;
          if (wonRound) h.roundWins += 1;
          return h.tournamentPoints;
        }
        const ai = this.players.aiParticipants.find((a) => a.id === playerId);
        if (ai) {
          ai.tournamentPoints += pts;
          if (wonRound) ai.roundWins += 1;
          return ai.tournamentPoints;
        }
        return pts;
      }
    );

    this.flowState = 'KEPUTUSAN_PUSINGAN';
    this.broadcaster.emitRoundResult(this.roomCode, roundRes);
    this.broadcastRoom();
  }

  public advanceNextRound(): { ok: boolean } {
    const participants = this.players.getAllPublicParticipants(this.settings.gmOperatorOnly);
    const totalRounds = this.settings.mode === 'pesta_kampung' ? this.settings.totalRounds : 1;
    const evalRes = this.tournament.evaluateTournamentCompletion(totalRounds, participants);

    if (evalRes.done && evalRes.result) {
      this.flowState = 'KEPUTUSAN_AKHIR';
      this.broadcaster.emitTournamentResult(this.roomCode, evalRes.result);
      this.broadcastRoom();
      return { ok: true };
    }

    this.tournament.currentRound += 1;
    this.settings.selectedGame = this.tournament.pickNextPartyGame();
    this.flowState = 'ARAHAN_PERMAINAN';
    this.broadcastRoom();
    setTimeout(() => {
      if (this.flowState === 'ARAHAN_PERMAINAN') this.beginCountdown();
    }, 2200);
    return { ok: true };
  }

  public returnToLobby(): { ok: boolean } {
    this.stopSimulation();
    this.flowState = 'LOBI';
    this.paused = false;
    for (const h of this.players.humans) {
      h.ready = false;
    }
    this.broadcastRoom();
    return { ok: true };
  }

  public stopSimulation(): void {
    if (this.countdownTimer) {
      clearInterval(this.countdownTimer);
      this.countdownTimer = null;
    }
    if (this.simInterval) {
      clearInterval(this.simInterval);
      this.simInterval = null;
    }
    if (this.activeMiniGame) {
      this.activeMiniGame.cleanup();
      this.activeMiniGame = null;
    }
  }

  public destroy(reason: string): void {
    this.stopSimulation();
    this.broadcaster.emitRoomClosed(this.roomCode, reason);
  }
}

export class RoomManager {
  public rooms = new Map<string, GameRoom>();
  public pairingCodes = new Map<string, { controllerSocketId: string; playerName: string; createdAt: number }>();
  private cleanupTimer: ReturnType<typeof setInterval>;

  constructor(
    public readonly security: SecurityManager,
    private readonly broadcaster: RoomBroadcaster,
    private readonly roomTtlMs = 30 * 60 * 1000
  ) {
    this.cleanupTimer = setInterval(() => this.cleanupInactiveRooms(), 60_000);
  }

  public createRoom(displaySocketId: string | null): { room: GameRoom; displayToken: string } {
    const code = this.security.generateRoomCode(new Set(this.rooms.keys()));
    const displayToken = this.security.generateSecretToken();
    const room = new GameRoom(code, displaySocketId, displayToken, this.broadcaster);
    this.rooms.set(code, room);
    return { room, displayToken };
  }

  public getRoom(code: string): GameRoom | undefined {
    return this.rooms.get(String(code || '').trim().toUpperCase());
  }

  public joinPlayerToRoom(
    roomCode: string,
    socketId: string,
    rawName: string
  ): { ok: boolean; room?: GameRoom; player?: HumanPlayerRecord; error?: string } {
    const room = this.getRoom(roomCode);
    if (!room) return { ok: false, error: 'Kod bilik tidak sah' };
    if (room.players.humans.length >= 4) return { ok: false, error: 'Bilik penuh' };

    const isGM = room.players.humans.length === 0;
    const fallbackName = `Pemain ${room.players.humans.length + 1}`;
    const cleanName = this.security.sanitizePlayerName(rawName, fallbackName);
    const player = room.players.addHuman({
      id: `p-${this.security.generateSecretToken().slice(0, 10)}`,
      socketId,
      name: cleanName,
      reconnectToken: this.security.generateSecretToken(),
      gmToken: isGM ? this.security.generateSecretToken() : null,
      isGameMaster: isGM,
    });

    if (!player) return { ok: false, error: 'Bilik penuh' };
    room.touch();
    room.broadcastRoom();
    return { ok: true, room, player };
  }

  public reconnectPlayer(
    roomCode: string,
    reconnectToken: string,
    newSocketId: string
  ): { ok: boolean; room?: GameRoom; player?: HumanPlayerRecord; error?: string } {
    const room = this.getRoom(roomCode);
    if (!room) return { ok: false, error: 'Kod bilik tidak sah' };
    const p = room.players.findByReconnectToken(reconnectToken);
    if (!p) return { ok: false, error: 'Token sambungan semula tidak sah.' };

    p.socketId = newSocketId;
    p.connected = true;
    p.disconnectedAt = null;
    p.replacedByAI = false;
    room.touch();
    room.broadcastRoom();
    return { ok: true, room, player: p };
  }

  public handleSocketDisconnect(socketId: string): void {
    this.security.clearSocketRate(socketId);
    for (const [code, room] of this.rooms.entries()) {
      if (room.displaySocketId === socketId) {
        room.displaySocketId = null;
        if (room.flowState === 'PERMAINAN') {
          room.paused = true; // Jeda permainan jika paparan utama terputus (Seksyen 24)
        }
        room.broadcastRoom();
      }
      const p = room.players.findBySocket(socketId);
      if (p) {
        p.socketId = null;
        p.connected = false;
        p.disconnectedAt = Date.now();
        // Hentikan input pemain secara automatik
        room.handlePlayerInput(socketId, { sequence: 0, x: 0, y: 0, actionA: false, actionB: false });
        room.broadcastRoom();
      }
      if (!room.displaySocketId && room.players.humans.every((h) => !h.connected)) {
        // Biarkan tetingkap reconnect sementara, dibersihkan oleh TTL jika benar-benar ditinggalkan
        room.lastActivityAt = Math.min(room.lastActivityAt, Date.now() - this.roomTtlMs + 120_000);
      }
    }
    for (const [pCode, entry] of this.pairingCodes.entries()) {
      if (entry.controllerSocketId === socketId) this.pairingCodes.delete(pCode);
    }
  }

  public cleanupInactiveRooms(): void {
    const now = Date.now();
    for (const [code, room] of this.rooms.entries()) {
      if (now - room.lastActivityAt > this.roomTtlMs) {
        room.destroy('Bilik tamat tempoh kerana tidak aktif.');
        this.rooms.delete(code);
      }
    }
    for (const [pCode, entry] of this.pairingCodes.entries()) {
      if (now - entry.createdAt > 5 * 60 * 1000) this.pairingCodes.delete(pCode);
    }
  }

  public closeRoom(roomCode: string): void {
    const room = this.getRoom(roomCode);
    if (!room) return;
    room.destroy('Bilik ditutup.');
    this.rooms.delete(room.roomCode);
  }

  public dispose(): void {
    clearInterval(this.cleanupTimer);
    for (const room of this.rooms.values()) {
      room.stopSimulation();
    }
    this.rooms.clear();
  }
}
