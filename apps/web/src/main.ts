import './styles/main.css';
import type { RoomPublicState } from '../../../packages/shared/src/index';
import { KampungPhaserHost } from './scenes/KampungPhaserGame';
import { SharedDisplayUI } from './display/SharedDisplayUI';
import { SmartphoneController } from './controller/SmartphoneController';
import { GameClient } from './networking/GameClient';
import { ChiptuneAudioEngine } from './audio/ChiptuneAudioEngine';
import { PWAHelper } from './pwa/PWAHelper';
import { QRScannerHelper } from './components/QRScannerModal';

class KampungRiuhApp {
  private phaserHost: KampungPhaserHost | null = null;
  private displayUI!: SharedDisplayUI;
  private controller!: SmartphoneController;
  private client!: GameClient;
  private audio = new ChiptuneAudioEngine();
  private pwa!: PWAHelper;
  private qrScanner = new QRScannerHelper();

  private deviceRole: 'home' | 'display' | 'controller' = 'home';
  private soloKeys = new Set<string>();
  private soloSeq = 1;
  private soloInputTimer: number | null = null;

  public start(): void {
    const uiOverlay = document.getElementById('ui-overlay') as HTMLElement;

    this.phaserHost = new KampungPhaserHost('phaser-container', (sfxType) => {
      if (this.deviceRole !== 'controller') this.audio.playSfx(sfxType);
    });

    this.pwa = new PWAHelper();

    this.client = new GameClient({
      onRoomUpdate: (state) => this.handleRoomUpdate(state),
      onGameState: (snap) => {
        if (this.deviceRole !== 'controller') {
          this.phaserHost?.renderGameSnapshot(snap);
          this.displayUI.updateHudFromSnapshot(snap);
        }
      },
      onCountdown: (val) => {
        if (this.deviceRole !== 'controller') {
          this.audio.playSfx(val > 0 ? 'countdown' : 'start');
        }
      },
      onRoundResult: () => {
        if (this.deviceRole !== 'controller') this.audio.playSfx('victory');
      },
      onTournamentResult: () => {
        if (this.deviceRole !== 'controller') this.audio.playSfx('victory');
      },
      onRoomClosed: (reason) => {
        this.deviceRole = 'home';
        this.controller.destroy();
        this.phaserHost?.showBackdrop();
        this.displayUI.renderHome(reason);
      },
      onPingUpdate: (ms, label) => {
        if (this.deviceRole === 'controller') {
          this.controller.updatePing(ms, label);
        }
      },
      onConnectionLost: () => {
        if (this.deviceRole === 'controller') {
          this.controller.resetAllInputs();
          this.controller.updatePing(999, 'Sambungan Terputus — Menyambung semula...');
        }
      },
      onReconnected: () => {
        if (this.deviceRole === 'controller') {
          this.controller.updatePing(this.client.pingMs, 'Sambungan dipulihkan!');
        }
      },
      onPairingJoined: (data) => {
        this.enterControllerMode(uiOverlay, data.slot, 'Pemain 1', data.isGameMaster, data.state);
      },
    });

    this.controller = new SmartphoneController({
      onSendInput: (input) => this.client.sendInput(input),
      onMasterCommand: (cmd) => {
        void this.client.sendMasterCommand(cmd);
      },
      onToggleReady: (ready) => this.client.setReady(ready),
      onCustomize: (charId, outfitId) => this.client.updateCustomize(charId, outfitId),
      onToggleFullscreen: () => void this.pwa.toggleFullscreen(),
      onRequestLandscape: () => this.pwa.requestLandscape(),
      onLeaveRoom: () => {
        this.client.leaveRoom();
        this.controller.destroy();
        this.deviceRole = 'home';
        this.audio.isControllerDevice = false;
        this.phaserHost?.showBackdrop();
        this.displayUI.renderHome();
      },
      onPlayClick: () => this.audio.playSfx('button'),
    });

    this.displayUI = new SharedDisplayUI(uiOverlay, {
      onCreateRoom: async () => {
        this.audio.unlock();
        this.audio.startMalaysianChiptuneBGM();
        const res = await this.client.createOnlineRoom();
        if (res.ok && res.state) {
          this.deviceRole = 'display';
          this.displayUI.renderRoomState(res.state, false);
        } else {
          this.displayUI.renderHome(res.error || 'Gagal mencipta bilik.');
        }
      },
      onStartSoloOffline: () => {
        this.audio.unlock();
        this.audio.startMalaysianChiptuneBGM();
        this.deviceRole = 'display';
        const st = this.client.startOfflineSingleDeviceSession('Pemain 1', 3);
        this.displayUI.renderRoomState(st, true);
        this.startSoloKeyboardLoop();
      },
      onJoinManualCode: async (code, playerName) => {
        this.audio.unlock();
        const res = await this.client.joinRoomAsController(code, playerName);
        if (res.ok && res.slot && res.state) {
          this.enterControllerMode(uiOverlay, res.slot, playerName, this.client.isGameMaster, res.state);
        } else {
          this.displayUI.showJoinError(res.error || 'Kod bilik tidak sah');
        }
      },
      onStartQRScan: (vid, onCode, onErr) => {
        void this.qrScanner.startScanning(vid, onCode, onErr);
      },
      onStopQRScan: () => this.qrScanner.stop(),
      onCreatePairingCode: (name) => this.client.createTemporaryPairingCode(name),
      onClaimPairingCode: async (pairingCode) => {
        const res = await this.client.claimTemporaryPairingCode(pairingCode);
        if (res.ok && res.state) {
          this.deviceRole = 'display';
          this.displayUI.renderRoomState(res.state, false);
        }
      },
      onMasterCommand: (cmd) => this.client.sendMasterCommand(cmd),
      onToggleFullscreen: () => void this.pwa.toggleFullscreen(),
      onInstallPWA: () => this.pwa.triggerInstall(),
      onUpdateDeviceSettings: (opts) => {
        this.audio.setVolumes(opts.musicVol, opts.sfxVol);
        this.controller.applyDevicePreferences(opts.joySensitivity, opts.vibration);
        this.phaserHost?.setReducedMotion(opts.reducedMotion);
        document.body.classList.toggle('colorblind-mode', opts.colorblind);
      },
      onLeaveToHome: () => {
        this.stopSoloKeyboardLoop();
        this.client.leaveRoom();
        this.deviceRole = 'home';
        this.phaserHost?.showBackdrop();
        this.displayUI.renderHome();
      },
    });

    // Sokong pautan imbasan QR terus (contoh: #/join/KMPG24)
    const hashJoin = window.location.hash.match(/join\/([A-Z0-9]{6})/i);
    if (hashJoin) {
      this.displayUI.openJoinModal(hashJoin[1].toUpperCase());
    }

    this.bindSoloKeyboard();
  }

