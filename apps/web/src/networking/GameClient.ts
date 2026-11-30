import { io, type Socket } from 'socket.io-client';
import {
  CHARACTERS,
  PLAYABLE_MINIGAMES,
  SOCKET_EVENTS,
  getDefaultTournamentPoints,
  type CharacterId,
  type MasterCommandPayload,
  type MiniGameSnapshot,
  type OutfitId,
  type ParticipantProfile,
  type PlayableMiniGameId,
  type PlayerInputPayload,
  type PlayerSlot,
  type RoomPublicState,
  type RoundResult,
  type TournamentResult,
} from '../../../../packages/shared/src/index';
import { defaultMiniGameRegistry, type MiniGame } from '../../../../packages/game-core/src/index';

export interface ClientCallbacks {
  onRoomUpdate: (state: RoomPublicState) => void;
  onGameState: (snap: MiniGameSnapshot) => void;
  onCountdown: (value: number) => void;
  onRoundResult: (res: RoundResult) => void;
  onTournamentResult: (res: TournamentResult) => void;
  onRoomClosed: (reason: string) => void;
  onPingUpdate: (pingMs: number, statusLabel: string) => void;
  onConnectionLost: () => void;
  onReconnected: () => void;
  onPairingJoined?: (payload: {
    roomCode: string;
    playerId: string;
    slot: PlayerSlot;
    isGameMaster: boolean;
    gmToken: string | null;
    reconnectToken: string;
    state: RoomPublicState;
  }) => void;
}

const DEFAULT_RENDER_SERVER_URL = 'https://kampung-riuh.onrender.com';

export class GameClient {
  private socket: Socket | null = null;
  private pingTimer: number | null = null;
  public isOfflineLocalMode = false;

  // Identiti sesi aktif
  public roomCode = '';
  public playerId = '';
  public playerSlot: PlayerSlot = 1;
  public isGameMaster = false;
  public gmToken: string | null = null;
  public reconnectToken: string | null = null;
  public displayToken: string | null = null;
  public pingMs = 0;

  // Enjin Latihan Solo / Satu Peranti Luar Talian (Seksyen 25)
  private localRoomState: RoomPublicState | null = null;
  private localGame: MiniGame | null = null;
  private localSimTimer: number | null = null;
  private localCountdownTimer: number | null = null;

  constructor(private readonly callbacks: ClientCallbacks) {}

