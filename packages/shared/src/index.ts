// Pakej jenis & konstanta dikongsi untuk Kampung Riuh! (Paparan Utama, Controller Telefon & Pelayan)

export const ARENA_WIDTH = 960;
export const ARENA_HEIGHT = 540;

export type PlayerSlot = 1 | 2 | 3 | 4;

export interface PlayerSlotTheme {
  slot: PlayerSlot;
  code: 'P1' | 'P2' | 'P3' | 'P4';
  colorName: string;
  hex: string;
  darkHex: string;
  textHex: string;
  pattern: 'circle' | 'triangle' | 'diamond' | 'square';
}

export const PLAYER_SLOT_THEMES: Record<PlayerSlot, PlayerSlotTheme> = {
  1: { slot: 1, code: 'P1', colorName: 'Merah', hex: '#E74C3C', darkHex: '#96281B', textHex: '#FFFFFF', pattern: 'circle' },
  2: { slot: 2, code: 'P2', colorName: 'Biru', hex: '#3498DB', darkHex: '#1F618D', textHex: '#FFFFFF', pattern: 'triangle' },
  3: { slot: 3, code: 'P3', colorName: 'Kuning', hex: '#F1C40F', darkHex: '#9A7D0A', textHex: '#1A1C2C', pattern: 'diamond' },
  4: { slot: 4, code: 'P4', colorName: 'Hijau', hex: '#2ECC71', darkHex: '#1E8449', textHex: '#102418', pattern: 'square' },
};

export type CharacterId = 'amir' | 'meiling' | 'arjun' | 'alex';

export type OutfitId =
  | 'baju_melayu'
  | 'baju_kurung'
  | 'baju_batik'
  | 'tshirt_kasual'
  | 'pakaian_sukan'
  | 'tradisional_cina'
  | 'tradisional_india'
  | 'kasual_moden';

export interface CharacterMeta {
  id: CharacterId;
  name: string;
  skinTone: string;
  hairColor: string;
  defaultOutfit: OutfitId;
}

export const CHARACTERS: CharacterMeta[] = [
  { id: 'amir', name: 'Amir', skinTone: '#DDA67C', hairColor: '#1E1A18', defaultOutfit: 'baju_melayu' },
  { id: 'meiling', name: 'Mei Ling', skinTone: '#F4C9A8', hairColor: '#1B1A24', defaultOutfit: 'tradisional_cina' },
  { id: 'arjun', name: 'Arjun', skinTone: '#BA7E55', hairColor: '#171516', defaultOutfit: 'tradisional_india' },
  { id: 'alex', name: 'Alex', skinTone: '#E8B994', hairColor: '#3C281E', defaultOutfit: 'baju_batik' },
];

export const OUTFITS: Array<{ id: OutfitId; label: string }> = [
  { id: 'baju_melayu', label: 'Baju Melayu' },
  { id: 'baju_kurung', label: 'Baju Kurung' },
  { id: 'baju_batik', label: 'Baju Batik' },
  { id: 'tshirt_kasual', label: 'T-shirt Kasual' },
  { id: 'pakaian_sukan', label: 'Pakaian Sukan' },
  { id: 'tradisional_cina', label: 'Pakaian Tradisional Cina' },
  { id: 'tradisional_india', label: 'Pakaian Tradisional India' },
  { id: 'kasual_moden', label: 'Pakaian Kasual Moden' },
];

export type PlayableMiniGameId =
  | 'ayam-lepas'
  | 'jangan-jatuh'
  | 'bom-bertaburan'
  | 'lumba-balik-kampung'
  | 'tempur-tin'
  | 'jangan-pandang-belakang';

export type MiniGameId =
  | PlayableMiniGameId
  | 'lumba-pelepah-kelapa'
  | 'baling-selipar'
  | 'tarik-tali'
  | 'kejar-kejar'
  | 'galah-panjang'
  | 'lari-dalam-guni'
  | 'pancing-ikan'
  | 'rebut-durian'
  | 'lumba-basikal'
  | 'bola-sepak-kampung'
  | 'polis-dan-pencuri'
  | 'sorok-sorok';

