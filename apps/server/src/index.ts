import http from 'http';
import { Server } from 'socket.io';
import {
  SOCKET_EVENTS,
  type CharacterId,
  type MasterCommandPayload,
  type OutfitId,
  type PlayableMiniGameId,
  type RoomSettings,
} from '../../../packages/shared/src/index';
import { SecurityManager } from './security/SecurityManager';
import { RoomManager } from './rooms/RoomManager';

export interface KampungRiuhServerHandle {
  httpServer: http.Server;
  io: Server;
  roomManager: RoomManager;
  port: number;
  close: () => Promise<void>;
}

export function createKampungRiuhServer(
  listenPort = Number(process.env.PORT || 3002),
  corsOrigin = process.env.CORS_ORIGIN || '*'
): Promise<KampungRiuhServerHandle> {
  const security = new SecurityManager();

  const httpServer = http.createServer((req, res) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: true,
          service: 'kampung-riuh-server',
          activeRooms: roomManager.rooms.size,
          uptimeSec: Math.round(process.uptime()),
        })
      );
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Pelayan Multiplayer Kampung Riuh! Aktif');
  });

  const io = new Server(httpServer, {
    cors: {
      origin: corsOrigin,
      methods: ['GET', 'POST'],
    },
  });

  const roomManager = new RoomManager(security, {
    emitRoomUpdate: (code, state) => io.to(code).emit(SOCKET_EVENTS.ROOM_UPDATE, state),
    emitCountdown: (code, value) => io.to(code).emit(SOCKET_EVENTS.GAME_COUNTDOWN, { value }),
    emitGameState: (code, snap) => io.to(code).emit(SOCKET_EVENTS.GAME_STATE, snap),
    emitRoundResult: (code, result) => io.to(code).emit(SOCKET_EVENTS.ROUND_RESULT, result),
    emitTournamentResult: (code, result) => io.to(code).emit(SOCKET_EVENTS.TOURNAMENT_RESULT, result),
    emitRoomClosed: (code, reason) => io.to(code).emit(SOCKET_EVENTS.ROOM_CLOSE, { reason }),
  });

  const socketToRoom = new Map<string, string>();

  io.on('connection', (socket) => {
    // 1. Cipta bilik baharu oleh Paparan Utama
    socket.on(SOCKET_EVENTS.ROOM_CREATE, (_payload: unknown, ack?: (res: unknown) => void) => {
      if (!security.checkRateLimit(`${socket.id}:create`, 5)) {
        ack?.({ ok: false, error: 'Terlalu banyak permintaan.' });
        return;
      }
      const { room, displayToken } = roomManager.createRoom(socket.id);
      socket.join(room.roomCode);
      socketToRoom.set(socket.id, room.roomCode);
      ack?.({ ok: true, roomCode: room.roomCode, displayToken, state: room.getPublicState() });
    });

    // 2. Sambung semula Paparan Utama jika terputus
    socket.on(
      SOCKET_EVENTS.DISPLAY_ATTACH,
      (payload: { roomCode: string; displayToken: string }, ack?: (res: unknown) => void) => {
        const room = roomManager.getRoom(payload?.roomCode);
        if (!room || room.displayToken !== payload?.displayToken) {
          ack?.({ ok: false, error: 'Kod bilik atau token paparan tidak sah.' });
          return;
        }
        room.displaySocketId = socket.id;
        room.paused = false;
        socket.join(room.roomCode);
        socketToRoom.set(socket.id, room.roomCode);
        room.broadcastRoom();
        ack?.({ ok: true, state: room.getPublicState() });
      }
    );

    // 3. Telefon menyertai bilik melalui Kod Bilik atau imbasan QR
    socket.on(
      SOCKET_EVENTS.ROOM_JOIN,
      (payload: { roomCode: string; playerName: string }, ack?: (res: unknown) => void) => {
        if (!security.checkRateLimit(`${socket.id}:join`, 10)) {
          ack?.({ ok: false, error: 'Terlalu banyak cubaan menyertai.' });
          return;
        }
        const res = roomManager.joinPlayerToRoom(payload?.roomCode, socket.id, payload?.playerName || '');
        if (!res.ok || !res.room || !res.player) {
          ack?.({ ok: false, error: res.error || 'Kod bilik tidak sah' });
          return;
        }
        socket.join(res.room.roomCode);
        socketToRoom.set(socket.id, res.room.roomCode);
        ack?.({
          ok: true,
          roomCode: res.room.roomCode,
          playerId: res.player.id,
          slot: res.player.slot,
          isGameMaster: res.player.isGameMaster,
          gmToken: res.player.gmToken,
          reconnectToken: res.player.reconnectToken,
          state: res.room.getPublicState(),
        });
      }
    );

    // 4. Sistem Pairing Alternatif (Telefon jana kod sementara -> Paparan imbas)
    socket.on(
      SOCKET_EVENTS.PAIRING_CREATE,
      (payload: { playerName: string }, ack?: (res: unknown) => void) => {
        const pCode = security.generatePairingCode();
        roomManager.pairingCodes.set(pCode, {
          controllerSocketId: socket.id,
          playerName: security.sanitizePlayerName(payload?.playerName || 'Pemain 1', 'Pemain 1'),
          createdAt: Date.now(),
        });
        ack?.({ ok: true, pairingCode: pCode });
      }
    );

    socket.on(
      SOCKET_EVENTS.PAIRING_CLAIM,
      (payload: { pairingCode: string }, ack?: (res: unknown) => void) => {
        const code = String(payload?.pairingCode || '').trim().toUpperCase();
        const pending = roomManager.pairingCodes.get(code);
        if (!pending) {
          ack?.({ ok: false, error: 'Kod pairing sementara tidak sah atau tamat tempoh.' });
          return;
        }
        roomManager.pairingCodes.delete(code);
        const { room, displayToken } = roomManager.createRoom(socket.id);
        socket.join(room.roomCode);
        socketToRoom.set(socket.id, room.roomCode);

        const joinRes = roomManager.joinPlayerToRoom(
          room.roomCode,
          pending.controllerSocketId,
          pending.playerName
        );
        const ctrlSocket = io.sockets.sockets.get(pending.controllerSocketId);
        if (ctrlSocket && joinRes.ok && joinRes.player) {
          ctrlSocket.join(room.roomCode);
          socketToRoom.set(ctrlSocket.id, room.roomCode);
          ctrlSocket.emit(SOCKET_EVENTS.PLAYER_JOIN, {
            roomCode: room.roomCode,
            playerId: joinRes.player.id,
            slot: joinRes.player.slot,
            isGameMaster: joinRes.player.isGameMaster,
            gmToken: joinRes.player.gmToken,
            reconnectToken: joinRes.player.reconnectToken,
            state: room.getPublicState(),
          });
        }
        ack?.({ ok: true, roomCode: room.roomCode, displayToken, state: room.getPublicState() });
      }
    );

    // 5. Reconnection menggunakan reconnect token
    socket.on(
      SOCKET_EVENTS.PLAYER_RECONNECT,
      (payload: { roomCode: string; reconnectToken: string }, ack?: (res: unknown) => void) => {
        const res = roomManager.reconnectPlayer(payload?.roomCode, payload?.reconnectToken, socket.id);
        if (!res.ok || !res.room || !res.player) {
          ack?.({ ok: false, error: res.error });
          return;
        }
        socket.join(res.room.roomCode);
        socketToRoom.set(socket.id, res.room.roomCode);
        ack?.({
          ok: true,
          roomCode: res.room.roomCode,
          playerId: res.player.id,
          slot: res.player.slot,
          isGameMaster: res.player.isGameMaster,
          gmToken: res.player.gmToken,
          reconnectToken: res.player.reconnectToken,
          state: res.room.getPublicState(),
        });
      }
    );

    // 6. Status Kesediaan & Penyesuaian Watak
    socket.on(SOCKET_EVENTS.PLAYER_READY, (payload: { ready: boolean }) => {
      const code = socketToRoom.get(socket.id);
      if (!code) return;
      const room = roomManager.getRoom(code);
      const p = room?.players.findBySocket(socket.id);
      if (!room || !p) return;
      p.ready = Boolean(payload?.ready);
      room.touch();
      room.broadcastRoom();
    });

    socket.on(
      SOCKET_EVENTS.PLAYER_CUSTOMIZE,
      (payload: { characterId: CharacterId; outfitId: OutfitId; name?: string }) => {
        const code = socketToRoom.get(socket.id);
        if (!code) return;
        const room = roomManager.getRoom(code);
        const p = room?.players.findBySocket(socket.id);
        if (!room || !p) return;
        const cleanName = payload?.name ? security.sanitizePlayerName(payload.name, p.name) : undefined;
        room.players.updateCustomize(p.id, payload.characterId, payload.outfitId, cleanName);
        room.broadcastRoom();
      }
    );

    // 7. Input Controller Telefon (disahkan julat [-1, 1] & rate limit 45/s)
    socket.on(SOCKET_EVENTS.PLAYER_INPUT, (rawInput: unknown) => {
      if (!security.checkRateLimit(`${socket.id}:input`, 45)) return;
      const code = socketToRoom.get(socket.id);
      if (!code) return;
      const room = roomManager.getRoom(code);
      const p = room?.players.findBySocket(socket.id);
      if (!room || !p) return;
      const valid = security.validateInput(rawInput, p.lastSequence);
      if (!valid) return;
      room.handlePlayerInput(socket.id, valid);
    });

    // 8. Arahan Game Master (disahkan melalui gmToken / sesi paparan)
    socket.on(
      SOCKET_EVENTS.MASTER_COMMAND,
      (payload: { command: MasterCommandPayload; gmToken?: string }, ack?: (res: unknown) => void) => {
        const code = socketToRoom.get(socket.id);
        if (!code) {
          ack?.({ ok: false, error: 'Bilik tidak aktif.' });
          return;
        }
        const room = roomManager.getRoom(code);
        if (!room) {
          ack?.({ ok: false, error: 'Bilik tidak dijumpai.' });
          return;
        }
        const result = room.handleMasterCommand(socket.id, payload.command, payload.gmToken);
        if (payload.command.type === 'close_room' && result.ok) {
          roomManager.rooms.delete(code);
        }
        ack?.(result);
      }
    );

    // Alias event khusus Seksyen 23 (settings:update, game:select, game:start, game:pause, game:resume)
    socket.on(SOCKET_EVENTS.SETTINGS_UPDATE, (payload: { patch: Partial<RoomSettings>; gmToken?: string }, ack?: (res: unknown) => void) => {
      const code = socketToRoom.get(socket.id);
      const room = code ? roomManager.getRoom(code) : undefined;
      if (!room) { ack?.({ ok: false }); return; }
      ack?.(room.handleMasterCommand(socket.id, { type: 'update_settings', patch: payload.patch }, payload.gmToken));
    });

    socket.on(SOCKET_EVENTS.GAME_SELECT, (payload: { gameId: PlayableMiniGameId; gmToken?: string }, ack?: (res: unknown) => void) => {
      const code = socketToRoom.get(socket.id);
      const room = code ? roomManager.getRoom(code) : undefined;
      if (!room) { ack?.({ ok: false }); return; }
      ack?.(room.handleMasterCommand(socket.id, { type: 'select_game', gameId: payload.gameId }, payload.gmToken));
    });

    socket.on(SOCKET_EVENTS.GAME_START, (payload: { gmToken?: string }, ack?: (res: unknown) => void) => {
      const code = socketToRoom.get(socket.id);
      const room = code ? roomManager.getRoom(code) : undefined;
      if (!room) { ack?.({ ok: false }); return; }
      ack?.(room.handleMasterCommand(socket.id, { type: 'start_game' }, payload?.gmToken));
    });

    socket.on(SOCKET_EVENTS.GAME_PAUSE, (payload: { gmToken?: string }) => {
      const code = socketToRoom.get(socket.id);
      const room = code ? roomManager.getRoom(code) : undefined;
      room?.handleMasterCommand(socket.id, { type: 'pause_game' }, payload?.gmToken);
    });

    socket.on(SOCKET_EVENTS.GAME_RESUME, (payload: { gmToken?: string }) => {
      const code = socketToRoom.get(socket.id);
      const room = code ? roomManager.getRoom(code) : undefined;
      room?.handleMasterCommand(socket.id, { type: 'resume_game' }, payload?.gmToken);
    });

    // 9. Heartbeat & Pengukuran Ping
    socket.on(SOCKET_EVENTS.PING_CHECK, (sentTs: number, ack?: (ts: number) => void) => {
      ack?.(sentTs);
    });

    socket.on('player:ping_report', (pingMs: number) => {
      const code = socketToRoom.get(socket.id);
      const room = code ? roomManager.getRoom(code) : undefined;
      const p = room?.players.findBySocket(socket.id);
      if (p && Number.isFinite(pingMs)) {
        p.pingMs = Math.max(0, Math.min(999, Math.round(pingMs)));
      }
    });

    // 10. Keluar bilik & Putus sambungan
    socket.on(SOCKET_EVENTS.ROOM_LEAVE, () => {
      const code = socketToRoom.get(socket.id);
      if (!code) return;
      const room = roomManager.getRoom(code);
      const p = room?.players.findBySocket(socket.id);
      if (room && p) {
        room.players.removeHuman(p.id);
        room.broadcastRoom();
      }
      socket.leave(code);
      socketToRoom.delete(socket.id);
    });

    socket.on('disconnect', () => {
      roomManager.handleSocketDisconnect(socket.id);
      socketToRoom.delete(socket.id);
    });
  });

  return new Promise((resolve) => {
    httpServer.listen(listenPort, () => {
      const addr = httpServer.address();
      const actualPort = typeof addr === 'object' && addr ? addr.port : listenPort;
      resolve({
        httpServer,
        io,
        roomManager,
        port: actualPort,
        close: async () => {
          roomManager.dispose();
          await new Promise<void>((done) => io.close(() => done()));
        },
      });
    });
  });
}

// Auto-jalan apabila dilancarkan terus melalui `npm run server`
const isDirectEntry =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  process.argv[1].replace(/\\/g, '/').endsWith('apps/server/src/index.ts');

if (isDirectEntry) {
  void createKampungRiuhServer().then(({ port }) => {
    console.log(`[Kampung Riuh! Server] Authoritative server running on port ${port}`);
  });
}
