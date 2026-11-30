import QRCode from 'qrcode';
import {
  ALL_MINIGAMES,
  PLAYABLE_MINIGAMES,
  PLAYER_SLOT_THEMES,
  type AIDifficulty,
  type CompetitionMode,
  type MiniGameSnapshot,
  type PlayableMiniGameId,
  type RoomPublicState,
  type RoundResult,
  type TournamentResult,
} from '../../../../packages/shared/src/index';

export interface DisplayUIHandlers {
  onCreateRoom: () => void;
  onStartSoloOffline: () => void;
  onJoinManualCode: (code: string, playerName: string) => void;
  onStartQRScan: (videoEl: HTMLVideoElement, onCode: (code: string) => void, onErr: (m: string) => void) => void;
  onStopQRScan: () => void;
  onCreatePairingCode: (playerName: string) => Promise<{ ok: boolean; pairingCode?: string; error?: string }>;
  onClaimPairingCode: (pairingCode: string) => void;
  onMasterCommand: (cmd: Parameters<import('../networking/GameClient').GameClient['sendMasterCommand']>[0]) => void;
  onToggleFullscreen: () => void;
  onInstallPWA: () => Promise<{ ok: boolean; guideHtml: string }>;
  onUpdateDeviceSettings: (opts: {
    musicVol: number;
    sfxVol: number;
    vibration: boolean;
    joySensitivity: number;
    colorblind: boolean;
    reducedMotion: boolean;
  }) => void;
  onLeaveToHome: () => void;
}

export class SharedDisplayUI {
  private lastQrCodeValue = '';

  constructor(
    private readonly root: HTMLElement,
    private readonly handlers: DisplayUIHandlers
  ) {
    this.renderHome();
  }

  public renderHome(notice = ''): void {
    this.root.innerHTML = `
      <div class="home-overlay">
        <div class="home-panel">
          <div class="pixel-logo-wrap">
            <h1 class="pixel-logo">KAMPUNG RIUH!</h1>
            <p class="pixel-slogan">Satu skrin. Empat pemain. Seribu gelagat.</p>
          </div>
          ${notice ? `<div class="notice-pill">${notice}</div>` : ''}
          <div class="home-actions-grid">
            <button id="btn-create-room" class="pixel-btn primary big">📺 CIPTA BILIK (PAPARAN UTAMA)</button>
            <button id="btn-join-game" class="pixel-btn accent big">📱 SERTAI PERMAINAN (CONTROLLER)</button>
            <button id="btn-solo-offline" class="pixel-btn secondary">🎮 LATIHAN SOLO / 1 PERANTI (OFFLINE)</button>
            <div class="home-sub-row">
              <button id="btn-how-to" class="pixel-btn ghost">📖 CARA BERMAIN</button>
              <button id="btn-settings" class="pixel-btn ghost">⚙️ TETAPAN</button>
              <button id="btn-install" class="pixel-btn ghost">📲 PASANG APLIKASI</button>
              <button id="btn-fullscreen" class="pixel-btn ghost">⛶ SKRIN PENUH</button>
            </div>
          </div>
        </div>
      </div>
      <div id="modal-slot"></div>
    `;

    this.root.querySelector('#btn-create-room')?.addEventListener('click', () => this.handlers.onCreateRoom());
    this.root.querySelector('#btn-join-game')?.addEventListener('click', () => this.openJoinModal());
    this.root.querySelector('#btn-solo-offline')?.addEventListener('click', () => this.handlers.onStartSoloOffline());
    this.root.querySelector('#btn-how-to')?.addEventListener('click', () => this.openHowToModal());
    this.root.querySelector('#btn-settings')?.addEventListener('click', () => this.openDeviceSettingsModal());
    this.root.querySelector('#btn-fullscreen')?.addEventListener('click', () => this.handlers.onToggleFullscreen());
    this.root.querySelector('#btn-install')?.addEventListener('click', async () => {
      const res = await this.handlers.onInstallPWA();
      this.openSimpleModal('📲 Pasang Aplikasi (PWA)', res.guideHtml);
    });
  }