export interface MiniGameDescriptor {
  id: MiniGameId;
  name: string;
  subtitle: string;
  available: boolean;
  defaultDurationSec: number;
  objective: string;
  buttonALabel: string;
  buttonBLabel: string;
  lighting: 'pagi' | 'petang' | 'malam';
  mapOptions: string[];
}

export const PLAYABLE_MINIGAMES: MiniGameDescriptor[] = [
  {
    id: 'ayam-lepas',
    name: 'Ayam Lepas!',
    subtitle: 'Rebut Ayam Kampung',
    available: true,
    defaultDurationSec: 90,
    objective: 'Tangkap ayam di halaman dan bawa masuk ke reban warna anda! Ayam biasa = 1 mata, Ayam Emas = 3 mata.',
    buttonALabel: 'TANGKAP / LEPAS',
    buttonBLabel: 'PECUT',
    lighting: 'pagi',
    mapOptions: ['Halaman Kampung', 'Laman Kenduri'],
  },
  {
    id: 'jangan-jatuh',
    name: 'Jangan Jatuh!',
    subtitle: 'Lantai Runtuh 2.5D',
    available: true,
    defaultDurationSec: 75,
    objective: 'Bertahan di atas jubin kayu yang semakin retak dan runtuh! Lompat melintasi lubang untuk jadi peserta terakhir.',
    buttonALabel: 'LOMPAT',
    buttonBLabel: 'PECUT',
    lighting: 'petang',
    mapOptions: ['Pelantar Kolam', 'Jeti Sungai'],
  },
  {
    id: 'bom-bertaburan',
    name: 'Bom Bertaburan!',
    subtitle: 'Mengelak Bom Pesta',
    available: true,
    defaultDurationSec: 75,
    objective: 'Elak bom kartun yang gugur di padang pesta! Perhatikan bayang amaran. Anda ada 3 nyawa untuk bertahan.',
    buttonALabel: 'LOMPAT / ELAK',
    buttonBLabel: 'PECUT',
    lighting: 'petang',
    mapOptions: ['Padang Pesta', 'Dataran Kampung'],
  },
  {
    id: 'lumba-balik-kampung',
    name: 'Lumba Balik Kampung',
    subtitle: 'Lumba Kereta Kampung',
    available: true,
    defaultDurationSec: 120,
    objective: 'Pandu kereta kompak kampung melalui jalan tar, tanah, jambatan & lopak air! Tamatkan 3 lap dahulu untuk menang.',
    buttonALabel: 'PECUT (GAS)',
    buttonBLabel: 'BREK / UNDUR',
    lighting: 'pagi',
    mapOptions: ['Litar Sawah Padi', 'Litar Jambatan'],
  },
  {
    id: 'tempur-tin',
    name: 'Tempur Tin!',
    subtitle: 'Arena Kereta Kebal Mainan',
    available: true,
    defaultDurationSec: 90,
    objective: 'Tembak peluru kartun ke arah kereta kebal lawan, pecahkan kotak kayu & kumpul power-up. Bertahan hingga akhir!',
    buttonALabel: 'TEMBAK',
    buttonBLabel: 'PERISAI',
    lighting: 'petang',
    mapOptions: ['Gudang Kayu', 'Kubu Bata'],
  },
  {
    id: 'jangan-pandang-belakang',
    name: 'Jangan Pandang Belakang!',
    subtitle: 'Mengelak Hantu Kampung',
    available: true,
    defaultDurationSec: 75,
    objective: 'Lari daripada hantu kartun di kampung waktu malam! Guna lampu suluh untuk perlahankan hantu dan jaga stamina anda.',
    buttonALabel: 'PECUT',
    buttonBLabel: 'LAMPU SULUH',
    lighting: 'malam',
    mapOptions: ['Lorong Kebun Pisang', 'Pondok Lama'],
  },
];

