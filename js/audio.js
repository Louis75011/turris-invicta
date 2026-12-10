"use strict";

/* =========================================================================
   3. SYNTHÉTISEUR AUDIO PROCÉDURAL (WEB AUDIO API)
   ========================================================================= */
// Volumes 0..1, set by the common pause menu (Salle.init, onVolume)
const volume = { music: 0.4, sfx: 0.7 };

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.musicTimer = null;
    this.noteIdx = 0;
  }

  ensureCtx() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume();
    }
  }

  playTone(freq, duration, type = "triangle", gainVal = 0.2, slideTo = null) {
    if (volume.sfx <= 0.01) return;
    this.ensureCtx();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + duration);
    }
    const vol = gainVal * volume.sfx;
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  sfxJump() { this.playTone(230, 0.13, "square", 0.14, 460); }
  sfxShoot() { this.playTone(540, 0.11, "triangle", 0.22, 180); }
  sfxDodge() { this.playTone(340, 0.12, "sine", 0.18, 620); }
  sfxCatch() {
    this.playTone(587.33, 0.08, "triangle", 0.25);
    setTimeout(() => this.playTone(880, 0.14, "triangle", 0.25), 60);
  }
  sfxHit() { this.playTone(150, 0.22, "sawtooth", 0.28, 45); }
  sfxExplosion() { this.playTone(110, 0.4, "sawtooth", 0.35, 28); }
  sfxCoin() {
    this.playTone(987.77, 0.07, "sine", 0.2);
    setTimeout(() => this.playTone(1318.51, 0.14, "sine", 0.2), 65);
  }
  sfxShieldBreak() { this.playTone(420, 0.2, "sawtooth", 0.22, 140); }

  startMusic(isBoss = false) {
    this.stopMusic();
    const scale = isBoss
      ? [146.83, 155.56, 174.61, 220.00, 233.08, 293.66, 220.00, 174.61]
      : [220.00, 261.63, 293.66, 329.63, 392.00, 329.63, 293.66, 261.63];

    this.musicTimer = setInterval(() => {
      if (game.state !== "playing" || volume.music <= 0.01) return;
      this.ensureCtx();
      if (!this.ctx) return;
      const freq = scale[this.noteIdx % scale.length];
      this.noteIdx++;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = isBoss ? "sawtooth" : "triangle";
      osc.frequency.setValueAtTime(freq, now);
      const v = 0.055 * volume.music;
      gain.gain.setValueAtTime(v, now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.28);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.3);
    }, isBoss ? 240 : 320);
  }

  stopMusic() {
    if (this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }
}

const sound = new SoundEngine();
