// Autonomous rival kart AI with racing-line apex targeting, corner drift charging,
// opportunistic shortcut ramp routing, hazard dodging, and tactical comeback item use.

import { clamp, v3Dist, wrapAngle } from './math.js';
import { sampleShortcutAtU, sampleTrackAtS } from './tracks.js';

const AI_PROFILES = [
  { skill: 1.00, laneBias: 0.0,  shortcutChance: 0.45, driftAggro: 0.85 },
  { skill: 0.99, laneBias: -3.2, shortcutChance: 0.55, driftAggro: 0.92 },
  { skill: 0.97, laneBias: 3.1,  shortcutChance: 0.40, driftAggro: 0.88 },
  { skill: 0.95, laneBias: -1.8, shortcutChance: 0.35, driftAggro: 0.80 },
  { skill: 0.94, laneBias: 2.2,  shortcutChance: 0.30, driftAggro: 0.78 },
  { skill: 0.92, laneBias: -4.0, shortcutChance: 0.25, driftAggro: 0.74 },
  { skill: 0.90, laneBias: 4.1,  shortcutChance: 0.20, driftAggro: 0.70 },
  { skill: 0.88, laneBias: 0.8,  shortcutChance: 0.20, driftAggro: 0.68 },
];

export function computeAiInput(kart, karts, track, itemSys, dt, rng) {
  const profile = AI_PROFILES[kart.id % AI_PROFILES.length];
  const player = karts[0];

  // Decide whether to dive onto the elevated shortcut ramp.
  const sc = track.shortcut;
  const distToShortcutEntry = sc.entryS - kart.trackS;
  if (distToShortcutEntry > 8 && distToShortcutEntry < 34 && kart._wantsShortcut === undefined) {
    const hasBoost = kart.boostTimer > 0 || kart.item === 'turbo' || kart.item === 'triple_dash';
    kart._wantsShortcut = rng() < (hasBoost ? profile.shortcutChance + 0.32 : profile.shortcutChance);
  } else if (kart.trackT > sc.exitT + 0.03 || kart.trackT < sc.entryT - 0.08) {
    kart._wantsShortcut = undefined;
  }

  let aimPoint;
  let curveAhead = 0;

  if (kart.onShortcut || (kart._wantsShortcut && kart.trackS >= sc.entryS - 28 && kart.trackS <= sc.exitS)) {
    const nextU = kart.onShortcut ? clamp(kart.shortcutU + 0.14, 0, 1) : 0.08;
    const scFrame = sampleShortcutAtU(sc, nextU);
    aimPoint = scFrame.pos;
  } else {
    const lookAhead = 22 + clamp(kart.speed * 0.22, 0, 16);
    const futureFrame = sampleTrackAtS(track, kart.trackS + lookAhead);
    const farFrame = sampleTrackAtS(track, kart.trackS + lookAhead * 1.9);
    curveAhead = farFrame.curvature;

    // Apex cutting: shift toward the inside of upcoming corners.
    let targetLat = profile.laneBias - clamp(curveAhead * 42, -5.5, 5.5);

    // Seek active item crates if empty-handed and nearby.
    if (!kart.item && kart.rouletteTimer <= 0) {
      for (const box of track.itemBoxes) {
        if (!box.active || box.isShortcut) continue;
        const ds = (box.s - kart.trackS + track.totalLength) % track.totalLength;
        if (ds > 8 && ds < 42) {
          targetLat = box.lateral;
          break;
        }
      }
    }

    // Dodge dropped tar hazards ahead.
    for (const h of itemSys.hazards) {
      const d = v3Dist(kart.pos, h.pos);
      if (d < 24) {
        const diffX = h.pos.x - kart.pos.x;
        const diffZ = h.pos.z - kart.pos.z;
        const side = diffX * futureFrame.right.x + diffZ * futureFrame.right.z;
        targetLat = side > 0 ? -5.8 : 5.8;
      }
    }

    targetLat = clamp(targetLat, -track.roadWidth * 0.38, track.roadWidth * 0.38);
    aimPoint = {
      x: futureFrame.pos.x + futureFrame.right.x * targetLat,
      y: futureFrame.pos.y,
      z: futureFrame.pos.z + futureFrame.right.z * targetLat,
    };
  }

  const dx = aimPoint.x - kart.pos.x;
  const dz = aimPoint.z - kart.pos.z;
  const desiredYaw = Math.atan2(dx, dz);
  const yawErr = wrapAngle(desiredYaw - kart.yaw);
  // Convention: steer > 0 turns right (decreases yaw), steer < 0 turns left (increases yaw).
  const steer = clamp(-yawErr * 2.35, -1, 1);

  // Subtle rubber-banding relative to player so pack battles stay exciting.
  let throttle = profile.skill;
  if (player && !player.finished && !kart.isPlayer) {
    const gap = kart.totalProgress - player.totalProgress;
    if (gap > 0.14) throttle = clamp(profile.skill - 0.10, 0.78, 0.96);
    else if (gap < -0.10) throttle = clamp(profile.skill + 0.08, 0.92, 1.04);
  }

  // Drift deliberately on tighter corners to show off sparks and mini-turbos!
  const shouldDrift = !kart.onShortcut && Math.abs(yawErr) > 0.24 && kart.speed > 36 && Math.abs(curveAhead) > 0.04;
  let useItem = false;

  // Smart item usage cooldown so AI uses items at exciting moments.
  if (kart.item && kart.rouletteTimer <= 0) {
    kart._itemDelay = (kart._itemDelay ?? (0.8 + rng() * 1.6)) - dt;
    if (kart._itemDelay <= 0) {
      useItem = true;
      kart._itemDelay = 1.0 + rng() * 1.5;
    }
  } else {
    kart._itemDelay = undefined;
  }

  return {
    throttle: clamp(throttle, 0.72, 1.0),
    brake: 0,
    steer,
    drift: shouldDrift,
    useItem,
  };
}