export const UPCOMING_MINIGAMES: MiniGameDescriptor[] = [
  { id: 'lumba-pelepah-kelapa', name: 'Lumba Pelepah Kelapa', subtitle: 'Akan Datang', available: false, defaultDurationSec: 60, objective: 'Tarik upih bersama rakan.', buttonALabel: 'TARIK', buttonBLabel: 'PECUT', lighting: 'petang', mapOptions: ['Padang'] },
  { id: 'baling-selipar', name: 'Baling Selipar', subtitle: 'Akan Datang', available: false, defaultDurationSec: 60, objective: 'Jatuhkan menara selipar.', buttonALabel: 'BALING', buttonBLabel: 'ELAK', lighting: 'petang', mapOptions: ['Padang'] },
  { id: 'tarik-tali', name: 'Tarik Tali', subtitle: 'Akan Datang', available: false, defaultDurationSec: 45, objective: 'Tarik pasukan lawan.', buttonALabel: 'TARIK', buttonBLabel: 'KUAT', lighting: 'pagi', mapOptions: ['Padang'] },
  { id: 'kejar-kejar', name: 'Kejar-Kejar', subtitle: 'Akan Datang', available: false, defaultDurationSec: 60, objective: 'Elak daripada jadi pengejar.', buttonALabel: 'PECUT', buttonBLabel: 'LOMPAT', lighting: 'petang', mapOptions: ['Kampung'] },
  { id: 'galah-panjang', name: 'Galah Panjang', subtitle: 'Akan Datang', available: false, defaultDurationSec: 75, objective: 'Lepasi garisan pertahanan.', buttonALabel: 'PECUT', buttonBLabel: 'TIPU', lighting: 'petang', mapOptions: ['Gelanggang'] },
  { id: 'lari-dalam-guni', name: 'Lari Dalam Guni', subtitle: 'Akan Datang', available: false, defaultDurationSec: 60, objective: 'Lompat ikut rentak hingga penamat.', buttonALabel: 'LOMPAT', buttonBLabel: 'IMBANG', lighting: 'pagi', mapOptions: ['Padang'] },
  { id: 'pancing-ikan', name: 'Pancing Ikan', subtitle: 'Akan Datang', available: false, defaultDurationSec: 75, objective: 'Tarik ikan terbesar dari sungai.', buttonALabel: 'SENTAP', buttonBLabel: 'GULUNG', lighting: 'pagi', mapOptions: ['Sungai'] },
  { id: 'rebut-durian', name: 'Rebut Durian', subtitle: 'Akan Datang', available: false, defaultDurationSec: 60, objective: 'Kutip durian gugur tanpa terkena duri.', buttonALabel: 'KUTIP', buttonBLabel: 'PECUT', lighting: 'petang', mapOptions: ['Dusun'] },
  { id: 'lumba-basikal', name: 'Lumba Basikal', subtitle: 'Akan Datang', available: false, defaultDurationSec: 90, objective: 'Kayuh basikal tua merentasi kampung.', buttonALabel: 'KAYUH', buttonBLabel: 'LOCENG', lighting: 'pagi', mapOptions: ['Jalan'] },
  { id: 'bola-sepak-kampung', name: 'Bola Sepak Kampung', subtitle: 'Akan Datang', available: false, defaultDurationSec: 90, objective: 'Jaringkan gol di padang kampung.', buttonALabel: 'SEPAK', buttonBLabel: 'PECUT', lighting: 'petang', mapOptions: ['Padang'] },
  { id: 'polis-dan-pencuri', name: 'Polis dan Pencuri', subtitle: 'Akan Datang', available: false, defaultDurationSec: 75, objective: 'Tangkap atau bebaskan rakan.', buttonALabel: 'TANGKAP', buttonBLabel: 'PECUT', lighting: 'petang', mapOptions: ['Kampung'] },
  { id: 'sorok-sorok', name: 'Sorok-Sorok', subtitle: 'Akan Datang', available: false, defaultDurationSec: 75, objective: 'Menyorok daripada pencari.', buttonALabel: 'SOROK', buttonBLabel: 'LARI', lighting: 'petang', mapOptions: ['Kampung'] },
];

export const ALL_MINIGAMES: MiniGameDescriptor[] = [...PLAYABLE_MINIGAMES, ...UPCOMING_MINIGAMES];