  public openJoinModal(prefillCode = ''): void {
    const slot = this.root.querySelector('#modal-slot') as HTMLElement;
    if (!slot) return;
    slot.innerHTML = `
      <div class="modal-bg">
        <div class="modal-box">
          <div class="modal-top">
            <h3>📱 Sertai Permainan</h3>
            <button id="m-close" class="pixel-btn ghost small">✕</button>
          </div>
          <div class="form-row">
            <label>Nama Pemain</label>
            <input id="join-name" type="text" maxlength="16" value="Pemain" placeholder="Nama anda..." />
          </div>
          <div class="join-tabs">
            <button id="tab-manual" class="pixel-btn primary small">⌨️ Kod Bilik Manual</button>
            <button id="tab-qr" class="pixel-btn secondary small">📷 Imbas Kod QR</button>
            <button id="tab-pair" class="pixel-btn ghost small">🔗 Pairing Sementara</button>
          </div>

          <div id="pane-manual" class="join-pane">
            <div class="form-row">
              <label>Masukkan Kod Bilik (6 Aksara)</label>
              <input id="join-code" type="text" maxlength="6" value="${prefillCode}" placeholder="CONTOH: KMPG24" style="text-transform:uppercase;letter-spacing:0.2em;text-align:center;font-weight:800" />
            </div>
            <button id="btn-do-join" class="pixel-btn primary">SERTAI BILIK ▶</button>
          </div>

          <div id="pane-qr" class="join-pane hidden">
            <video id="qr-video" playsinline muted style="width:100%;max-height:200px;border-radius:10px;background:#000"></video>
            <p id="qr-status" style="font-size:12px;color:#fde68a;margin:6px 0">Halakan kamera telefon pada Kod QR di skrin utama...</p>
          </div>

          <div id="pane-pair" class="join-pane hidden">
            <p style="font-size:12px;margin:0 0 8px">Jana kod pairing sementara dari telefon supaya paparan utama boleh menuntutnya:</p>
            <button id="btn-gen-pair" class="pixel-btn accent small">Jana Kod Sementara</button>
            <div id="pair-output" style="margin-top:8px;font-weight:800;font-size:20px;letter-spacing:0.2em;text-align:center;color:#f1c40f"></div>
          </div>

          <div id="join-error" style="color:#fda4af;font-size:12px;font-weight:700;margin-top:8px"></div>
        </div>
      </div>
    `;

    const close = () => {
      this.handlers.onStopQRScan();
      slot.innerHTML = '';
    };
    slot.querySelector('#m-close')?.addEventListener('click', close);

    const showPane = (id: string) => {
      this.handlers.onStopQRScan();
      ['pane-manual', 'pane-qr', 'pane-pair'].forEach((p) => {
        slot.querySelector(`#${p}`)?.classList.toggle('hidden', p !== id);
      });
    };

    slot.querySelector('#tab-manual')?.addEventListener('click', () => showPane('pane-manual'));
    slot.querySelector('#tab-pair')?.addEventListener('click', () => showPane('pane-pair'));
    slot.querySelector('#tab-qr')?.addEventListener('click', () => {
      showPane('pane-qr');
      const vid = slot.querySelector('#qr-video') as HTMLVideoElement;
      const status = slot.querySelector('#qr-status') as HTMLElement;
      this.handlers.onStartQRScan(
        vid,
        (code) => {
          const name = (slot.querySelector('#join-name') as HTMLInputElement).value.trim() || 'Pemain';
          close();
          this.handlers.onJoinManualCode(code, name);
        },
        (err) => {
          status.textContent = err;
          // Sentiasa sediakan pilihan kod manual apabila kamera tiada/ditolak (Seksyen 5)
          slot.querySelector('#pane-manual')?.classList.remove('hidden');
        }
      );
    });

    slot.querySelector('#btn-do-join')?.addEventListener('click', () => {
      const code = (slot.querySelector('#join-code') as HTMLInputElement).value.trim().toUpperCase();
      const name = (slot.querySelector('#join-name') as HTMLInputElement).value.trim() || 'Pemain';
      if (code.length < 4) {
        (slot.querySelector('#join-error') as HTMLElement).textContent = 'Kod bilik tidak sah';
        return;
      }
      this.handlers.onJoinManualCode(code, name);
    });

    slot.querySelector('#btn-gen-pair')?.addEventListener('click', async () => {
      const name = (slot.querySelector('#join-name') as HTMLInputElement).value.trim() || 'Pemain 1';
      const res = await this.handlers.onCreatePairingCode(name);
      const out = slot.querySelector('#pair-output') as HTMLElement;
      out.textContent = res.ok && res.pairingCode ? `KOD: ${res.pairingCode}` : res.error || 'Gagal';
    });
  }

