// Enjin Muzik Chiptune Malaysia (Kompang, Gamelan, Seruling) & Kesan Bunyi Arked Web Audio API

export class ChiptuneAudioEngine {
  private ctx: AudioContext | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private bgmTimer: number | null = null;
  private step = 0;

  public musicVolume = 0.45;
  public sfxVolume = 0.75;
  public isControllerDevice = false;

  public unlock(): void {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.musicGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.musicGain.gain.value = this.musicVolume;
      this.sfxGain.gain.value = this.sfxVolume;
      this.musicGain.connect(this.ctx.destination);
      this.sfxGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public setVolumes(music: number, sfx: number): void {
    this.musicVolume = Math.max(0, Math.min(1, music));
    this.sfxVolume = Math.max(0, Math.min(1, sfx));
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(this.musicVolume, this.ctx.currentTime, 0.05);
    }
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(this.sfxVolume, this.ctx.currentTime, 0.05);
    }
  }

  // Paparan utama sahaja memainkan muzik latar supaya 4 telefon tidak bertindih bunyi (Seksyen 27)
  public startMalaysianChiptuneBGM(): void {
    if (this.isControllerDevice || this.bgmTimer !== null) return;
    this.unlock();
    if (!this.ctx) return;

    // Skala pentatonik tradisi Melayu / Gamelan ceria (C5, D5, E5, G5, A5, C6)
    const melody = [523.25, 587.33, 659.25, 783.99, 659.25, 880.0, 783.99, 659.25, 587.33, 523.25, 659.25, 587.33, 523.25, 440.0, 523.25, 0];
    const kompangPattern = [1, 0, 1, 1, 0, 1, 1, 0];

    this.bgmTimer = window.setInterval(() => {
      if (!this.ctx || !this.musicGain || this.musicVolume <= 0.01) return;
      const now = this.ctx.currentTime;
      const note = melody[this.step % melody.length];

      // Melodi Gamelan / Seruling Chiptune
      if (note > 0) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = this.step % 4 === 0 ? 'triangle' : 'square';
        osc.frequency.setValueAtTime(note, now);
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.08, now + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
        osc.connect(g);
        g.connect(this.musicGain);
        osc.start(now);
        osc.stop(now + 0.21);
      }

      // Rentak Kompang / Rebana
      if (kompangPattern[this.step % kompangPattern.length] === 1) {
        const drum = this.ctx.createOscillator();
        const dg = this.ctx.createGain();
        drum.type = 'sine';
        const pitch = this.step % 4 === 0 ? 150 : 210;
        drum.frequency.setValueAtTime(pitch, now);
        drum.frequency.exponentialRampToValueAtTime(65, now + 0.08);
        dg.gain.setValueAtTime(0.11, now);
        dg.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
        drum.connect(dg);
        dg.connect(this.musicGain);
        drum.start(now);
        drum.stop(now + 0.1);
      }

      this.step++;
    }, 220);
  }

  public stopBGM(): void {
    if (this.bgmTimer !== null) {
      window.clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }

  public playSfx(type: string): void {
    this.unlock();
    if (!this.ctx || !this.sfxGain || this.sfxVolume <= 0.01) return;
    const now = this.ctx.currentTime;

    const tone = (freq1: number, freq2: number, dur: number, wave: OscillatorType = 'square', vol = 0.14) => {
      if (!this.ctx || !this.sfxGain) return;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = wave;
      o.frequency.setValueAtTime(freq1, now);
      o.frequency.exponentialRampToValueAtTime(Math.max(40, freq2), now + dur);
      g.gain.setValueAtTime(vol, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + dur);
      o.connect(g);
      g.connect(this.sfxGain);
      o.start(now);
      o.stop(now + dur + 0.02);
    };

    switch (type) {
      case 'menu':
      case 'button':
        tone(540, 720, 0.07, 'square', 0.09);
        break;
      case 'join':
        tone(440, 880, 0.18, 'triangle', 0.15);
        break;
      case 'countdown':
        tone(520, 520, 0.11, 'square', 0.13);
        break;
      case 'start':
        tone(523, 1046, 0.28, 'triangle', 0.18);
        break;
      case 'chicken_caught':
      case 'chicken_scored':
        tone(680, 1180, 0.16, 'triangle', 0.14);
        break;
      case 'bomb_explode':
      case 'tank_hit':
      case 'block_break':
        tone(170, 42, 0.24, 'sawtooth', 0.16);
        break;
      case 'tank_fire':
        tone(380, 140, 0.1, 'square', 0.11);
        break;
      case 'tile_crack':
        tone(300, 180, 0.08, 'triangle', 0.09);
        break;
      case 'player_eliminated':
        tone(400, 110, 0.34, 'sawtooth', 0.15);
        break;
      case 'victory':
      case 'race_finish':
        tone(523, 784, 0.16, 'triangle', 0.16);
        setTimeout(() => tone(784, 1046, 0.25, 'triangle', 0.16), 140);
        break;
      default:
        tone(480, 600, 0.08, 'sine', 0.08);
    }
  }
}
