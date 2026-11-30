import type { PlayableMiniGameId } from '../../shared/src/index';
import type { MiniGame } from './MiniGameInterface';
import { AyamLepasGame } from './minigames/AyamLepasGame';
import { JanganJatuhGame } from './minigames/JanganJatuhGame';
import { BomBertaburanGame } from './minigames/BomBertaburanGame';
import { LumbaBalikKampungGame } from './minigames/LumbaBalikKampungGame';
import { TempurTinGame } from './minigames/TempurTinGame';
import { JanganPandangBelakangGame } from './minigames/JanganPandangBelakangGame';

type MiniGameFactory = () => MiniGame;

// Game Registry modular supaya mini-game baharu boleh ditambah tanpa mengubah sistem utama (Seksyen 19 & 30)
export class MiniGameRegistry {
  private factories = new Map<PlayableMiniGameId, MiniGameFactory>();

  constructor() {
    this.register('ayam-lepas', () => new AyamLepasGame());
    this.register('jangan-jatuh', () => new JanganJatuhGame());
    this.register('bom-bertaburan', () => new BomBertaburanGame());
    this.register('lumba-balik-kampung', () => new LumbaBalikKampungGame());
    this.register('tempur-tin', () => new TempurTinGame());
    this.register('jangan-pandang-belakang', () => new JanganPandangBelakangGame());
  }

  public register(id: PlayableMiniGameId, factory: MiniGameFactory): void {
    this.factories.set(id, factory);
  }

  public create(id: PlayableMiniGameId): MiniGame {
    const fn = this.factories.get(id);
    if (!fn) throw new Error(`Mini-game '${id}' belum didaftarkan.`);
    return fn();
  }

  public listIds(): PlayableMiniGameId[] {
    return Array.from(this.factories.keys());
  }
}

export const defaultMiniGameRegistry = new MiniGameRegistry();