  public showJoinError(msg: string): void {
    const el = this.root.querySelector('#join-error');
    if (el) el.textContent = msg;
  }

  public renderRoomState(state: RoomPublicState, isOfflineSolo: boolean): void {
    if (state.flowState === 'LOBI' || state.flowState === 'PEMILIHAN_PERMAINAN') {
      this.renderLobby(state, isOfflineSolo);
    } else if (state.flowState === 'ARAHAN_PERMAINAN') {
      this.renderBriefing(state);
    } else if (state.flowState === 'KIRAAN_MUNDUR') {
      this.renderCountdown(state);
    } else if (state.flowState === 'PERMAINAN') {
      this.renderActiveHudShell(state, isOfflineSolo);
    } else if (state.flowState === 'KEPUTUSAN_PUSINGAN' && state.lastRoundResult) {
      this.renderRoundResult(state, state.lastRoundResult);
    } else if (state.flowState === 'KEPUTUSAN_AKHIR' && state.tournamentResult) {
      this.renderTournamentResult(state.tournamentResult);
    }
  }

  private renderLobby(state: RoomPublicState, isOfflineSolo: boolean): void {
    const joinUrl = `${window.location.origin}${window.location.pathname}#/join/${state.roomCode}`;

    this.root.innerHTML = `
      <div class="lobby-screen">
        <div class="lobby-header">
          <div>
            <div class="pixel-badge">KAMPUNG RIUH! • LOBI BILIK</div>
            <div class="lobby-status-line">${state.statusText}</div>
          </div>
          <div class="room-code-display">
            <span>KOD BILIK</span>
            <strong>${state.roomCode}</strong>
          </div>
          <div style="display:flex;gap:8px">
            <button id="lb-fs" class="pixel-btn ghost small">⛶</button>
            <button id="lb-close" class="pixel-btn danger small">Tutup Bilik</button>
          </div>
        </div>

        <div class="lobby-grid">
          <!-- Kiri: QR Code + 4 Slot Pemain -->
          <div class="lobby-card">
            ${
              !isOfflineSolo
                ? `
              <div class="qr-box">
                <img id="lobby-qr-img" alt="QR Sertai Bilik" width="142" height="142" />
                <div class="qr-caption">
                  <strong>Imbas QR dengan Telefon</strong>
                  <span>Atau buka laman ini &amp; masukkan kod <b>${state.roomCode}</b></span>
                  <div style="display:flex;gap:4px;margin-top:6px">
                    <input id="claim-pair-inp" type="text" maxlength="6" placeholder="Kod Pairing" style="width:110px;padding:4px 6px;font-size:11px" />
                    <button id="btn-claim-pair" class="pixel-btn ghost small">Tuntut</button>
                  </div>
                </div>
              </div>
            `
                : `<div class="notice-pill" style="margin-bottom:10px">🎮 Mod 1 Peranti (Offline): Kawal dengan WASD / Anak Panah, Space / Z (A), Shift / X (B)</div>`
            }

            <h4 class="section-title">PESERTA ARENA (${state.participants.length}/4)</h4>
            <div class="slots-list">
              ${[1, 2, 3, 4]
                .map((slotNum) => {
                  const theme = PLAYER_SLOT_THEMES[slotNum as 1 | 2 | 3 | 4];
                  const p = state.participants.find((item) => item.slot === slotNum);
                  if (!p) {
                    return `<div class="slot-row empty"><span class="slot-chip" style="background:${theme.hex};color:${theme.textHex}">${theme.code}</span> <span>Slot Kosong — Menunggu pemain...</span></div>`;
                  }
                  return `
                    <div class="slot-row" style="border-left:5px solid ${theme.hex}">
                      <span class="slot-chip" style="background:${theme.hex};color:${theme.textHex}">${theme.code}</span>
                      <div style="flex:1">
                        <strong>${p.name} ${p.isGameMaster ? '👑 GM' : ''} ${p.isAI ? '🤖 AI' : ''}</strong>
                        <div style="font-size:11px;opacity:0.8">
                          ${p.connected ? (p.ready ? '✅ Sedia' : '⏳ Belum sedia') : '⚠️ Terputus'}
                          ${!p.isAI && p.connected ? `• ${p.pingMs}ms` : ''}
                        </div>
                      </div>
                      ${
                        !p.isAI && !p.connected
                          ? `<button class="pixel-btn ghost small" data-replace-ai="${p.id}">Ganti AI</button>`
                          : !p.isAI && !p.isGameMaster
                            ? `<button class="pixel-btn danger small" data-kick="${p.id}">Keluarkan</button>`
                            : ''
                      }
                    </div>
                  `;
                })
                .join('')}
            </div>
          </div>

          <!-- Kanan: Panel Tetapan Game Master & Pilihan 6 Mini-Game + 12 Akan Datang -->
          <div class="lobby-card">
            <h4 class="section-title">👑 TETAPAN GAME MASTER</h4>
            <div class="gm-settings-grid">
              <label>Mod Pertandingan
                <select id="gm-mode">
                  <option value="pesta_kampung" ${state.settings.mode === 'pesta_kampung' ? 'selected' : ''}>Pesta Kampung</option>
                  <option value="permainan_pantas" ${state.settings.mode === 'permainan_pantas' ? 'selected' : ''}>Permainan Pantas</option>
                  <option value="latihan_solo" ${state.settings.mode === 'latihan_solo' ? 'selected' : ''}>Latihan Solo</option>
                </select>
              </label>
              <label>Jumlah AI (0–3)
                <select id="gm-ai-count">
                  ${[0, 1, 2, 3].map((n) => `<option value="${n}" ${state.settings.aiCount === n ? 'selected' : ''}>${n} AI</option>`).join('')}
                </select>
              </label>
              <label>Tahap AI
                <select id="gm-ai-diff">
                  <option value="mudah" ${state.settings.aiDifficulty === 'mudah' ? 'selected' : ''}>Mudah</option>
                  <option value="sederhana" ${state.settings.aiDifficulty === 'sederhana' ? 'selected' : ''}>Sederhana</option>
                  <option value="sukar" ${state.settings.aiDifficulty === 'sukar' ? 'selected' : ''}>Sukar</option>
                </select>
              </label>
              <label>Bilangan Pusingan
                <select id="gm-rounds">
                  ${[3, 5, 7].map((r) => `<option value="${r}" ${state.settings.totalRounds === r ? 'selected' : ''}>${r} Pusingan</option>`).join('')}
                </select>
              </label>
              <label>Tempoh (Saat)
                <select id="gm-dur">
                  ${[45, 60, 75, 90, 120].map((d) => `<option value="${d}" ${state.settings.roundDurationSec === d ? 'selected' : ''}>${d}s</option>`).join('')}
                </select>
              </label>
            </div>

            <h4 class="section-title" style="margin-top:10px">🎯 PILIH MINI-GAME (6 AKTIF + 12 AKAN DATANG)</h4>
            <div class="minigame-grid">
              ${ALL_MINIGAMES.map((g) => {
                const selected = g.id === state.settings.selectedGame;
                return `
                  <button type="button" class="mg-card ${selected ? 'selected' : ''} ${!g.available ? 'upcoming' : ''}" data-select-mg="${g.id}" ${!g.available ? 'disabled' : ''}>
                    <strong>${g.name}</strong>
                    <span>${g.available ? g.subtitle : 'Akan Datang'}</span>
                  </button>
                `;
              }).join('')}
            </div>

            <div id="lb-error" style="color:#fda4af;font-size:12px;font-weight:700;min-height:18px;margin-top:6px"></div>
            <button id="lb-start-btn" class="pixel-btn primary big" style="margin-top:6px">🚀 MULA PERTANDINGAN!</button>
          </div>
        </div>
      </div>
    `;

    // Jana QR Code awam (Hanya URL penyertaan — tiada token rahsia GM!)
    const qrImg = this.root.querySelector('#lobby-qr-img') as HTMLImageElement | null;
    if (qrImg) {
      void QRCode.toDataURL(joinUrl, { width: 180, margin: 1 }).then((url) => {
        qrImg.src = url;
        this.lastQrCodeValue = joinUrl;
      });
    }

    this.root.querySelector('#lb-fs')?.addEventListener('click', () => this.handlers.onToggleFullscreen());
    this.root.querySelector('#lb-close')?.addEventListener('click', () => {
      void this.handlers.onMasterCommand({ type: 'close_room' });
      this.handlers.onLeaveToHome();
    });

    this.root.querySelector('#btn-claim-pair')?.addEventListener('click', () => {
      const code = (this.root.querySelector('#claim-pair-inp') as HTMLInputElement).value.trim().toUpperCase();
      if (code) this.handlers.onClaimPairingCode(code);
    });

    const sendSettings = () => {
      const mode = (this.root.querySelector('#gm-mode') as HTMLSelectElement).value as CompetitionMode;
      const aiCount = Number((this.root.querySelector('#gm-ai-count') as HTMLSelectElement).value);
      const aiDifficulty = (this.root.querySelector('#gm-ai-diff') as HTMLSelectElement).value as AIDifficulty;
      const totalRounds = Number((this.root.querySelector('#gm-rounds') as HTMLSelectElement).value) as 3 | 5 | 7;
      const roundDurationSec = Number((this.root.querySelector('#gm-dur') as HTMLSelectElement).value);
      void this.handlers.onMasterCommand({
        type: 'update_settings',
        patch: { mode, aiCount, aiDifficulty, totalRounds, roundDurationSec },
      });
    };

    ['#gm-mode', '#gm-ai-count', '#gm-ai-diff', '#gm-rounds', '#gm-dur'].forEach((id) => {
      this.root.querySelector(id)?.addEventListener('change', sendSettings);
    });

    this.root.querySelectorAll('[data-select-mg]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const gameId = (btn as HTMLElement).dataset.selectMg as PlayableMiniGameId;
        void this.handlers.onMasterCommand({ type: 'select_game', gameId });
      });
    });

    this.root.querySelectorAll('[data-kick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        void this.handlers.onMasterCommand({
          type: 'kick_player',
          targetPlayerId: (btn as HTMLElement).dataset.kick!,
        });
      });
    });

    this.root.querySelectorAll('[data-replace-ai]').forEach((btn) => {
      btn.addEventListener('click', () => {
        void this.handlers.onMasterCommand({
          type: 'replace_disconnected_with_ai',
          targetPlayerId: (btn as HTMLElement).dataset.replaceAi!,
        });
      });
    });

    this.root.querySelector('#lb-start-btn')?.addEventListener('click', async () => {
      const res = (await this.handlers.onMasterCommand({ type: 'start_game' })) as unknown as { ok: boolean; error?: string } | undefined;
      if (res && !res.ok && res.error) {
        const errEl = this.root.querySelector('#lb-error');
        if (errEl) errEl.textContent = res.error;
      }
    });
  }

  private renderBriefing(state: RoomPublicState): void {
    const desc = PLAYABLE_MINIGAMES.find((g) => g.id === state.settings.selectedGame)!;
    this.root.innerHTML = `
      <div class="center-banner-overlay">
        <div class="briefing-card">
          <div class="pixel-badge">PUSINGAN ${state.currentRound} / ${state.totalRounds} ${state.tieBreakerActive ? '• PEMECAH SERI!' : ''}</div>
          <h2>${desc.name}</h2>
          <p class="brief-obj">${desc.objective}</p>
          <div class="brief-controls">
            <div><strong>🕹️ JOYSTICK</strong><span>Pergerakan / Arah</span></div>
            <div><strong>🔴 BUTANG A</strong><span>${desc.buttonALabel}</span></div>
            <div><strong>🔵 BUTANG B</strong><span>${desc.buttonBLabel}</span></div>
          </div>
          <div style="font-size:12px;opacity:0.85;margin-top:10px">Bersedia! Kiraan mundur akan bermula sebentar lagi...</div>
        </div>
      </div>
    `;
  }

  private renderCountdown(state: RoomPublicState): void {
    const text = state.countdownValue > 0 ? `${state.countdownValue}...` : 'MULA!';
    this.root.innerHTML = `
      <div class="center-banner-overlay">
        <div class="countdown-big">${text}</div>
      </div>
    `;
  }

  private renderActiveHudShell(state: RoomPublicState, isOfflineSolo: boolean): void {
    const desc = PLAYABLE_MINIGAMES.find((g) => g.id === state.settings.selectedGame)!;
    this.root.innerHTML = `
      <div class="game-hud">
        <div class="hud-bar">
          <div class="hud-title">
            <strong>${desc.name}</strong>
            <span>Pusingan ${state.currentRound}/${state.totalRounds}</span>
          </div>
          <div id="hud-timer" class="hud-timer">${state.settings.roundDurationSec}s</div>
          <div class="hud-controls">
            <button id="hud-pause" class="pixel-btn ghost small">${state.paused ? '▶ Sambung' : '⏸ Jeda'}</button>
            <button id="hud-lobby" class="pixel-btn danger small">Lobi</button>
          </div>
        </div>
        <div id="hud-players" class="hud-players-strip"></div>
        ${
          state.paused
            ? `<div class="center-banner-overlay"><div class="briefing-card"><h2>⏸ PERMAINAN DIJEDA</h2><button id="hud-resume-big" class="pixel-btn primary">SAMBUNG PERMAINAN ▶</button></div></div>`
            : ''
        }
        ${
          isOfflineSolo
            ? `<div class="solo-key-hint">WASD / Anak Panah: Gerak • Space / Z: ${desc.buttonALabel} • Shift / X: ${desc.buttonBLabel}</div>`
            : ''
        }
      </div>
    `;

    this.root.querySelector('#hud-pause')?.addEventListener('click', () => {
      void this.handlers.onMasterCommand({ type: state.paused ? 'resume_game' : 'pause_game' });
    });
    this.root.querySelector('#hud-resume-big')?.addEventListener('click', () => {
      void this.handlers.onMasterCommand({ type: 'resume_game' });
    });
    this.root.querySelector('#hud-lobby')?.addEventListener('click', () => {
      void this.handlers.onMasterCommand({ type: 'return_lobby' });
    });
  }

  public updateHudFromSnapshot(snap: MiniGameSnapshot): void {
    const timerEl = this.root.querySelector('#hud-timer');
    if (timerEl) timerEl.textContent = `${snap.timeRemainingSec}s`;

    const strip = this.root.querySelector('#hud-players');
    if (!strip) return;

    strip.innerHTML = snap.actors
      .map((a) => {
        const theme = PLAYER_SLOT_THEMES[a.slot];
        let stat = `Skor: ${a.score}`;
        if (snap.gameId === 'lumba-balik-kampung') stat = `#${a.raceRank} • Lap ${a.lap}/3`;
        else if (snap.gameId === 'bom-bertaburan' || snap.gameId === 'tempur-tin') stat = `❤️ ${a.lives} • Skor ${a.score}`;
        else if (snap.gameId === 'jangan-pandang-belakang') stat = `⚡${a.stamina}% • 🔦${a.battery}%`;

        return `
          <div class="hud-player-card ${a.eliminated ? 'eliminated' : ''}" style="border-top:4px solid ${theme.hex}">
            <div class="hud-p-top">
              <span class="slot-chip" style="background:${theme.hex};color:${theme.textHex}">${theme.code}</span>
              <strong>${a.name}</strong>
            </div>
            <div class="hud-p-stat">${a.eliminated ? '✕ Tersingkir' : stat}</div>
          </div>
        `;
      })
      .join('');
  }

  private renderRoundResult(state: RoomPublicState, res: RoundResult): void {
    this.root.innerHTML = `
      <div class="center-banner-overlay">
        <div class="results-card">
          <div class="pixel-badge">KEPUTUSAN PUSINGAN ${res.roundNumber} • ${res.gameName}</div>
          <h2>🏆 Papan Markah Semasa</h2>
          <div class="rank-list">
            ${res.rankings
              .map((r) => {
                const theme = PLAYER_SLOT_THEMES[r.slot];
                return `
                  <div class="rank-row" style="border-left:6px solid ${theme.hex}">
                    <span class="rank-num">#${r.rank}</span>
                    <span class="slot-chip" style="background:${theme.hex};color:${theme.textHex}">${theme.code}</span>
                    <div style="flex:1"><strong>${r.name}</strong><div style="font-size:11px;opacity:0.8">${r.metricLabel}</div></div>
                    <div style="text-align:right"><strong style="color:#f1c40f">+${r.pointsAwarded} mata</strong><div style="font-size:11px">Jumlah: ${r.totalPoints}</div></div>
                  </div>
                `;
              })
              .join('')}
          </div>
          <div style="display:flex;gap:10px;margin-top:14px">
            <button id="res-next" class="pixel-btn primary" style="flex:1">
              ${state.currentRound >= state.totalRounds ? 'LIHAT JUARA KAMPUNG 👑' : 'PUSINGAN SETERUSNYA ▶'}
            </button>
            <button id="res-lobby" class="pixel-btn ghost">Kembali ke Lobi</button>
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#res-next')?.addEventListener('click', () => {
      void this.handlers.onMasterCommand({ type: 'next_round' });
    });
    this.root.querySelector('#res-lobby')?.addEventListener('click', () => {
      void this.handlers.onMasterCommand({ type: 'return_lobby' });
    });
  }

  private renderTournamentResult(res: TournamentResult): void {
    const champTheme = PLAYER_SLOT_THEMES[res.champion.slot];
    this.root.innerHTML = `
      <div class="center-banner-overlay">
        <div class="results-card">
          <div class="pixel-badge">🎉 KEPUTUSAN AKHIR PESTA KAMPUNG 🎉</div>
          <h2 style="color:${champTheme.hex}">👑 JUARA KAMPUNG: ${res.champion.name} (${champTheme.code})</h2>
          <div class="rank-list">
            ${res.standings
              .map((r) => {
                const theme = PLAYER_SLOT_THEMES[r.slot];
                return `
                  <div class="rank-row" style="border-left:6px solid ${theme.hex}">
                    <span class="rank-num">#${r.rank}</span>
                    <span class="slot-chip" style="background:${theme.hex};color:${theme.textHex}">${theme.code}</span>
                    <strong style="flex:1">${r.name}</strong>
                    <span>${r.metricLabel}</span>
                  </div>
                `;
              })
              .join('')}
          </div>
          <div style="display:flex;gap:10px;margin-top:16px">
            <button id="tour-again" class="pixel-btn primary" style="flex:1">🔄 ULANG PERTANDINGAN</button>
            <button id="tour-lobby" class="pixel-btn secondary">KEMBALI KE LOBI</button>
          </div>
        </div>
      </div>
    `;

    this.root.querySelector('#tour-again')?.addEventListener('click', () => {
      void this.handlers.onMasterCommand({ type: 'restart_game' });
    });
    this.root.querySelector('#tour-lobby')?.addEventListener('click', () => {
      void this.handlers.onMasterCommand({ type: 'return_lobby' });
    });
  }

  private openHowToModal(): void {
    this.openSimpleModal(
      '📖 Cara Bermain Kampung Riuh!',
      `
      <div style="text-align:left;font-size:13px;line-height:1.6">
        <p><strong>1. Shared Screen Party:</strong> Buka <b>Cipta Bilik</b> di laptop / TV sebagai Paparan Utama.</p>
        <p><strong>2. Telefon Sebagai Controller:</strong> 1 hingga 4 pemain imbas <b>Kod QR</b> atau masukkan <b>Kod Bilik 6 Aksara</b> pada telefon masing-masing (orientasi Landscape).</p>
        <p><strong>3. Game Master (P1):</strong> Pemain 1 mengawal menu &amp; tetapan terus dari telefon atau tetikus paparan utama.</p>
        <p><strong>4. 6 Mini-Game Menyeronokkan:</strong> Ayam Lepas!, Jangan Jatuh!, Bom Bertaburan!, Lumba Balik Kampung, Tempur Tin!, dan Jangan Pandang Belakang!</p>
        <p><strong>5. Mod Latihan Solo (Offline):</strong> Main terus di satu peranti dengan papan kekunci (WASD + Space/Z + Shift/X) walaupun tanpa internet!</p>
      </div>
    `
    );
  }

  private openDeviceSettingsModal(): void {
    const slot = this.root.querySelector('#modal-slot') as HTMLElement;
    if (!slot) return;
    slot.innerHTML = `
      <div class="modal-bg">
        <div class="modal-box">
          <div class="modal-top">
            <h3>⚙️ Tetapan Peranti</h3>
            <button id="m-close" class="pixel-btn ghost small">✕</button>
          </div>
          <div class="form-row"><label>Kelantangan Muzik</label><input id="s-music" type="range" min="0" max="1" step="0.05" value="0.45" /></div>
          <div class="form-row"><label>Kelantangan Kesan Bunyi</label><input id="s-sfx" type="range" min="0" max="1" step="0.05" value="0.75" /></div>
          <div class="form-row"><label>Sensitiviti Joystick</label><input id="s-sens" type="range" min="0.6" max="1.6" step="0.1" value="1.0" /></div>
          <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:12px;font-size:13px">
            <label><input id="s-vib" type="checkbox" checked /> Getaran Controller (Haptic)</label>
            <label><input id="s-cb" type="checkbox" /> Mod Mesra Buta Warna</label>
            <label><input id="s-rm" type="checkbox" /> Kurangkan Kesan Animasi</label>
          </div>
          <button id="s-save" class="pixel-btn primary">Simpan Tetapan</button>
        </div>
      </div>
    `;
    slot.querySelector('#m-close')?.addEventListener('click', () => (slot.innerHTML = ''));
    slot.querySelector('#s-save')?.addEventListener('click', () => {
      this.handlers.onUpdateDeviceSettings({
        musicVol: Number((slot.querySelector('#s-music') as HTMLInputElement).value),
        sfxVol: Number((slot.querySelector('#s-sfx') as HTMLInputElement).value),
        joySensitivity: Number((slot.querySelector('#s-sens') as HTMLInputElement).value),
        vibration: (slot.querySelector('#s-vib') as HTMLInputElement).checked,
        colorblind: (slot.querySelector('#s-cb') as HTMLInputElement).checked,
        reducedMotion: (slot.querySelector('#s-rm') as HTMLInputElement).checked,
      });
      slot.innerHTML = '';
    });
  }

  public openSimpleModal(title: string, bodyHtml: string): void {
    const slot = this.root.querySelector('#modal-slot') as HTMLElement;
    if (!slot) return;
    slot.innerHTML = `
      <div class="modal-bg">
        <div class="modal-box">
          <div class="modal-top">
            <h3>${title}</h3>
            <button id="m-close" class="pixel-btn ghost small">✕</button>
          </div>
          <div style="margin-bottom:14px">${bodyHtml}</div>
          <button id="m-ok" class="pixel-btn primary">Tutup</button>
        </div>
      </div>
    `;
    const close = () => (slot.innerHTML = '');
    slot.querySelector('#m-close')?.addEventListener('click', close);
    slot.querySelector('#m-ok')?.addEventListener('click', close);
  }
}
