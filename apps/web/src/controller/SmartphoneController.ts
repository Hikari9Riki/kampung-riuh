import {
  CHARACTERS,
  OUTFITS,
  PLAYABLE_MINIGAMES,
  PLAYER_SLOT_THEMES,
  type CharacterId,
  type MasterCommandPayload,
  type OutfitId,
  type PlayerInputPayload,
  type PlayerSlot,
  type RoomPublicState,
} from '../../../../packages/shared/src/index';

export interface ControllerCallbacks {
  onSendInput: (input: PlayerInputPayload) => void;
  onMasterCommand: (cmd: MasterCommandPayload) => void;
  onToggleReady: (ready: boolean) => void;
  onCustomize: (charId: CharacterId, outfitId: OutfitId) => void;
  onToggleFullscreen: () => void;
  onRequestLandscape: () => Promise<{ locked: boolean; message: string }>;
  onLeaveRoom: () => void;
  onPlayClick: () => void;
}

export class SmartphoneController {
  private container: HTMLElement | null = null;
  private slot: PlayerSlot = 1;
  private isGM = false;
  private playerName = 'Pemain';
  private isReady = false;
  private leftHanded = false;
  private vibrationEnabled = true;
  private sensitivity = 1.0;

  private joyX = 0;
  private joyY = 0;
  private actionA = false;
  private actionB = false;
  private sequence = 1;
  private activeJoyPointer: number | null = null;
  private activeBtnAPointer: number | null = null;
  private activeBtnBPointer: number | null = null;

  private sendInterval: number | null = null;
  private navRepeatCooldown = 0;
  private currentRoomState: RoomPublicState | null = null;

  constructor(private readonly callbacks: ControllerCallbacks) {
    this.leftHanded = localStorage.getItem('kr_lefthanded') === '1';
  }

  public mount(
    parent: HTMLElement,
    params: { slot: PlayerSlot; name: string; isGameMaster: boolean; state: RoomPublicState }
  ): void {
    this.slot = params.slot;
    this.playerName = params.name;
    this.isGM = params.isGameMaster;
    this.currentRoomState = params.state;
    this.isReady = false;

    const theme = PLAYER_SLOT_THEMES[this.slot];
    parent.innerHTML = `
      <div id="ctrl-root" class="controller-shell ${this.leftHanded ? 'left-handed' : ''}" style="--slot-hex:${theme.hex};--slot-dark:${theme.darkHex};--slot-text:${theme.textHex}">
        <!-- Amaran Orientasi Portrait -->
        <div id="ctrl-portrait-guard" class="portrait-guard hidden">
          <div class="portrait-card">
            <div style="font-size:46px">📱↻</div>
            <h3>Sila putarkan telefon anda untuk menggunakan alat kawalan.</h3>
            <button id="ctrl-btn-orient" class="pixel-btn primary">Tukar ke Landscape</button>
            <p id="ctrl-orient-msg" style="font-size:12px;margin-top:8px"></p>
          </div>
        </div>

        <!-- Bar Atas Controller -->
        <header class="ctrl-topbar">
          <div class="ctrl-identity">
            <span class="slot-pill">${theme.code}</span>
            <span class="ctrl-name">${this.playerName} ${this.isGM ? '👑 GM' : ''}</span>
            <span id="ctrl-ping" class="ctrl-ping">● Sambungan baik</span>
          </div>
          <div class="ctrl-top-actions">
            <button id="ctrl-flip" class="ctrl-mini-btn" title="Tukar Kedudukan Joystick">⇄ Kidal</button>
            <button id="ctrl-fs" class="ctrl-mini-btn" title="Skrin Penuh">⛶</button>
            <button id="ctrl-land" class="ctrl-mini-btn" title="Tukar Orientasi">↻</button>
            <button id="ctrl-leave" class="ctrl-mini-btn danger">Keluar</button>
          </div>
        </header>

        <!-- Badan Utama Gamepad (Landscape) -->
        <div class="ctrl-body">
          <!-- Bahagian Joystick Analog Maya -->
          <div class="ctrl-stick-zone">
            <div id="ctrl-joy-base" class="ctrl-joy-base">
              <div id="ctrl-joy-knob" class="ctrl-joy-knob"></div>
            </div>
          </div>

          <!-- Panel Tengah: Status, Watak, Sedia & Kawalan Game Master -->
          <div class="ctrl-center-panel">
            <div id="ctrl-mode-badge" class="ctrl-mode-badge">LOBI • ${params.state.roomCode}</div>
            <div id="ctrl-lobby-controls" class="ctrl-lobby-controls">
              <div class="ctrl-select-row">
                <select id="ctrl-char-sel">
                  ${CHARACTERS.map((c) => `<option value="${c.id}">${c.name}</option>`).join('')}
                </select>
                <select id="ctrl-outfit-sel">
                  ${OUTFITS.map((o) => `<option value="${o.id}">${o.label}</option>`).join('')}
                </select>
              </div>
              <button id="ctrl-ready-btn" class="pixel-btn primary">SEDIA BERMAIN ✓</button>
              ${
                this.isGM
                  ? `<button id="ctrl-gm-start" class="pixel-btn accent">MULA PERTANDINGAN ▶</button>`
                  : ''
              }
            </div>

            <div class="ctrl-pause-row">
              <button id="ctrl-pause-btn" class="ctrl-mini-btn">⏸ JEDA</button>
            </div>
          </div>

          <!-- Bahagian Butang A (Kanan Bawah) & Butang B (Kanan Atas) -->
          <div class="ctrl-action-zone">
            <button id="ctrl-btn-b" class="ctrl-ab-btn btn-b" type="button">
              <span class="ab-letter">B</span>
              <span id="ctrl-btn-b-lbl" class="ab-label">BATAL / PECUT</span>
            </button>
            <button id="ctrl-btn-a" class="ctrl-ab-btn btn-a" type="button">
              <span class="ab-letter">A</span>
              <span id="ctrl-btn-a-lbl" class="ab-label">PILIH / AKSI</span>
            </button>
          </div>
        </div>
      </div>
    `;

    this.container = parent.querySelector('#ctrl-root');
    this.bindPointerEvents();
    this.updateRoomState(params.state);
    this.startInputLoop();
    this.checkPortrait();
  }

