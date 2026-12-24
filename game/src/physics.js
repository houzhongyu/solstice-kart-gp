// Arcade kart physics: responsive steering, hop-to-drift with 3-tier mini-turbo charges
// (Blue -> Orange -> Purple), boost surges, shortcut ramp jumps, kart bumping, lap tracking,
// and exact 360-degree single-spin hit reactions.

import { clamp, easeInOutCubic, forwardFromYaw, lerp, rightFromYaw, TAU, v3Dist, wrapAngle } from './math.js';
import { projectToShortcut, projectToTrack, RACER_ROSTER } from './tracks.js';

export const DRIFT_TIERS = [
  { tier: 1, time: 0.50, boostDur: 0.85, boostBonus: 18, color: [0.18, 0.72, 1.00], label: 'MINI-TURBO' },
  { tier: 2, time: 1.20, boostDur: 1.35, boostBonus: 24, color: [1.00, 0.56, 0.10], label: 'SUPER-TURBO' },
  { tier: 3, time: 2.00, boostDur: 1.95, boostBonus: 31, color: [0.84, 0.25, 1.00], label: 'ULTRA-TURBO' },
];

export const KART_SPEC = {
  maxSpeed: 58,
  reverseSpeed: -16,
  accel: 39,
  brakeDecel: 54,
  coastDrag: 15,
  offroadFactor: 0.62,
  steerRate: 2.25,
  driftSteerBase: 1.48,
  driftSteerBonus: 0.92,
  gravity: 34,
  hopVel: 8.6,
  spinDuration: 0.68,
  invulnDuration: 1.35,
};

export function createKart(rosterIndex, track) {
  const profile = RACER_ROSTER[rosterIndex];
  const slot = track.gridSlots[rosterIndex];
  return {
    id: profile.id,
    name: profile.name,
    tag: profile.tag,
    color: profile.color,
    accent: profile.accent,
    visor: profile.visor,
    isPlayer: profile.isPlayer,

    // Spatial state
    pos: { x: slot.pos.x, y: slot.pos.y, z: slot.pos.z },
    groundY: slot.pos.y,
    vy: 0,
    yaw: slot.yaw,
    pitch: 0,
    roll: 0,
    speed: 0,
    steerVisual: 0,
    wheelSpin: 0,
    airborne: false,
    onShortcut: false,
    shortcutU: 0,

    // Drift & boost state
    driftDir: 0,       // -1 left drift, +1 right drift, 0 straight
    driftTime: 0,
    driftTier: 0,
    driftAngle: 0,
    hopLock: false,
    boostTimer: 0,
    boostBonus: 0,
    boostColor: [1.0, 0.72, 0.15],
    boostCount: 0,
    comboCount: 0,
    comboTimer: 0,

    // Item & combat state
    item: null,
    itemCharges: 0,
    rouletteTimer: 0,
    rouletteItem: null,
    shieldTimer: 0,
    spinTimer: 0,      // > 0 while performing exact 360-degree hit spin
    spinAngle: 0,
    invulnTimer: 0,
    hitCount: 0,
    hitsLanded: 0,

    // Track progress & race standings
    trackIndex: track.samples.length - 4,
    trackT: slot.s / track.totalLength,
    trackS: slot.s,
    lateral: slot.lateral,
    lap: 1,
    maxCheckpoint: 0,
    totalProgress: -1 + slot.s / track.totalLength,
    rank: rosterIndex + 1,
    finished: false,
    finishTime: 0,
    lapStartTime: 0,
    bestLapTime: Infinity,
    offroad: false,
  };
}

export function triggerBoost(kart, duration, bonus, color = [1.0, 0.74, 0.16], isDriftRelease = false) {
  if (isDriftRelease) {
    kart.comboCount = kart.comboTimer > 0 ? Math.min(9, kart.comboCount + 1) : 1;
    kart.comboTimer = 5.5;
    kart.boostCount++;
  }
  const comboBonus = isDriftRelease ? (kart.comboCount - 1) * 1.8 : 0;
  kart.boostTimer = Math.max(kart.boostTimer, duration);
  kart.boostBonus = Math.max(kart.boostBonus, bonus + comboBonus);
  kart.boostColor = color;
  kart.speed = Math.max(kart.speed, KART_SPEC.maxSpeed + (bonus + comboBonus) * 0.72);
}