export type AIDifficulty = 'mudah' | 'sederhana' | 'sukar';
export type CompetitionMode = 'permainan_pantas' | 'pesta_kampung' | 'latihan_solo';

export type RoomFlowState =
  | 'BOOT'
  | 'MENU_UTAMA'
  | 'CIPTA_BILIK'
  | 'SAMBUNG_CONTROLLER'
  | 'LOBI'
  | 'PEMILIHAN_PERMAINAN'
  | 'ARAHAN_PERMAINAN'
  | 'KIRAAN_MUNDUR'
  | 'PERMAINAN'
  | 'KEPUTUSAN_PUSINGAN'
  | 'KEPUTUSAN_AKHIR';

export type RoomStatusText =
  | 'Menunggu Game Master'
  | 'Menunggu pemain'
  | 'Pemain bersambung'
  | 'Pemain terputus'
  | 'Semua pemain sudah bersedia'
  | 'Permainan sedang berlangsung'
  | 'Bilik penuh'
  | 'Kod bilik tidak sah';

export interface PlayerInputPayload {
  sequence: number;
  x: number; // -1..1
  y: number; // -1..1
  actionA: boolean;
  actionB: boolean;
}

export interface RoomSettings {
  mode: CompetitionMode;
  selectedGame: PlayableMiniGameId;
  aiCount: number; // 0..3
  aiDifficulty: AIDifficulty;
  totalRounds: 1 | 3 | 5 | 7;
  roundDurationSec: number;
  selectedMap: string;
  gmOperatorOnly: boolean;
  colorblindMode: boolean;
}

export interface ParticipantProfile {
  id: string;
  slot: PlayerSlot;
  name: string;
  isAI: boolean;
  isGameMaster: boolean;
  characterId: CharacterId;
  outfitId: OutfitId;
  ready: boolean;
  connected: boolean;
  pingMs: number;
  tournamentPoints: number;
  roundWins: number;
}

export interface RoomPublicState {
  roomCode: string;
  flowState: RoomFlowState;
  statusText: RoomStatusText;
  displayConnected: boolean;
  paused: boolean;
  currentRound: number;
  totalRounds: number;
  countdownValue: number;
  settings: RoomSettings;
  participants: ParticipantProfile[];
  gmMenuCursor: number;
  tieBreakerActive: boolean;
  lastRoundResult: RoundResult | null;
  tournamentResult: TournamentResult | null;
}

export type SpriteAnimName =
  | 'idle'
  | 'walk'
  | 'run'
  | 'jump'
  | 'catch'
  | 'hit'
  | 'fall'
  | 'win'
  | 'lose'
  | 'cheer';

export type FacingDir = 'down' | 'up' | 'left' | 'right';

export interface EntityActorSnapshot {
  id: string;
  slot: PlayerSlot;
  name: string;
  isAI: boolean;
  characterId: CharacterId;
  outfitId: OutfitId;
  x: number;
  y: number;
  zHeight: number; // Ketinggian 2.5D untuk lompat & bayang pendaratan
  angle: number;
  facing: FacingDir;
  anim: SpriteAnimName;
  score: number;
  lives: number;
  eliminated: boolean;
  invulnerable: boolean;
  shieldActive: boolean;
  carryingItem: boolean;
  stamina: number; // 0..100
  battery: number; // 0..100
  flashlightOn: boolean;
  lap: number;
  raceRank: number;
  sprintCooldown: number;
}

