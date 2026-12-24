// Main game controller for Solstice Kart GP: keyboard & mouse controls, title & track selection,
// 3-2-1-GO grid countdown, 3-lap Grand Prix loop, winner's podium transition, and offline playability.

import { computeAiInput } from './ai.js';
import { RaceAudio } from './audio.js';
import { RaceHud } from './hud.js';
import { clearItemSystem, createItemSystem, stepItemSystem, useKartItem } from './items.js';
import { createRng } from './math.js';
import { createKart, resolveKartCollisions, stepKartPhysics, triggerBoost, updateRaceStandings } from './physics.js';
import { Renderer3D } from './renderer3d.js';
import { applyShowcaseShot } from './shots.js';
import { buildTrack, RACER_ROSTER, sampleTrackAtT, TRACK_DEFS } from './tracks.js';

class SolsticeKartGame {
  constructor() {
    this.canvas = document.getElementById('gameCanvas');
    this.renderer = new Renderer3D(this.canvas);
    this.hud = new RaceHud();
    this.audio = new RaceAudio();
    this.itemSys = createItemSystem();
    this.rng = createRng(20261223);

    this.keys = new Set();
    this.useItemPressed = false;
    this.selectedTrackIndex = 0;
    this.cameraModes = ['chase', 'wide', 'bumper'];
    this.cameraModeIndex = 0;
    this.renderer.cameraMode = 'chase';

    this.state = {
      track: null,
      karts: [],
      itemSys: this.itemSys,
      mode: 'title', // title | countdown | racing | podium
      raceTime: 0,
      countdownTimer: 0,
      countdownLight: 'off',
      lastCountdownStep: 4,
      podiumWinners: [],
      cameraOverride: null,
      autoPlay: false,
    };

    this.bindInputs();
    this.renderTrackCards();
    this.loadCircuit(0, 'title');

    // Support optional deterministic showcase query (?shot=cover|grid|shortcut|podium) or ?track=0|1|2.
    const params = new URLSearchParams(window.location.search);
    const trackParam = Number(params.get('track'));
    if (Number.isInteger(trackParam) && trackParam >= 0 && trackParam < TRACK_DEFS.length) {
      this.loadCircuit(trackParam, 'title');
    }
    const shotParam = params.get('shot');
    if (shotParam) {
      applyShowcaseShot(shotParam, this.state, this.renderer, this.hud);
      this.renderer.updateCamera(this.state.karts[0], this.state.mode, this.state.track, 0.016, this.state.cameraOverride);
      this.renderer.render(this.state);
      this.hud.update(this.state, this.renderer);
    }

    // Expose safe read/testing handle on window for headless QA verification.
    window.__solsticeGame = this;

    this.lastFrameAt = performance.now();
    requestAnimationFrame((now) => this.loop(now));
  }

