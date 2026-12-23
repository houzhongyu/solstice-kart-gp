// Procedural Web Audio API synthesizer for engine RPM, drift tire screech,
// 3-tier mini-turbo chimes, turbo whoosh, item pickups, incoming warnings, and race fanfares.

import { clamp } from './math.js';

export class RaceAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.started = false;
    this.masterGain = null;
    this.engineOsc1 = null;
    this.engineOsc2 = null;
    this.engineGain = null;
    this.engineFilter = null;
    this.driftNoiseGain = null;
    this.driftFilter = null;
    this.lastAlertAt = 0;
  }

  unlock() {
    if (this.started) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    try {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.28;
      this.masterGain.connect(this.ctx.destination);

      // Dual-oscillator warm arcade kart engine.
      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 320;

      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0.0;

      this.engineOsc1 = this.ctx.createOscillator();
      this.engineOsc1.type = 'sawtooth';
      this.engineOsc1.frequency.value = 72;

      this.engineOsc2 = this.ctx.createOscillator();
      this.engineOsc2.type = 'triangle';
      this.engineOsc2.frequency.value = 144;

      this.engineOsc1.connect(this.engineFilter);
      this.engineOsc2.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.masterGain);
      this.engineOsc1.start();
      this.engineOsc2.start();

      // Filtered noise buffer for drift tire screech.
      const len = this.ctx.sampleRate * 1.5;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      const noise = this.ctx.createBufferSource();
      noise.buffer = buf;
      noise.loop = true;

      this.driftFilter = this.ctx.createBiquadFilter();
      this.driftFilter.type = 'bandpass';
      this.driftFilter.frequency.value = 1350;
      this.driftFilter.Q.value = 3.2;

      this.driftNoiseGain = this.ctx.createGain();
      this.driftNoiseGain.gain.value = 0;

      noise.connect(this.driftFilter);
      this.driftFilter.connect(this.driftNoiseGain);
      this.driftNoiseGain.connect(this.masterGain);
      noise.start();

      this.started = true;
    } catch {
      this.started = false;
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.28, this.ctx.currentTime, 0.03);
    }
    return this.muted;
  }

  updateContinuous(playerKart, raceActive) {
    if (!this.started || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (!raceActive || !playerKart) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      this.driftNoiseGain.gain.setTargetAtTime(0, now, 0.06);
      return;
    }

    const speedRatio = clamp(Math.abs(playerKart.speed) / 68, 0, 1.35);
    const boostPitch = playerKart.boostTimer > 0 ? 1.24 : 1.0;
    const baseFreq = (64 + speedRatio * 145) * boostPitch;
    this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.04);
    this.engineOsc2.frequency.setTargetAtTime(baseFreq * 1.99, now, 0.04);
    this.engineFilter.frequency.setTargetAtTime(240 + speedRatio * 980, now, 0.05);
    this.engineGain.gain.setTargetAtTime(0.08 + speedRatio * 0.11, now, 0.05);

    const drifting = playerKart.driftDir !== 0 && !playerKart.airborne && speedRatio > 0.35;
    const driftTarget = drifting ? 0.06 + playerKart.driftTier * 0.025 : 0;
    this.driftFilter.frequency.setTargetAtTime(1150 + playerKart.driftTier * 360, now, 0.05);
    this.driftNoiseGain.gain.setTargetAtTime(driftTarget, now, 0.04);
  }

  playTone(freq, duration = 0.15, type = 'triangle', volume = 0.22, endFreq = null) {
    if (!this.started || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playCountdown(go = false) {
    if (go) {
      this.playTone(880, 0.36, 'sawtooth', 0.26, 1320);
      this.playTone(660, 0.34, 'triangle', 0.22, 880);
    } else {
      this.playTone(440, 0.16, 'triangle', 0.22, 420);
    }
  }

  playDriftTier(tier) {
    const notes = [523.25, 659.25, 880.0];
    const f = notes[clamp(tier - 1, 0, 2)];
    this.playTone(f, 0.14, 'triangle', 0.20, f * 1.15);
  }

  playBoost(power = 1) {
    this.playTone(220 + power * 70, 0.34, 'sawtooth', 0.22, 680 + power * 120);
    this.playTone(440, 0.24, 'sine', 0.16, 920);
  }

  playItemPickup() {
    this.playTone(587, 0.09, 'triangle', 0.20, 784);
    setTimeout(() => this.playTone(880, 0.14, 'triangle', 0.20, 1175), 75);
  }

  playItemUse(kind) {
    if (kind === 'shield') {
      this.playTone(520, 0.24, 'sine', 0.22, 980);
    } else if (kind === 'dart' || kind === 'bomb') {
      this.playTone(620, 0.20, 'sawtooth', 0.20, 260);
    } else if (kind === 'tar') {
      this.playTone(210, 0.16, 'square', 0.15, 110);
    } else {
      this.playBoost(1.3);
    }
  }

  playWarningPing() {
    if (!this.started || !this.ctx || this.muted) return;
    const now = performance.now();
    if (now - this.lastAlertAt < 260) return;
    this.lastAlertAt = now;
    this.playTone(1040, 0.09, 'square', 0.14, 1380);
  }

  playHitSpin() {
    this.playTone(340, 0.36, 'sawtooth', 0.26, 95);
    setTimeout(() => this.playTone(180, 0.24, 'square', 0.18, 70), 90);
  }

  playLapBell(finalLap = false) {
    const seq = finalLap ? [659, 880, 1175] : [587, 880];
    seq.forEach((f, idx) => setTimeout(() => this.playTone(f, 0.18, 'triangle', 0.22), idx * 90));
  }

  playVictoryFanfare() {
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((f, idx) => setTimeout(() => this.playTone(f, 0.42, 'triangle', 0.24), idx * 110));
  }
}