  private vibrate(ms = 18): void {
    if (this.vibrationEnabled && typeof navigator.vibrate === 'function') {
      navigator.vibrate(ms);
    }
  }

  private isMenuNavigationMode(): boolean {
    if (!this.isGM || !this.currentRoomState) return false;
    return this.currentRoomState.flowState !== 'PERMAINAN';
  }

  private bindPointerEvents(): void {
    if (!this.container) return;
    const q = <T extends HTMLElement>(s: string) => this.container!.querySelector(s) as T;

    // 1. Joystick Analog 360° dengan Pointer Events & Pointer Capture (Multitouch bebas!)
    const base = q('#ctrl-joy-base');
    const knob = q('#ctrl-joy-knob');

    const updateJoy = (clientX: number, clientY: number) => {
      const rect = base.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const maxR = rect.width * 0.38;
      const dx = clientX - cx;
      const dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      const clamped = Math.min(dist, maxR);
      const ang = Math.atan2(dy, dx);
      let nx = dist > 4 ? ((Math.cos(ang) * clamped) / maxR) * this.sensitivity : 0;
      let ny = dist > 4 ? ((Math.sin(ang) * clamped) / maxR) * this.sensitivity : 0;
      nx = Math.max(-1, Math.min(1, nx));
      ny = Math.max(-1, Math.min(1, ny));

      // Dead zone 12%
      this.joyX = Math.abs(nx) < 0.12 ? 0 : nx;
      this.joyY = Math.abs(ny) < 0.12 ? 0 : ny;
      knob.style.transform = `translate(${(nx / this.sensitivity) * maxR}px, ${(ny / this.sensitivity) * maxR}px)`;

      // Mod Navigasi Menu Game Master
      if (this.isMenuNavigationMode() && performance.now() > this.navRepeatCooldown && (Math.abs(this.joyX) > 0.65 || Math.abs(this.joyY) > 0.65)) {
        this.navRepeatCooldown = performance.now() + 340;
        this.vibrate(14);
        this.callbacks.onMasterCommand({
          type: 'menu_nav',
          dx: Math.abs(this.joyX) > Math.abs(this.joyY) ? Math.sign(this.joyX) : 0,
          dy: Math.abs(this.joyY) >= Math.abs(this.joyX) ? Math.sign(this.joyY) : 0,
        });
      }
    };

    const releaseJoy = () => {
      this.activeJoyPointer = null;
      this.joyX = 0;
      this.joyY = 0;
      knob.style.transform = 'translate(0px, 0px)';
      this.pushImmediateInput();
    };

    base.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (this.activeJoyPointer !== null) return;
      this.activeJoyPointer = e.pointerId;
      base.setPointerCapture(e.pointerId);
      updateJoy(e.clientX, e.clientY);
    });
    base.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.activeJoyPointer) return;
      e.preventDefault();
      updateJoy(e.clientX, e.clientY);
    });
    base.addEventListener('pointerup', (e) => {
      if (e.pointerId === this.activeJoyPointer) releaseJoy();
    });
    base.addEventListener('pointercancel', (e) => {
      if (e.pointerId === this.activeJoyPointer) releaseJoy();
    });

    // 2. Butang A & Butang B (Multitouch bebas serentak dengan joystick!)
    const btnA = q('#ctrl-btn-a');
    const btnB = q('#ctrl-btn-b');

    btnA.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.activeBtnAPointer = e.pointerId;
      btnA.setPointerCapture(e.pointerId);
      btnA.classList.add('pressed');
      this.actionA = true;
      this.vibrate(20);
      this.callbacks.onPlayClick();
      if (this.isMenuNavigationMode()) {
        this.callbacks.onMasterCommand({ type: 'menu_confirm' });
      } else {
        this.pushImmediateInput();
      }
    });
    const upA = (e: PointerEvent) => {
      if (e.pointerId !== this.activeBtnAPointer) return;
      this.activeBtnAPointer = null;
      btnA.classList.remove('pressed');
      this.actionA = false;
      this.pushImmediateInput();
    };
    btnA.addEventListener('pointerup', upA);
    btnA.addEventListener('pointercancel', upA);

    btnB.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.activeBtnBPointer = e.pointerId;
      btnB.setPointerCapture(e.pointerId);
      btnB.classList.add('pressed');
      this.actionB = true;
      this.vibrate(20);
      this.callbacks.onPlayClick();
      if (this.isMenuNavigationMode()) {
        this.callbacks.onMasterCommand({ type: 'menu_back' });
      } else {
        this.pushImmediateInput();
      }
    });
    const upB = (e: PointerEvent) => {
      if (e.pointerId !== this.activeBtnBPointer) return;
      this.activeBtnBPointer = null;
      btnB.classList.remove('pressed');
      this.actionB = false;
      this.pushImmediateInput();
    };
    btnB.addEventListener('pointerup', upB);
    btnB.addEventListener('pointercancel', upB);

    // 3. Butang Utiliti, Kidal, Sedia, Watak & Jeda
    q('#ctrl-flip').addEventListener('click', () => {
      this.leftHanded = !this.leftHanded;
      localStorage.setItem('kr_lefthanded', this.leftHanded ? '1' : '0');
      this.container?.classList.toggle('left-handed', this.leftHanded);
    });
    q('#ctrl-fs').addEventListener('click', () => this.callbacks.onToggleFullscreen());
    q('#ctrl-land').addEventListener('click', async () => {
      const res = await this.callbacks.onRequestLandscape();
      const msgEl = q('#ctrl-orient-msg');
      if (msgEl) msgEl.textContent = res.message;
    });
    q('#ctrl-btn-orient').addEventListener('click', async () => {
      const res = await this.callbacks.onRequestLandscape();
      q('#ctrl-orient-msg').textContent = res.message;
    });
    q('#ctrl-leave').addEventListener('click', () => {
      this.resetAllInputs();
      this.callbacks.onLeaveRoom();
    });

    q('#ctrl-ready-btn').addEventListener('click', () => {
      this.isReady = !this.isReady;
      this.vibrate(25);
      q('#ctrl-ready-btn').textContent = this.isReady ? 'BATAL SEDIA ✕' : 'SEDIA BERMAIN ✓';
      this.callbacks.onToggleReady(this.isReady);
    });

    const sendCustom = () => {
      const charId = q<HTMLSelectElement>('#ctrl-char-sel').value as CharacterId;
      const outfitId = q<HTMLSelectElement>('#ctrl-outfit-sel').value as OutfitId;
      this.callbacks.onCustomize(charId, outfitId);
    };
    q('#ctrl-char-sel').addEventListener('change', sendCustom);
    q('#ctrl-outfit-sel').addEventListener('change', sendCustom);

    const gmStart = this.container.querySelector('#ctrl-gm-start');
    gmStart?.addEventListener('click', () => {
      this.callbacks.onMasterCommand({ type: 'start_game' });
    });

    q('#ctrl-pause-btn').addEventListener('click', () => {
      if (!this.currentRoomState) return;
      this.callbacks.onMasterCommand({
        type: this.currentRoomState.paused ? 'resume_game' : 'pause_game',
      });
    });

    // Pastikan semua input kembali neutral jika hilang fokus / tukar aplikasi (Seksyen 9 & 24)
    window.addEventListener('blur', () => this.resetAllInputs());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.resetAllInputs();
    });
    window.addEventListener('resize', () => this.checkPortrait());
  }

  private checkPortrait(): void {
    const guard = this.container?.querySelector('#ctrl-portrait-guard');
    if (!guard) return;
    const isPortrait = window.innerHeight > window.innerWidth && window.innerWidth <= 920;
    guard.classList.toggle('hidden', !isPortrait);
    if (isPortrait) this.resetAllInputs();
  }

  private startInputLoop(): void {
    if (this.sendInterval) window.clearInterval(this.sendInterval);
    // Hantar input 25Hz semasa permainan berlangsung (Seksyen 23)
    this.sendInterval = window.setInterval(() => {
      if (this.currentRoomState?.flowState !== 'PERMAINAN') return;
      if (this.joyX !== 0 || this.joyY !== 0 || this.actionA || this.actionB) {
        this.pushImmediateInput();
      }
    }, 40);
  }

  private pushImmediateInput(): void {
    this.sequence += 1;
    this.callbacks.onSendInput({
      sequence: this.sequence,
      x: this.joyX,
      y: this.joyY,
      actionA: this.actionA,
      actionB: this.actionB,
    });
  }

  public resetAllInputs(): void {
    this.joyX = 0;
    this.joyY = 0;
    this.actionA = false;
    this.actionB = false;
    this.activeJoyPointer = null;
    this.activeBtnAPointer = null;
    this.activeBtnBPointer = null;
    this.callbacks.onSendInput({ sequence: 0, x: 0, y: 0, actionA: false, actionB: false });
  }

  public updateRoomState(state: RoomPublicState): void {
    this.currentRoomState = state;
    if (!this.container) return;

    const modeBadge = this.container.querySelector('#ctrl-mode-badge');
    const lobbyControls = this.container.querySelector('#ctrl-lobby-controls');
    const btnALbl = this.container.querySelector('#ctrl-btn-a-lbl');
    const btnBLbl = this.container.querySelector('#ctrl-btn-b-lbl');

    const inGame = state.flowState === 'PERMAINAN';
    lobbyControls?.classList.toggle('hidden', inGame);

    const gameDesc = PLAYABLE_MINIGAMES.find((g) => g.id === state.settings.selectedGame);
    if (modeBadge) {
      modeBadge.textContent = inGame
        ? `🎮 ${gameDesc?.name || ''} • Pusingan ${state.currentRound}/${state.totalRounds}`
        : this.isGM
          ? `👑 MOD NAVIGASI MENU GM • ${state.roomCode}`
          : `LOBI ${state.roomCode} • ${state.statusText}`;
    }

    if (btnALbl && btnBLbl) {
      if (inGame && gameDesc) {
        btnALbl.textContent = gameDesc.buttonALabel;
        btnBLbl.textContent = gameDesc.buttonBLabel;
      } else {
        btnALbl.textContent = this.isGM ? 'SAHKAN / MULA' : 'AKSI A';
        btnBLbl.textContent = this.isGM ? 'KEMBALI' : 'AKSI B';
      }
    }
  }

  public updatePing(ms: number, statusLabel: string): void {
    const el = this.container?.querySelector('#ctrl-ping');
    if (el) el.textContent = `● ${ms < 900 ? `${ms}ms ` : ''}${statusLabel}`;
  }

  public applyDevicePreferences(sensitivity: number, vibration: boolean): void {
    this.sensitivity = sensitivity;
    this.vibrationEnabled = vibration;
  }

  public destroy(): void {
    this.resetAllInputs();
    if (this.sendInterval) window.clearInterval(this.sendInterval);
    this.sendInterval = null;
  }
}