  renderTrackCards() {
    const container = document.getElementById('trackCards');
    if (!container) return;
    container.innerHTML = TRACK_DEFS.map((t, idx) => `
      <button class="track-card ${idx === this.selectedTrackIndex ? 'active' : ''}" data-track="${idx}">
        <div class="track-badge">CIRCUIT ${idx + 1}</div>
        <div class="track-name">${t.name}</div>
        <div class="track-sub">${t.subtitle}</div>
        <div class="track-meta">3 LAPS · ${t.shortcutSpec.label}</div>
      </button>
    `).join('');

    container.querySelectorAll('.track-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.track);
        this.selectedTrackIndex = idx;
        container.querySelectorAll('.track-card').forEach((b) => b.classList.toggle('active', Number(b.dataset.track) === idx));
        this.loadCircuit(idx, 'title');
      });
    });
  }

  loadCircuit(trackIndex, targetMode = 'title') {
    this.selectedTrackIndex = trackIndex % TRACK_DEFS.length;
    const track = buildTrack(this.selectedTrackIndex);
    this.state.track = track;
    this.renderer.loadTrack(track);
    clearItemSystem(this.itemSys);
    this.rng = createRng(20261223 + this.selectedTrackIndex * 919);

    this.state.karts = RACER_ROSTER.map((_, i) => createKart(i, track));
    this.state.raceTime = 0;
    this.state.cameraOverride = null;
    this.state.podiumWinners = [];
    this.state.mode = targetMode;
    this.state.countdownTimer = 3.2;
    this.state.countdownLight = 'red';
    this.state.lastCountdownStep = 4;

    this.renderer.snapCameraToKart(this.state.karts[0]);
    this.hud.setModeVisibility(targetMode);
    this.hud.setCenterCallout('', '');
  }

  startRace(trackIndex = this.selectedTrackIndex) {
    this.audio.unlock();
    this.loadCircuit(trackIndex, 'countdown');
    this.hud.setCenterCallout('3', 'callout-count');
    this.audio.playCountdown(false);
  }

  bindInputs() {
    window.addEventListener('keydown', (e) => {
      const code = e.code;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
        e.preventDefault();
      }
      this.keys.add(code);
      this.audio.unlock();

      if (code === 'KeyE' || code === 'KeyF' || code === 'Enter') {
        if (this.state.mode === 'title') {
          this.startRace(this.selectedTrackIndex);
        } else if (this.state.mode === 'racing') {
          this.useItemPressed = true;
        }
      }
      if (code === 'KeyR' && (this.state.mode === 'racing' || this.state.mode === 'podium')) {
        this.startRace(this.selectedTrackIndex);
      }
      if (code === 'KeyM') {
        const muted = this.audio.toggleMute();
        const btn = document.getElementById('btnMute');
        if (btn) btn.textContent = muted ? '🔇 MUTED' : '🔊 AUDIO';
      }
      if (code === 'KeyC') {
        this.cycleCameraMode();
      }
      if (code === 'Digit1') this.startRace(0);
      if (code === 'Digit2') this.startRace(1);
      if (code === 'Digit3') this.startRace(2);
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    this.canvas.addEventListener('mousedown', () => {
      this.audio.unlock();
      if (this.state.mode === 'racing') {
        this.useItemPressed = true;
      }
    });

    document.getElementById('btnStartRace')?.addEventListener('click', () => {
      this.startRace(this.selectedTrackIndex);
    });
    document.getElementById('btnRestart')?.addEventListener('click', () => {
      this.startRace(this.selectedTrackIndex);
    });
    document.getElementById('btnNextTrack')?.addEventListener('click', () => {
      this.startRace((this.selectedTrackIndex + 1) % TRACK_DEFS.length);
    });
    document.getElementById('btnPlayAgain')?.addEventListener('click', () => {
      this.startRace(this.selectedTrackIndex);
    });
    document.getElementById('btnMute')?.addEventListener('click', (e) => {
      this.audio.unlock();
      const muted = this.audio.toggleMute();
      e.currentTarget.textContent = muted ? '🔇 MUTED' : '🔊 AUDIO';
    });
    document.getElementById('btnMenu')?.addEventListener('click', () => {
      this.loadCircuit(this.selectedTrackIndex, 'title');
    });
    document.getElementById('btnCam')?.addEventListener('click', () => {
      this.cycleCameraMode();
    });
  }

  cycleCameraMode() {
    this.cameraModeIndex = (this.cameraModeIndex + 1) % this.cameraModes.length;
    const mode = this.cameraModes[this.cameraModeIndex];
    this.renderer.cameraMode = mode;
    const btn = document.getElementById('btnCam');
    if (btn) btn.textContent = `📷 ${mode.toUpperCase()}`;
    return mode;
  }

  readPlayerInput(dt) {
    if (this.state.autoPlay) {
      return computeAiInput(this.state.karts[0], this.state.karts, this.state.track, this.itemSys, dt, this.rng);
    }
    const throttle = (this.keys.has('KeyW') || this.keys.has('ArrowUp')) ? 1 : 0;
    const brake = (this.keys.has('KeyS') || this.keys.has('ArrowDown')) ? 1 : 0;
    const left = (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) ? 1 : 0;
    const right = (this.keys.has('KeyD') || this.keys.has('ArrowRight')) ? 1 : 0;
    const drift = this.keys.has('Space') || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const useItem = this.useItemPressed;
    this.useItemPressed = false;
    return { throttle, brake, steer: right - left, drift, useItem };
  }

  enterPodium() {
    const standings = updateRaceStandings(this.state.karts);
    this.state.podiumWinners = standings.slice(0, 3);
    this.state.mode = 'podium';
    this.state.cameraOverride = null;
    const sf = sampleTrackAtT(this.state.track, 0.015);
    this.renderer.seedPodiumConfetti(sf.pos);
    this.hud.populatePodium(standings, this.state.karts[0], this.state.track);
    this.hud.setModeVisibility('podium');
    this.hud.setCenterCallout('', '');
  }

  step(dt) {
    const s = this.state;
    const events = {
      onDriftTrack: (kart, rearL, rearR) => {
        this.renderer.addSkidPair(rearL, rearR, kart.yaw);
      },
      onDriftBoost: (kart, tierSpec) => {
        this.renderer.spawnSparkBurst(kart.pos, tierSpec.color, 18, 6.8, 0.30);
      },
      onBoostPad: (kart) => {
        this.renderer.spawnSparkBurst(kart.pos, [0.16, 0.94, 1.0], 14, 5.8, 0.28);
      },
      onBoxBreak: (pos) => {
        this.renderer.spawnSparkBurst(pos, [1.0, 0.85, 0.16], 16, 6.2, 0.30);
      },
      onItemBurst: (pos, color, scale) => {
        this.renderer.spawnSparkBurst(pos, color, 22, scale * 1.6, 0.34);
      },
      onLapComplete: (kart) => {
        if (kart.isPlayer) {
          const isFinal = kart.lap === s.track.laps;
          this.hud.setCenterCallout(isFinal ? 'FINAL LAP!' : `LAP ${kart.lap} / ${s.track.laps}`, isFinal ? 'callout-final' : 'callout-lap');
          setTimeout(() => {
            if (this.state.mode === 'racing') this.hud.setCenterCallout('', '');
          }, 1500);
        }
      },
      onKartFinish: (kart) => {
        if (kart.isPlayer) {
          this.hud.setCenterCallout('FINISH!', 'callout-go');
          setTimeout(() => {
            if (this.state.mode === 'racing') this.enterPodium();
          }, 1100);
        }
      },
    };

    if (s.mode === 'countdown' && !s.cameraOverride) {
      s.countdownTimer -= dt;
      const stepNum = Math.ceil(s.countdownTimer);
      if (s.countdownTimer > 2.0) {
        s.countdownLight = 'red';
      } else if (s.countdownTimer > 1.0) {
        s.countdownLight = 'red2';
      } else if (s.countdownTimer > 0.0) {
        s.countdownLight = 'amber';
      } else {
        s.countdownLight = 'go';
      }

      if (stepNum < s.lastCountdownStep && stepNum >= 1 && stepNum <= 3) {
        s.lastCountdownStep = stepNum;
        this.hud.setCenterCallout(String(stepNum), 'callout-count');
        this.audio.playCountdown(false);
      }

      if (s.countdownTimer <= 0) {
        s.mode = 'racing';
        s.countdownLight = 'go';
        this.hud.setCenterCallout('GO!!', 'callout-go');
        this.audio.playCountdown(true);
        // Reward well-timed start throttle with a crisp launch boost!
        const player = s.karts[0];
        if (this.keys.has('KeyW') || this.keys.has('ArrowUp') || s.autoPlay) {
          triggerBoost(player, 0.9, 20, [1.0, 0.78, 0.16], false);
        }
        setTimeout(() => {
          if (this.state.mode === 'racing') this.hud.setCenterCallout('', '');
        }, 1050);
      }
    } else if (s.mode === 'racing' && !s.cameraOverride) {
      s.raceTime += dt;
      for (const kart of s.karts) {
        const inp = kart.isPlayer
          ? this.readPlayerInput(dt)
          : computeAiInput(kart, s.karts, s.track, this.itemSys, dt, this.rng);
        if (inp.useItem) {
          useKartItem(kart, s.karts, s.track, this.itemSys, this.audio, events);
        }
        stepKartPhysics(kart, inp, s.track, dt, s.raceTime, events, this.audio);
      }
      resolveKartCollisions(s.karts);
      stepItemSystem(this.itemSys, s.karts, s.track, dt, this.rng, this.audio, events);
      updateRaceStandings(s.karts);
    }

    this.renderer.stepEffects(dt, s.karts);
    this.renderer.updateCamera(s.karts[0], s.mode, s.track, dt, s.cameraOverride);
    this.audio.updateContinuous(s.karts[0], s.mode === 'racing' && !s.cameraOverride);
  }

  loop(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameAt) / 1000));
    this.lastFrameAt = now;
    this.step(dt);
    this.renderer.render(this.state);
    this.hud.update(this.state, this.renderer);
    requestAnimationFrame((t) => this.loop(t));
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new SolsticeKartGame();
});