  public getCandidateServerUrls(): string[] {
    const envUrl = (import.meta.env.VITE_SERVER_URL as string | undefined)?.trim().replace(/\/+$/, '');
    if (envUrl) return [envUrl];

    const host = window.location.hostname || '';
    const isLocalHost =
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host.startsWith('192.168.') ||
      host.startsWith('10.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host);

    if (host.endsWith('github.io') || (window.location.protocol === 'https:' && !isLocalHost)) {
      return [DEFAULT_RENDER_SERVER_URL];
    }

    const list = [window.location.origin];
    if (window.location.protocol === 'http:' && host) {
      const direct = `http://${host}:3002`;
      if (!list.includes(direct)) list.push(direct);
    }
    if (!list.includes(DEFAULT_RENDER_SERVER_URL)) {
      list.push(DEFAULT_RENDER_SERVER_URL);
    }
    return list;
  }

  private tryConnectUrl(url: string): Promise<boolean> {
    const isRemoteRender = url.includes('onrender.com');
    const connectTimeoutMs = isRemoteRender ? 20000 : 5500;
    const hardFailMs = isRemoteRender ? 25000 : 5800;

    return new Promise((resolve) => {
      const sock = io(url, {
        path: '/socket.io',
        transports: ['polling', 'websocket'],
        timeout: connectTimeoutMs,
        reconnection: true,
        reconnectionAttempts: 8,
      });

      let settled = false;
      const failTimer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          sock.disconnect();
          resolve(false);
        }
      }, hardFailMs);

      sock.on('connect', () => {
        window.clearTimeout(failTimer);
        this.socket = sock;
        this.isOfflineLocalMode = false;
        this.bindSocketEvents(sock);
        this.startPingHeartbeat();
        if (!settled) {
          settled = true;
          resolve(true);
        } else if (this.roomCode && this.reconnectToken) {
          void this.tryReconnect();
        } else if (this.roomCode && this.displayToken) {
          sock.emit(SOCKET_EVENTS.DISPLAY_ATTACH, {
            roomCode: this.roomCode,
            displayToken: this.displayToken,
          });
        }
      });

      sock.on('connect_error', () => {
        if (!settled) {
          window.clearTimeout(failTimer);
          settled = true;
          sock.disconnect();
          resolve(false);
        }
      });
    });
  }

  public async connectOnline(): Promise<boolean> {
    if (this.socket?.connected) return true;
    const candidates = this.getCandidateServerUrls();
    for (const url of candidates) {
      const ok = await this.tryConnectUrl(url);
      if (ok) return true;
    }
    return false;
  }

  private bindSocketEvents(sock: Socket): void {
    sock.on(SOCKET_EVENTS.ROOM_UPDATE, (st: RoomPublicState) => {
      this.roomCode = st.roomCode;
      this.callbacks.onRoomUpdate(st);
    });
    sock.on(SOCKET_EVENTS.GAME_STATE, (snap: MiniGameSnapshot) => this.callbacks.onGameState(snap));
    sock.on(SOCKET_EVENTS.GAME_COUNTDOWN, (d: { value: number }) => this.callbacks.onCountdown(d.value));
    sock.on(SOCKET_EVENTS.ROUND_RESULT, (res: RoundResult) => this.callbacks.onRoundResult(res));
    sock.on(SOCKET_EVENTS.TOURNAMENT_RESULT, (res: TournamentResult) => this.callbacks.onTournamentResult(res));
    sock.on(SOCKET_EVENTS.ROOM_CLOSE, (d: { reason: string }) => this.callbacks.onRoomClosed(d.reason));
    sock.on(SOCKET_EVENTS.PLAYER_JOIN, (data) => {
      this.roomCode = data.roomCode;
      this.playerId = data.playerId;
      this.playerSlot = data.slot;
      this.isGameMaster = data.isGameMaster;
      this.gmToken = data.gmToken;
      this.reconnectToken = data.reconnectToken;
      this.saveReconnectSession();
      this.callbacks.onPairingJoined?.(data);
    });

    sock.on('disconnect', () => {
      this.callbacks.onPingUpdate(999, 'Sambungan terputus');
      this.callbacks.onConnectionLost();
    });
  }

  private startPingHeartbeat(): void {
    if (this.pingTimer) window.clearInterval(this.pingTimer);
    this.pingTimer = window.setInterval(() => {
      if (!this.socket?.connected) return;
      const start = performance.now();
      this.socket.emit(SOCKET_EVENTS.PING_CHECK, start, (sent: number) => {
        const ms = Math.round(performance.now() - sent);
        this.pingMs = ms;
        const label =
          ms < 75 ? 'Sambungan baik' : ms < 160 ? 'Sambungan sederhana' : 'Sambungan lemah';
        this.callbacks.onPingUpdate(ms, label);
        this.socket?.emit('player:ping_report', ms);
      });
    }, 2500);
  }

  private saveReconnectSession(): void {
    try {
      sessionStorage.setItem(
        'kampung_riuh_session',
        JSON.stringify({ roomCode: this.roomCode, reconnectToken: this.reconnectToken })
      );
    } catch {
      // ignore
    }
  }

  public async tryReconnect(): Promise<boolean> {
    if (!this.socket?.connected || !this.roomCode || !this.reconnectToken) return false;
    return new Promise((resolve) => {
      this.socket!.emit(
        SOCKET_EVENTS.PLAYER_RECONNECT,
        { roomCode: this.roomCode, reconnectToken: this.reconnectToken },
        (res: { ok: boolean; state?: RoomPublicState; slot?: PlayerSlot; gmToken?: string | null; isGameMaster?: boolean }) => {
          if (res.ok && res.state) {
            if (res.slot) this.playerSlot = res.slot;
            this.isGameMaster = Boolean(res.isGameMaster);
            this.gmToken = res.gmToken ?? this.gmToken;
            this.callbacks.onRoomUpdate(res.state);
            this.callbacks.onReconnected();
            resolve(true);
          } else {
            resolve(false);
          }
        }
      );
    });
  }

  public async createOnlineRoom(): Promise<{ ok: boolean; roomCode?: string; state?: RoomPublicState; error?: string }> {
    const connected = await this.connectOnline();
    if (!connected || !this.socket) {
      return {
        ok: false,
        error: 'Pelayan multiplayer tidak dapat dihubungi. Anda boleh gunakan Mod Latihan Solo (Offline) atau hidupkan pelayan Node.js.',
      };
    }
    return new Promise((resolve) => {
      this.socket!.emit(SOCKET_EVENTS.ROOM_CREATE, {}, (res: { ok: boolean; roomCode?: string; displayToken?: string; state?: RoomPublicState; error?: string }) => {
        if (res.ok && res.roomCode) {
          this.roomCode = res.roomCode;
          this.displayToken = res.displayToken ?? null;
        }
        resolve(res);
      });
    });
  }

  public async joinRoomAsController(
    roomCode: string,
    playerName: string
  ): Promise<{ ok: boolean; slot?: PlayerSlot; state?: RoomPublicState; error?: string }> {
    const connected = await this.connectOnline();
    if (!connected || !this.socket) {
      return { ok: false, error: 'Pelayan multiplayer tidak dapat dihubungi. Pastikan sambungan internet aktif.' };
    }
    return new Promise((resolve) => {
      this.socket!.emit(
        SOCKET_EVENTS.ROOM_JOIN,
        { roomCode: roomCode.trim().toUpperCase(), playerName },
        (res: {
          ok: boolean;
          roomCode?: string;
          playerId?: string;
          slot?: PlayerSlot;
          isGameMaster?: boolean;
          gmToken?: string | null;
          reconnectToken?: string;
          state?: RoomPublicState;
          error?: string;
        }) => {
          if (res.ok && res.roomCode && res.playerId && res.slot) {
            this.roomCode = res.roomCode;
            this.playerId = res.playerId;
            this.playerSlot = res.slot;
            this.isGameMaster = Boolean(res.isGameMaster);
            this.gmToken = res.gmToken ?? null;
            this.reconnectToken = res.reconnectToken ?? null;
            this.saveReconnectSession();
          }
          resolve(res);
        }
      );
    });
  }

  public async createTemporaryPairingCode(playerName: string): Promise<{ ok: boolean; pairingCode?: string; error?: string }> {
    const connected = await this.connectOnline();
    if (!connected || !this.socket) return { ok: false, error: 'Pelayan tidak tersedia.' };
    return new Promise((resolve) => {
      this.socket!.emit(SOCKET_EVENTS.PAIRING_CREATE, { playerName }, resolve);
    });
  }

  public async claimTemporaryPairingCode(pairingCode: string): Promise<{ ok: boolean; roomCode?: string; state?: RoomPublicState; error?: string }> {
    const connected = await this.connectOnline();
    if (!connected || !this.socket) return { ok: false, error: 'Pelayan tidak tersedia.' };
    return new Promise((resolve) => {
      this.socket!.emit(SOCKET_EVENTS.PAIRING_CLAIM, { pairingCode }, (res: { ok: boolean; roomCode?: string; displayToken?: string; state?: RoomPublicState; error?: string }) => {
        if (res.ok && res.roomCode) {
          this.roomCode = res.roomCode;
          this.displayToken = res.displayToken ?? null;
        }
        resolve(res);
      });
    });
  }

  public setReady(ready: boolean): void {
    if (this.isOfflineLocalMode) return;
    this.socket?.emit(SOCKET_EVENTS.PLAYER_READY, { ready });
  }

  public updateCustomize(characterId: CharacterId, outfitId: OutfitId, name?: string): void {
    if (this.isOfflineLocalMode && this.localRoomState) {
      const p1 = this.localRoomState.participants.find((p) => p.id === 'solo-p1');
      if (p1) {
        p1.characterId = characterId;
        p1.outfitId = outfitId;
        if (name) p1.name = name;
        this.callbacks.onRoomUpdate({ ...this.localRoomState });
      }
      return;
    }
    this.socket?.emit(SOCKET_EVENTS.PLAYER_CUSTOMIZE, { characterId, outfitId, name });
  }

  public sendInput(input: PlayerInputPayload): void {
    if (this.isOfflineLocalMode) {
      this.localGame?.handleInput('solo-p1', input);
      return;
    }
    this.socket?.emit(SOCKET_EVENTS.PLAYER_INPUT, input);
  }

  public sendMasterCommand(command: MasterCommandPayload): Promise<{ ok: boolean; error?: string }> {
    if (this.isOfflineLocalMode) {
      return Promise.resolve(this.handleLocalMasterCommand(command));
    }
    return new Promise((resolve) => {
      if (!this.socket?.connected) {
        resolve({ ok: false, error: 'Sambungan terputus.' });
        return;
      }
      this.socket.emit(
        SOCKET_EVENTS.MASTER_COMMAND,
        { command, gmToken: this.gmToken ?? undefined },
        (res: { ok: boolean; error?: string }) => resolve(res || { ok: true })
      );
    });
  }

  public leaveRoom(): void {
    this.stopLocalSimulation();
    if (this.isOfflineLocalMode) {
      this.isOfflineLocalMode = false;
      this.localRoomState = null;
      return;
    }
    this.socket?.emit(SOCKET_EVENTS.ROOM_LEAVE);
    this.roomCode = '';
    this.gmToken = null;
    this.reconnectToken = null;
  }

  // ==================== MOD LATIHAN SOLO / 1 PERANTI (OFFLINE) ====================
  public startOfflineSingleDeviceSession(playerName = 'Pemain 1', aiCount = 3): RoomPublicState {
    this.stopLocalSimulation();
    this.isOfflineLocalMode = true;
    this.roomCode = 'SOLO01';
    this.playerId = 'solo-p1';
    this.playerSlot = 1;
    this.isGameMaster = true;

    const participants: ParticipantProfile[] = [
      {
        id: 'solo-p1',
        slot: 1,
        name: playerName,
        isAI: false,
        isGameMaster: true,
        characterId: 'amir',
        outfitId: 'baju_melayu',
        ready: true,
        connected: true,
        pingMs: 0,
        tournamentPoints: 0,
        roundWins: 0,
      },
    ];
    this.fillLocalAI(participants, aiCount);

    this.localRoomState = {
      roomCode: 'SOLO01',
      flowState: 'LOBI',
      statusText: 'Semua pemain sudah bersedia',
      displayConnected: true,
      paused: false,
      currentRound: 1,
      totalRounds: 3,
      countdownValue: 3,
      settings: {
        mode: aiCount === 0 ? 'latihan_solo' : 'pesta_kampung',
        selectedGame: 'ayam-lepas',
        aiCount,
        aiDifficulty: 'sederhana',
        totalRounds: aiCount === 0 ? 1 : 3,
        roundDurationSec: 60,
        selectedMap: 'Halaman Kampung',
        gmOperatorOnly: false,
        colorblindMode: false,
      },
      participants,
      gmMenuCursor: 0,
      tieBreakerActive: false,
      lastRoundResult: null,
      tournamentResult: null,
    };

    this.callbacks.onRoomUpdate({ ...this.localRoomState });
    return this.localRoomState;
  }

  private fillLocalAI(list: ParticipantProfile[], aiCount: number): void {
    const humans = list.filter((p) => !p.isAI);
    list.length = 0;
    list.push(...humans);
    const botNames = ['Bot Pak Din', 'Bot Kak Timah', 'Bot Along'];
    for (let i = 0; i < Math.min(3, aiCount); i++) {
      const slot = (i + 2) as PlayerSlot;
      const ch = CHARACTERS[i + 1];
      list.push({
        id: `ai-slot-${slot}`,
        slot,
        name: botNames[i],
        isAI: true,
        isGameMaster: false,
        characterId: ch.id,
        outfitId: ch.defaultOutfit,
        ready: true,
        connected: true,
        pingMs: 0,
        tournamentPoints: 0,
        roundWins: 0,
      });
    }
  }

  private handleLocalMasterCommand(cmd: MasterCommandPayload): { ok: boolean; error?: string } {
    const st = this.localRoomState;
    if (!st) return { ok: false, error: 'Tiada sesi solo aktif.' };

    if (cmd.type === 'select_game') {
      const meta = PLAYABLE_MINIGAMES.find((g) => g.id === cmd.gameId);
      if (!meta) return { ok: false, error: 'Mini-game Akan Datang belum dibuka.' };
      st.settings.selectedGame = cmd.gameId;
      st.settings.selectedMap = meta.mapOptions[0];
      st.settings.roundDurationSec = meta.defaultDurationSec;
    } else if (cmd.type === 'update_settings') {
      Object.assign(st.settings, cmd.patch);
      if (st.settings.mode === 'latihan_solo') {
        st.settings.aiCount = 0;
        st.settings.totalRounds = 1;
      }
      st.totalRounds = st.settings.mode === 'pesta_kampung' ? st.settings.totalRounds : 1;
      this.fillLocalAI(st.participants, st.settings.aiCount);
    } else if (cmd.type === 'start_game' || cmd.type === 'restart_game') {
      if (st.settings.mode !== 'latihan_solo' && st.participants.length < 2) {
        return { ok: false, error: 'Tambah sekurang-kurangnya 1 AI untuk mod pertandingan!' };
      }
      st.currentRound = 1;
      st.participants.forEach((p) => { p.tournamentPoints = 0; p.roundWins = 0; });
      this.runLocalCountdownAndGame();
    } else if (cmd.type === 'pause_game') {
      st.paused = true;
    } else if (cmd.type === 'resume_game') {
      st.paused = false;
    } else if (cmd.type === 'next_round') {
      if (st.currentRound >= st.totalRounds) {
        const sorted = [...st.participants].sort((a, b) => b.tournamentPoints - a.tournamentPoints);
        const standings = sorted.map((p, i) => ({
          playerId: p.id,
          slot: p.slot,
          name: p.name,
          isAI: p.isAI,
          rank: i + 1,
          rawScore: p.tournamentPoints,
          metricLabel: `${p.roundWins} menang • ${p.tournamentPoints} mata`,
          pointsAwarded: 0,
          totalPoints: p.tournamentPoints,
        }));
        st.tournamentResult = { champion: standings[0], standings, totalRoundsPlayed: st.currentRound };
        st.flowState = 'KEPUTUSAN_AKHIR';
        this.callbacks.onTournamentResult(st.tournamentResult);
      } else {
        st.currentRound += 1;
        const pool = PLAYABLE_MINIGAMES.map((g) => g.id as PlayableMiniGameId);
        st.settings.selectedGame = pool[(st.currentRound - 1) % pool.length];
        this.runLocalCountdownAndGame();
      }
    } else if (cmd.type === 'return_lobby') {
      this.stopLocalSimulation();
      st.flowState = 'LOBI';
      st.paused = false;
    }

    this.callbacks.onRoomUpdate({ ...st });
    return { ok: true };
  }

  private runLocalCountdownAndGame(): void {
    const st = this.localRoomState;
    if (!st) return;
    this.stopLocalSimulation();
    st.flowState = 'ARAHAN_PERMAINAN';
    this.callbacks.onRoomUpdate({ ...st });

    window.setTimeout(() => {
      if (!this.localRoomState) return;
      st.flowState = 'KIRAAN_MUNDUR';
      st.countdownValue = 3;
      this.callbacks.onCountdown(3);
      this.callbacks.onRoomUpdate({ ...st });

      this.localCountdownTimer = window.setInterval(() => {
        st.countdownValue -= 1;
        if (st.countdownValue <= 0) {
          if (this.localCountdownTimer) clearInterval(this.localCountdownTimer);
          this.localCountdownTimer = null;
          this.launchLocalMiniGame();
        } else {
          this.callbacks.onCountdown(st.countdownValue);
          this.callbacks.onRoomUpdate({ ...st });
        }
      }, 750);
    }, 1500);
  }

  private launchLocalMiniGame(): void {
    const st = this.localRoomState;
    if (!st) return;
    const game = defaultMiniGameRegistry.create(st.settings.selectedGame);
    game.initialize({
      durationSec: st.settings.roundDurationSec,
      aiDifficulty: st.settings.aiDifficulty,
      mapName: st.settings.selectedMap,
      soloPractice: st.settings.mode === 'latihan_solo',
    });
    game.spawnPlayers(st.participants);
    this.localGame = game;
    st.flowState = 'PERMAINAN';
    st.paused = false;
    this.callbacks.onRoomUpdate({ ...st });

    const dt = 1 / 30;
    this.localSimTimer = window.setInterval(() => {
      if (!this.localGame || !this.localRoomState || this.localRoomState.paused) return;
      this.localGame.updateAI(dt);
      this.localGame.update(dt);
      this.callbacks.onGameState(this.localGame.serializeState());

      if (this.localGame.checkWinner().finished) {
        const scores = this.localGame.calculateScore();
        const desc = PLAYABLE_MINIGAMES.find((g) => g.id === st.settings.selectedGame);
        const rankings = scores.map((s) => {
          const p = st.participants.find((item) => item.id === s.playerId)!;
          const pts = getDefaultTournamentPoints(st.participants.length, s.rank);
          p.tournamentPoints += pts;
          if (s.rank === 1) p.roundWins += 1;
          return {
            playerId: p.id,
            slot: p.slot,
            name: p.name,
            isAI: p.isAI,
            rank: s.rank,
            rawScore: s.rawScore,
            metricLabel: s.metricLabel,
            pointsAwarded: pts,
            totalPoints: p.tournamentPoints,
          };
        });
        this.stopLocalSimulation();
        st.lastRoundResult = {
          roundNumber: st.currentRound,
          gameId: st.settings.selectedGame,
          gameName: desc?.name || st.settings.selectedGame,
          rankings,
          isTieBreaker: false,
        };
        st.flowState = 'KEPUTUSAN_PUSINGAN';
        this.callbacks.onRoundResult(st.lastRoundResult);
        this.callbacks.onRoomUpdate({ ...st });
      }
    }, Math.round(1000 / 30));
  }

  private stopLocalSimulation(): void {
    if (this.localCountdownTimer) {
      clearInterval(this.localCountdownTimer);
      this.localCountdownTimer = null;
    }
    if (this.localSimTimer) {
      clearInterval(this.localSimTimer);
      this.localSimTimer = null;
    }
    this.localGame?.cleanup();
    this.localGame = null;
  }
}