export function triggerSingleSpinHit(kart, audio = null) {
  if (kart.invulnTimer > 0 || kart.spinTimer > 0) return false;
  if (kart.shieldTimer > 0) {
    // Aegis Prism Shield absorbs the hit cleanly and fires a counter-boost!
    kart.shieldTimer = 0;
    kart.invulnTimer = 0.85;
    triggerBoost(kart, 1.15, 22, [0.15, 0.92, 1.0], false);
    if (kart.isPlayer && audio) audio.playBoost(1.2);
    return 'shielded';
  }
  kart.spinTimer = KART_SPEC.spinDuration;
  kart.spinAngle = 0;
  kart.invulnTimer = KART_SPEC.invulnDuration;
  kart.speed *= 0.36;
  kart.driftDir = 0;
  kart.driftTime = 0;
  kart.driftTier = 0;
  kart.boostTimer = 0;
  kart.hitCount++;
  if (kart.isPlayer && audio) audio.playHitSpin();
  return true;
}

export function stepKartPhysics(kart, input, track, dt, raceTime, events, audio) {
  const prevT = kart.trackT;

  if (kart.invulnTimer > 0) kart.invulnTimer = Math.max(0, kart.invulnTimer - dt);
  if (kart.shieldTimer > 0) kart.shieldTimer = Math.max(0, kart.shieldTimer - dt);
  if (kart.comboTimer > 0) {
    kart.comboTimer = Math.max(0, kart.comboTimer - dt);
    if (kart.comboTimer <= 0) kart.comboCount = 0;
  }
  if (kart.boostTimer > 0) {
    kart.boostTimer = Math.max(0, kart.boostTimer - dt);
    if (kart.boostTimer <= 0) kart.boostBonus = 0;
  }

  // Exact single 360-degree hit spin animation: smooth ease-in-out from 0 to 2*PI.
  if (kart.spinTimer > 0) {
    kart.spinTimer = Math.max(0, kart.spinTimer - dt);
    const frac = 1 - kart.spinTimer / KART_SPEC.spinDuration;
    kart.spinAngle = easeInOutCubic(frac) * TAU;
    if (kart.spinTimer <= 0) kart.spinAngle = 0;
  } else {
    kart.spinAngle = 0;
  }

  const spinning = kart.spinTimer > 0;
  const throttle = spinning ? 0 : clamp(input.throttle, 0, 1);
  const brake = spinning ? 0 : clamp(input.brake, 0, 1);
  const steer = spinning ? 0 : clamp(input.steer, -1, 1);
  const driftHeld = !spinning && Boolean(input.drift);

  // Determine current top speed with off-road & boost modifiers.
  const boostCap = kart.boostTimer > 0 ? kart.boostBonus : 0;
  const surfaceFactor = (kart.offroad && kart.boostTimer <= 0 && !kart.onShortcut && !kart.airborne)
    ? KART_SPEC.offroadFactor
    : 1.0;
  const topSpeed = (KART_SPEC.maxSpeed + boostCap) * surfaceFactor;

  if (throttle > 0) {
    const accelMul = kart.boostTimer > 0 ? 1.85 : 1.0;
    kart.speed += KART_SPEC.accel * throttle * accelMul * dt;
  } else if (brake > 0) {
    kart.speed -= KART_SPEC.brakeDecel * brake * dt;
  } else {
    if (kart.speed > 0) kart.speed = Math.max(0, kart.speed - KART_SPEC.coastDrag * dt);
    else if (kart.speed < 0) kart.speed = Math.min(0, kart.speed + KART_SPEC.coastDrag * dt);
  }

  if (kart.speed > topSpeed) {
    kart.speed = lerp(kart.speed, topSpeed, Math.min(1, dt * 4.5));
  }
  kart.speed = clamp(kart.speed, KART_SPEC.reverseSpeed, KART_SPEC.maxSpeed + 36);

  // Hop-to-Drift state machine with 3 charge tiers.
  if (driftHeld && !kart.hopLock && !kart.airborne && kart.speed > 20) {
    kart.hopLock = true;
    kart.vy = Math.max(kart.vy, KART_SPEC.hopVel);
    kart.airborne = true;
    if (Math.abs(steer) > 0.14) {
      kart.driftDir = steer > 0 ? 1 : -1;
      kart.driftTime = 0;
      kart.driftTier = 0;
    }
  } else if (driftHeld && kart.driftDir === 0 && !kart.airborne && kart.speed > 22 && Math.abs(steer) > 0.2) {
    kart.driftDir = steer > 0 ? 1 : -1;
    kart.driftTime = 0;
    kart.driftTier = 0;
  }

  if (!driftHeld) {
    kart.hopLock = false;
    if (kart.driftDir !== 0) {
      if (kart.driftTier > 0) {
        const tierSpec = DRIFT_TIERS[kart.driftTier - 1];
        triggerBoost(kart, tierSpec.boostDur, tierSpec.boostBonus, tierSpec.color, true);
        if (events) events.onDriftBoost?.(kart, tierSpec);
        if (kart.isPlayer && audio) audio.playBoost(0.9 + kart.driftTier * 0.25);
      }
      kart.driftDir = 0;
      kart.driftTime = 0;
      kart.driftTier = 0;
    }
  } else if (kart.driftDir !== 0 && kart.speed < 16) {
    kart.driftDir = 0;
    kart.driftTime = 0;
    kart.driftTier = 0;
  }

  // Turning & drift charge accumulation (counter-steering widens arc; steering in charges faster).
  const speedTurnFactor = clamp(Math.abs(kart.speed) / 24, 0.25, 1.0);
  if (kart.driftDir !== 0) {
    const insideFactor = clamp(0.65 + steer * kart.driftDir * 0.55, 0.15, 1.25);
    const turnDelta = kart.driftDir * (KART_SPEC.driftSteerBase * insideFactor + KART_SPEC.driftSteerBonus * 0.22) * speedTurnFactor;
    kart.yaw = wrapAngle(kart.yaw - turnDelta * dt);
    kart.driftAngle = lerp(kart.driftAngle, kart.driftDir * (0.28 + insideFactor * 0.16), Math.min(1, dt * 9));

    if (!kart.airborne) {
      const prevTier = kart.driftTier;
      kart.driftTime += dt * (0.72 + insideFactor * 0.58);
      if (kart.driftTime >= DRIFT_TIERS[2].time) kart.driftTier = 3;
      else if (kart.driftTime >= DRIFT_TIERS[1].time) kart.driftTier = 2;
      else if (kart.driftTime >= DRIFT_TIERS[0].time) kart.driftTier = 1;
      if (kart.driftTier > prevTier && kart.isPlayer && audio) {
        audio.playDriftTier(kart.driftTier);
      }
    }
  } else {
    const dirSign = kart.speed >= -0.5 ? 1 : -1;
    kart.yaw = wrapAngle(kart.yaw - steer * KART_SPEC.steerRate * speedTurnFactor * dirSign * dt);
    kart.driftAngle = lerp(kart.driftAngle, 0, Math.min(1, dt * 10));
  }

  kart.steerVisual = lerp(kart.steerVisual, steer, Math.min(1, dt * 12));
  kart.wheelSpin += kart.speed * dt * 1.45;

  // Horizontal integration.
  const fwd = forwardFromYaw(kart.yaw);
  kart.pos.x += fwd.x * kart.speed * dt;
  kart.pos.z += fwd.z * kart.speed * dt;

  // Project onto main track and check elevated shortcut ramp corridor.
  const proj = projectToTrack(track, kart.pos, kart.trackIndex);
  const scProj = projectToShortcut(track.shortcut, kart.pos);

  let targetGroundY = proj.frame.pos.y;
  let targetPitch = -Math.asin(clamp(proj.frame.tangent.y, -0.5, 0.5));
  let targetRoll = proj.frame.bank;
  kart.onShortcut = false;

  if (scProj.onCorridor) {
    kart.onShortcut = true;
    kart.shortcutU = scProj.u;
    if (!scProj.sample.isGap) {
      targetGroundY = scProj.sample.pos.y;
      targetPitch = -Math.asin(clamp(scProj.sample.tangent.y, -0.6, 0.6));
      targetRoll = 0;
      // Auto-launch upward right at the ramp lip!
      if (scProj.u > track.shortcut.gapStart - 0.08 && scProj.u <= track.shortcut.gapStart && !kart.airborne && kart.speed > 26) {
        kart.vy = 14.5 + clamp((kart.speed - 38) * 0.24, 0, 8);
        kart.airborne = true;
        triggerBoost(kart, 1.0, 22, [0.16, 0.94, 1.0], false);
        if (kart.isPlayer && audio) audio.playBoost(1.25);
      }
    } else {
      // Airborne over the shortcut cove/gorge gap: keep kart aloft smoothly onto the far lip!
      targetGroundY = scProj.sample.pos.y - 2.6;
    }
  }

  // Soft outer safety barrier so karts stay inside the scenic corridor and never fall out of the world.
  const maxLat = kart.onShortcut ? track.shortcut.width * 0.52 : proj.frame.width * 0.92;
  const roadHalf = proj.frame.width * 0.5;
  kart.offroad = !kart.onShortcut && Math.abs(proj.lateral) > roadHalf + 1.1;

  if (!kart.onShortcut && Math.abs(proj.lateral) > maxLat) {
    const clampedLat = Math.sign(proj.lateral) * maxLat;
    const edgePos = {
      x: proj.frame.pos.x + proj.frame.right.x * clampedLat,
      z: proj.frame.pos.z + proj.frame.right.z * clampedLat,
    };
    kart.pos.x = edgePos.x;
    kart.pos.z = edgePos.z;
    kart.speed *= 0.88;
    // Gently steer back along track tangent on guardrail brush.
    kart.yaw = wrapAngle(kart.yaw + wrapAngle(proj.frame.yaw - kart.yaw) * 0.35);
  }

  // Vertical integration (hops, ramp jumps, landing).
  if (kart.airborne || kart.pos.y > targetGroundY + 0.08) {
    kart.vy -= KART_SPEC.gravity * dt;
    kart.pos.y += kart.vy * dt;
    if (kart.pos.y <= targetGroundY) {
      kart.pos.y = targetGroundY;
      kart.vy = 0;
      kart.airborne = false;
    } else {
      kart.airborne = true;
    }
  } else {
    kart.pos.y = lerp(kart.pos.y, targetGroundY, Math.min(1, dt * 20));
    kart.vy = 0;
  }
  kart.groundY = targetGroundY;

  // Smooth chassis pitch & roll (including lean into drifts).
  const airPitch = kart.airborne ? clamp(-kart.vy * 0.025, -0.35, 0.32) : targetPitch;
  const driftRoll = kart.driftDir !== 0 ? -kart.driftDir * 0.12 : -steer * 0.06;
  kart.pitch = lerp(kart.pitch, airPitch, Math.min(1, dt * 10));
  kart.roll = lerp(kart.roll, targetRoll + driftRoll, Math.min(1, dt * 10));

  // Update track progress and checkpoint-validated lap counter.
  kart.trackIndex = proj.index;
  kart.trackT = proj.t;
  kart.trackS = proj.s;
  kart.lateral = proj.lateral;

  // Checkpoints at 0.25, 0.50, 0.75 prevent false lap counts from reversing.
  if (proj.t > 0.18 && proj.t < 0.48 && kart.maxCheckpoint === 0) kart.maxCheckpoint = 1;
  if (proj.t >= 0.48 && proj.t < 0.75 && kart.maxCheckpoint === 1) kart.maxCheckpoint = 2;
  if (proj.t >= 0.75 && kart.maxCheckpoint === 2) kart.maxCheckpoint = 3;

  // Detect crossing start/finish line forward (t wraps from > 0.85 to < 0.15).
  if (prevT > 0.84 && proj.t < 0.16 && kart.maxCheckpoint >= 3) {
    const lapDur = raceTime - kart.lapStartTime;
    if (lapDur > 6) {
      kart.bestLapTime = Math.min(kart.bestLapTime, lapDur);
    }
    kart.lapStartTime = raceTime;
    kart.maxCheckpoint = 0;
    if (!kart.finished) {
      if (kart.lap >= track.laps) {
        kart.finished = true;
        kart.finishTime = raceTime;
        if (events) events.onKartFinish?.(kart);
        if (kart.isPlayer && audio) audio.playVictoryFanfare();
      } else {
        kart.lap++;
        if (events) events.onLapComplete?.(kart);
        if (kart.isPlayer && audio) audio.playLapBell(kart.lap === track.laps);
      }
    }
  }

  // Handle start-line pre-zero progress cleanly when sitting behind s = 0 on Lap 1.
  const effectiveT = (kart.lap === 1 && kart.maxCheckpoint === 0 && proj.t > 0.82)
    ? proj.t - 1
    : proj.t;
  kart.totalProgress = (kart.finished ? track.laps + 1 - kart.finishTime * 0.0001 : (kart.lap - 1) + effectiveT);

  // Boost pad detection.
  for (const pad of track.boostPads) {
    const d = v3Dist(kart.pos, pad.pos);
    if (d < 5.6 && Math.abs(kart.pos.y - pad.pos.y) < 3.5) {
      if (kart.boostTimer < 0.65) {
        triggerBoost(kart, 1.15, 25, [0.14, 0.94, 1.0], false);
        if (events) events.onBoostPad?.(kart, pad);
        if (kart.isPlayer && audio) audio.playBoost(1.15);
      }
    }
  }

  // Emit drift sparks & tire skidmarks when drifting cleanly on road.
  if (kart.driftDir !== 0 && !kart.airborne && kart.speed > 20 && events) {
    const right = rightFromYaw(kart.yaw + kart.driftAngle);
    const back = forwardFromYaw(kart.yaw + kart.driftAngle);
    const rearL = {
      x: kart.pos.x - back.x * 1.45 - right.x * 0.95,
      y: kart.pos.y + 0.09,
      z: kart.pos.z - back.z * 1.45 - right.z * 0.95,
    };
    const rearR = {
      x: kart.pos.x - back.x * 1.45 + right.x * 0.95,
      y: kart.pos.y + 0.09,
      z: kart.pos.z - back.z * 1.45 + right.z * 0.95,
    };
    events.onDriftTrack?.(kart, rearL, rearR);
  }
}