  private enterControllerMode(
    uiOverlay: HTMLElement,
    slot: 1 | 2 | 3 | 4,
    name: string,
    isGM: boolean,
    state: RoomPublicState
  ): void {
    this.deviceRole = 'controller';
    this.audio.isControllerDevice = true;
    this.audio.stopBGM();
    this.audio.playSfx('join');
    // Telefon pintar tidak perlu merender dunia Phaser untuk menjimatkan bateri (Seksyen 4)
    const phaserEl = document.getElementById('phaser-container');
    if (phaserEl) phaserEl.style.display = 'none';
    this.controller.mount(uiOverlay, { slot, name, isGameMaster: isGM, state });
  }

  private handleRoomUpdate(state: RoomPublicState): void {
    if (this.deviceRole === 'controller') {
      this.controller.updateRoomState(state);
      return;
    }
    const phaserEl = document.getElementById('phaser-container');
    if (phaserEl) phaserEl.style.display = 'block';
    this.deviceRole = 'display';
    if (state.flowState === 'LOBI' || state.flowState === 'KEPUTUSAN_AKHIR') {
      this.phaserHost?.showBackdrop();
    }
    this.displayUI.renderRoomState(state, this.client.isOfflineLocalMode);
  }

  private bindSoloKeyboard(): void {
    window.addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      this.soloKeys.add(e.code);
    });
    window.addEventListener('keyup', (e) => {
      this.soloKeys.delete(e.code);
    });
    window.addEventListener('blur', () => this.soloKeys.clear());
  }

  private startSoloKeyboardLoop(): void {
    this.stopSoloKeyboardLoop();
    this.soloInputTimer = window.setInterval(() => {
      if (!this.client.isOfflineLocalMode) return;
      let x = 0;
      let y = 0;
      if (this.soloKeys.has('KeyA') || this.soloKeys.has('ArrowLeft')) x -= 1;
      if (this.soloKeys.has('KeyD') || this.soloKeys.has('ArrowRight')) x += 1;
      if (this.soloKeys.has('KeyW') || this.soloKeys.has('ArrowUp')) y -= 1;
      if (this.soloKeys.has('KeyS') || this.soloKeys.has('ArrowDown')) y += 1;
      const actionA = this.soloKeys.has('Space') || this.soloKeys.has('KeyZ') || this.soloKeys.has('KeyJ');
      const actionB = this.soloKeys.has('ShiftLeft') || this.soloKeys.has('ShiftRight') || this.soloKeys.has('KeyX') || this.soloKeys.has('KeyK');
      this.soloSeq++;
      this.client.sendInput({ sequence: this.soloSeq, x, y, actionA, actionB });
    }, 33);
  }

  private stopSoloKeyboardLoop(): void {
    if (this.soloInputTimer) {
      window.clearInterval(this.soloInputTimer);
      this.soloInputTimer = null;
    }
  }
}

const app = new KampungRiuhApp();
app.start();