export interface MiniGameSnapshot {
  gameId: PlayableMiniGameId;
  timeRemainingSec: number;
  elapsedSec: number;
  actors: EntityActorSnapshot[];
  // Data dinamik khusus setiap mini-game
  chickens?: Array<{ id: string; x: number; y: number; golden: boolean; capturedBy: string | null; vx: number; vy: number }>;
  pens?: Array<{ slot: PlayerSlot; x: number; y: number; w: number; h: number }>;
  tiles?: Array<{ col: number; row: number; x: number; y: number; size: number; state: 0 | 1 | 2 | 3 | 4 }>;
  bombs?: Array<{ id: string; x: number; y: number; progress: number; radius: number; exploding: boolean }>;
  projectiles?: Array<{ id: string; ownerId: string; slot: PlayerSlot; x: number; y: number }>;
  blocks?: Array<{ id: string; x: number; y: number; w: number; h: number; kind: 'stone' | 'brick' | 'wood' | 'grass' | 'cone' | 'puddle' | 'house' | 'banana' | 'pondok' | 'lamp'; hp: number }>;
  powerups?: Array<{ id: string; x: number; y: number; kind: 'speed' | 'rapid' | 'heal' }>;
  ghosts?: Array<{ id: string; x: number; y: number; slowed: boolean; facing: FacingDir }>;
  checkpoints?: Array<{ index: number; x: number; y: number; r: number }>;
  events: Array<{ type: string; x?: number; y?: number; slot?: PlayerSlot }>;
}

export interface RoundRankingEntry {
  playerId: string;
  slot: PlayerSlot;
  name: string;
  isAI: boolean;
  rank: number;
  rawScore: number;
  metricLabel: string;
  pointsAwarded: number;
  totalPoints: number;
}

export interface RoundResult {
  roundNumber: number;
  gameId: PlayableMiniGameId;
  gameName: string;
  rankings: RoundRankingEntry[];
  isTieBreaker: boolean;
}

export interface TournamentResult {
  champion: RoundRankingEntry;
  standings: RoundRankingEntry[];
  totalRoundsPlayed: number;
}

export type MasterCommandPayload =
  | { type: 'menu_nav'; dx: number; dy: number }
  | { type: 'menu_confirm' }
  | { type: 'menu_back' }
  | { type: 'select_game'; gameId: PlayableMiniGameId }
  | { type: 'update_settings'; patch: Partial<RoomSettings> }
  | { type: 'start_game' }
  | { type: 'pause_game' }
  | { type: 'resume_game' }
  | { type: 'next_round' }
  | { type: 'restart_game' }
  | { type: 'return_lobby' }
  | { type: 'kick_player'; targetPlayerId: string }
  | { type: 'replace_disconnected_with_ai'; targetPlayerId: string }
  | { type: 'close_room' };

// Nama-nama event Socket.IO mengikut Seksyen 23
export const SOCKET_EVENTS = {
  ROOM_CREATE: 'room:create',
  ROOM_JOIN: 'room:join',
  ROOM_LEAVE: 'room:leave',
  ROOM_UPDATE: 'room:update',
  ROOM_CLOSE: 'room:close',
  DISPLAY_ATTACH: 'display:attach',
  PLAYER_JOIN: 'player:join',
  PLAYER_READY: 'player:ready',
  PLAYER_DISCONNECT: 'player:disconnect',
  PLAYER_RECONNECT: 'player:reconnect',
  PLAYER_INPUT: 'player:input',
  PLAYER_CUSTOMIZE: 'player:customize',
  MASTER_COMMAND: 'master:command',
  SETTINGS_UPDATE: 'settings:update',
  GAME_SELECT: 'game:select',
  GAME_START: 'game:start',
  GAME_COUNTDOWN: 'game:countdown',
  GAME_STATE: 'game:state',
  GAME_PAUSE: 'game:pause',
  GAME_RESUME: 'game:resume',
  GAME_END: 'game:end',
  ROUND_RESULT: 'round:result',
  TOURNAMENT_RESULT: 'tournament:result',
  PAIRING_CREATE: 'pairing:create',
  PAIRING_CLAIM: 'pairing:claim',
  PING_CHECK: 'ping:check',
} as const;

export function getDefaultTournamentPoints(participantCount: number, rank: number): number {
  const table4 = [10, 7, 4, 2];
  const table3 = [10, 7, 4];
  const table2 = [10, 7];
  const table1 = [10];
  const table =
    participantCount >= 4
      ? table4
      : participantCount === 3
        ? table3
        : participantCount === 2
          ? table2
          : table1;
  return table[Math.max(0, Math.min(table.length - 1, rank - 1))] ?? 0;
}