export function resolveKartCollisions(karts) {
  const minSep = 2.65;
  for (let i = 0; i < karts.length; i++) {
    for (let j = i + 1; j < karts.length; j++) {
      const a = karts[i];
      const b = karts[j];
      if (Math.abs(a.pos.y - b.pos.y) > 2.4) continue;
      const dx = b.pos.x - a.pos.x;
      const dz = b.pos.z - a.pos.z;
      const distSq = dx * dx + dz * dz;
      if (distSq > 0.0001 && distSq < minSep * minSep) {
        const dist = Math.sqrt(distSq);
        const overlap = (minSep - dist) * 0.52;
        const nx = dx / dist;
        const nz = dz / dist;
        a.pos.x -= nx * overlap;
        a.pos.z -= nz * overlap;
        b.pos.x += nx * overlap;
        b.pos.z += nz * overlap;
        // Mild speed transfer on wheel-to-wheel bump.
        const avg = (a.speed + b.speed) * 0.5;
        a.speed = lerp(a.speed, avg, 0.16);
        b.speed = lerp(b.speed, avg, 0.16);
      }
    }
  }
}

export function updateRaceStandings(karts) {
  const ordered = [...karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.totalProgress - a.totalProgress;
  });
  for (let i = 0; i < ordered.length; i++) {
    ordered[i].rank = i + 1;
  }
  return ordered;
}
