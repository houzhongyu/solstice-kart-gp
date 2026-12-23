// Deterministic live-engine showcase states (?shot=cover|grid|shortcut|podium)
// using the actual track geometry, karts, items, drift sparks, WebGL2 renderer, and HUD.

import { forwardFromYaw, rightFromYaw, v3Add, v3Scale } from './math.js';
import { DRIFT_TIERS, updateRaceStandings } from './physics.js';
import { sampleShortcutAtU, sampleTrackAtT } from './tracks.js';

function placeKartOnTrack(kart, track, t, lateral, opts = {}) {
  const f = sampleTrackAtT(track, t);
  kart.pos = v3Add(f.pos, v3Scale(f.right, lateral));
  kart.groundY = f.pos.y;
  kart.yaw = f.yaw + (opts.yawOffset ?? 0);
  kart.pitch = opts.pitch ?? 0;
  kart.roll = opts.roll ?? f.bank;
  kart.speed = opts.speed ?? 58;
  kart.steerVisual = opts.steerVisual ?? 0;
  kart.driftDir = opts.driftDir ?? 0;
  kart.driftAngle = opts.driftAngle ?? 0;
  kart.driftTier = opts.driftTier ?? 0;
  kart.driftTime = opts.driftTime ?? 0;
  kart.boostTimer = opts.boostTimer ?? 0;
  kart.boostColor = opts.boostColor ?? [1.0, 0.72, 0.16];
  kart.shieldTimer = opts.shieldTimer ?? 0;
  kart.lap = opts.lap ?? 2;
  kart.trackT = t;
  kart.trackS = t * track.totalLength;
  kart.lateral = lateral;
  kart.totalProgress = (kart.lap - 1) + t;
  kart.airborne = Boolean(opts.airborne);
  kart.onShortcut = Boolean(opts.onShortcut);
  if (opts.item !== undefined) {
    kart.item = opts.item;
    kart.itemCharges = opts.itemCharges ?? 1;
  }
}

export function applyShowcaseShot(shotName, state, renderer, hud) {
  const { track, karts, itemSys } = state;
  renderer.clearEffects();
  itemSys.projectiles.length = 0;
  itemSys.hazards.length = 0;
  itemSys.bursts.length = 0;
  itemSys.warnings.length = 0;

  // Ensure every item box is visibly active & glowing.
  for (const b of track.itemBoxes) {
    b.active = true;
    b.respawnTimer = 0;
  }

  if (shotName === 'grid') {
    // Shot 2: All 8 vivid karts launching off the Starting Grid under the Checkered Gantry & Grandstands!
    state.mode = 'countdown';
    state.countdownLight = 'go';
    state.raceTime = 0.0;
    for (let i = 0; i < karts.length; i++) {
      const slot = track.gridSlots[i];
      const k = karts[i];
      k.pos = { ...slot.pos };
      k.groundY = slot.pos.y;
      k.yaw = slot.yaw;
      k.speed = 18;
      k.lap = 1;
      k.trackT = slot.s / track.totalLength;
      k.trackS = slot.s;
      k.lateral = slot.lateral;
      k.totalProgress = -1 + k.trackT;
      k.boostTimer = 0.9;
      k.boostColor = [1.0, 0.72, 0.14];
      k.driftDir = 0;
      k.item = null;
    }
    updateRaceStandings(karts);
    hud.setModeVisibility('countdown');
    hud.setCenterCallout('GO!!', 'callout-go');

    // Low heroic chase angle right behind Row 4 so all 8 distinct colorful karts look bold & punchy!
    const fBack = sampleTrackAtT(track, 0.953);
    const fAhead = sampleTrackAtT(track, 0.008);
    state.cameraOverride = {
      pos: {
        x: fBack.pos.x + fBack.right.x * 0.5,
        y: fBack.pos.y + 4.7,
        z: fBack.pos.z + fBack.right.z * 0.5,
      },
      target: {
        x: fAhead.pos.x,
        y: fAhead.pos.y + 2.6,
        z: fAhead.pos.z,
      },
      fov: 56,
    };
    renderer.time = 2.4;
    return true;
  }

  if (shotName === 'cover') {
    // Shot 1 (COVER): Sunlit Coastal Hairpin Tier-3 Drift Overtake beside Lighthouse & Glowing '?' Item Crates!
    state.mode = 'racing';
    state.countdownLight = 'go';
    state.raceTime = 46.8;

    const player = karts[0];
    // Player is 2ND aggressively diving inside 1ST around the sweeping coastal lighthouse bend!
    placeKartOnTrack(player, track, 0.308, 1.4, {
      speed: 68,
      steerVisual: 0.72,
      driftDir: 1,
      driftAngle: 0.36,
      driftTier: 3,
      driftTime: 2.08,
      boostTimer: 1.15,
      boostColor: [1.0, 0.68, 0.14],
      lap: 2,
      item: 'turbo',
      itemCharges: 1,
    });
    player.boostCount = 6;

    // 1ST (Cobalt Wave) just ahead on outer line, plus 3RD (Solar Gold) & 4TH (Emerald Dash) in wheel-to-wheel pack!
    placeKartOnTrack(karts[1], track, 0.324, -3.5, { speed: 63, driftDir: 1, driftAngle: 0.30, driftTier: 2, driftTime: 1.35, lap: 2 });
    placeKartOnTrack(karts[2], track, 0.319, 4.9,  { speed: 62, driftDir: 1, driftAngle: 0.32, driftTier: 1, driftTime: 0.85, boostTimer: 0.8, boostColor: [1.0, 0.56, 0.12], lap: 2 });
    placeKartOnTrack(karts[3], track, 0.336, -0.4, { speed: 61, lap: 2, shieldTimer: 4.5 });
    placeKartOnTrack(karts[4], track, 0.296, -4.8, { speed: 62, driftDir: 1, driftAngle: 0.26, driftTier: 2, lap: 2 });
    placeKartOnTrack(karts[5], track, 0.270, 2.2,  { speed: 58, lap: 2 });
    placeKartOnTrack(karts[6], track, 0.238, -2.5, { speed: 57, lap: 2 });
    placeKartOnTrack(karts[7], track, 0.195, 1.5,  { speed: 56, lap: 2 });

    // Place 4 glowing '?' item crates right ahead along the sweeping coastal curve at t = 0.345!
    const crateRowF = sampleTrackAtT(track, 0.345);
    for (let j = 0; j < 4; j++) {
      const lat = ((j / 3) - 0.5) * 12.6;
      const bPos = v3Add(crateRowF.pos, v3Scale(crateRowF.right, lat));
      track.itemBoxes[j].pos = { x: bPos.x, y: bPos.y + 1.55, z: bPos.z };
      track.itemBoxes[j].groundY = bPos.y;
      track.itemBoxes[j].active = true;
    }

    // Seed continuous curved asphalt skidmarks behind Player's rear tires!
    for (let step = 20; step >= 0; step--) {
      const fSkid = sampleTrackAtT(track, 0.308 - step * 0.0012);
      const pBase = v3Add(fSkid.pos, v3Scale(fSkid.right, 1.4 - step * 0.08));
      const rVec = rightFromYaw(fSkid.yaw + 0.32);
      renderer.addSkidPair(
        { x: pBase.x - rVec.x * 0.96, y: pBase.y + 0.05, z: pBase.z - rVec.z * 0.96 },
        { x: pBase.x + rVec.x * 0.96, y: pBase.y + 0.05, z: pBase.z + rVec.z * 0.96 },
        fSkid.yaw + 0.32,
      );
    }

    // Spray sharp electric purple & blazing orange spark streaks BACK & OUT from outer rear tires (never obscuring chassis!).
    const visYaw = player.yaw + player.driftAngle;
    const back = forwardFromYaw(visYaw);
    const right = rightFromYaw(visYaw);
    for (const side of [-1.06, 1.06]) {
      const sp = {
        x: player.pos.x - back.x * 1.55 + right.x * side,
        y: player.pos.y + 0.14,
        z: player.pos.z - back.z * 1.55 + right.z * side,
      };
      const vel = {
        x: -back.x * 12.0 + right.x * (side * 5.2),
        y: 2.6,
        z: -back.z * 12.0 + right.z * (side * 5.2),
      };
      renderer.spawnSparkBurst(sp, DRIFT_TIERS[2].color, 18, 4.4, 0.15, vel);
      renderer.spawnSparkBurst(sp, DRIFT_TIERS[1].color, 12, 3.6, 0.13, vel);
    }

    // Rank player cleanly as 2ND (right behind 1ST Cobalt Wave for maximum overtake tension!).
    player.totalProgress = 1.320;
    karts[1].totalProgress = 1.326;
    karts[2].totalProgress = 1.314;
    karts[3].totalProgress = 1.309;
    updateRaceStandings(karts);
    hud.setModeVisibility('racing');
    hud.setCenterCallout('', '');

    // Crisp low dynamic chase camera showing player's gleaming Crimson kart, Tier-3 spark rays, dual exhaust flames,
    // curving slate asphalt + red-white curbs, rival pack, '?' crates, AND the red-white Solstice Lighthouse!
    const camFwd = forwardFromYaw(player.yaw);
    const camRight = rightFromYaw(player.yaw);
    state.cameraOverride = {
      pos: {
        x: player.pos.x - camFwd.x * 8.4 - camRight.x * 2.2,
        y: player.pos.y + 3.65,
        z: player.pos.z - camFwd.z * 8.4 - camRight.z * 2.2,
      },
      target: {
        x: player.pos.x + camFwd.x * 16.0 + camRight.x * 3.0,
        y: player.pos.y + 2.0,
        z: player.pos.z + camFwd.z * 16.0 + camRight.z * 3.0,
      },
      fov: 62,
    };
    renderer.time = 5.2;
    return true;
  }

  if (shotName === 'shortcut') {
    // Shot 3: Elevated Golden Shortcut Sky-Ramp Jump + Comeback Items + Pre-Hit Threat Telegraphs!
    state.mode = 'racing';
    state.countdownLight = 'go';
    state.raceTime = 58.4;

    const sc = track.shortcut;
    const scLaunch = sampleShortcutAtU(sc, 0.35);
    const scLand = sampleShortcutAtU(sc, 0.78);
    const player = karts[0];
    player.pos = { x: scLaunch.pos.x, y: scLaunch.pos.y + 1.8, z: scLaunch.pos.z };
    player.groundY = scLaunch.pos.y;
    player.yaw = scLaunch.yaw;
    player.pitch = -0.22;
    player.roll = -0.05;
    player.speed = 76;
    player.airborne = true;
    player.onShortcut = true;
    player.shortcutU = 0.35;
    player.boostTimer = 1.4;
    player.boostColor = [0.14, 0.94, 1.0];
    player.shieldTimer = 6.0;
    player.lap = 3;
    player.trackT = 0.295;
    player.trackS = 0.295 * track.totalLength;
    player.totalProgress = 2.34;
    player.item = 'triple_dash';
    player.itemCharges = 2;

    // Rival karts ahead on shortcut landing & racing below on main asphalt curve!
    const rival1 = karts[1];
    rival1.pos = { x: scLand.pos.x, y: scLand.pos.y + 0.1, z: scLand.pos.z };
    rival1.groundY = scLand.pos.y;
    rival1.yaw = scLand.yaw;
    rival1.speed = 61;
    rival1.lap = 3;
    rival1.totalProgress = 2.38;
    rival1.onShortcut = true;

    placeKartOnTrack(karts[2], track, 0.31, 0.5,  { speed: 57, lap: 3 });
    placeKartOnTrack(karts[3], track, 0.34, -2.5, { speed: 58, lap: 3 });
    placeKartOnTrack(karts[4], track, 0.28, 3.0,  { speed: 56, lap: 3 });
    placeKartOnTrack(karts[5], track, 0.36, 2.2,  { speed: 57, lap: 3 });
    placeKartOnTrack(karts[6], track, 0.25, -1.0, { speed: 55, lap: 3 });
    placeKartOnTrack(karts[7], track, 0.22, 1.8,  { speed: 54, lap: 3 });

    // Active Homing Solar Dart streaking toward rival + Ember Bomb arcing onto bright pulsing blast ring!
    const dartPos = sampleShortcutAtU(sc, 0.57).pos;
    itemSys.projectiles.push({
      kind: 'solar_dart',
      ownerId: player.id,
      targetId: rival1.id,
      pos: { x: dartPos.x, y: dartPos.y + 1.5, z: dartPos.z },
      yaw: scLaunch.yaw,
      speed: 86,
      s: 0.34 * track.totalLength,
      lateral: 0,
      life: 4,
      age: 0.4,
      color: [1.0, 0.22, 0.28],
    });
    const bombLand = sampleShortcutAtU(sc, 0.74).pos;
    itemSys.projectiles.push({
      kind: 'ember_bomb',
      ownerId: karts[2].id,
      targetId: -1,
      startPos: { ...karts[2].pos },
      landPos: { x: bombLand.x, y: bombLand.y + 0.1, z: bombLand.z },
      pos: { x: bombLand.x, y: bombLand.y + 4.4, z: bombLand.z },
      blastRadius: 6.0,
      flightDur: 1.0,
      age: 0.55,
      life: 1.0,
      detonated: false,
      color: [1.0, 0.48, 0.12],
    });
    itemSys.warnings.push(
      {
        kind: 'solar_dart',
        targetId: player.id,
        pos: { x: dartPos.x, y: dartPos.y + 1.6, z: dartPos.z },
        targetPos: rival1.pos,
        dist: 24,
        urgency: 0.85,
        label: 'INCOMING SOLAR DART & BLAST ZONE!',
      },
      {
        kind: 'ember_bomb',
        targetId: rival1.id,
        pos: { x: bombLand.x, y: bombLand.y + 0.6, z: bombLand.z },
        targetPos: rival1.pos,
        dist: 12,
        urgency: 0.75,
        label: 'EMBER BOMB BLAST ZONE!',
      },
    );

    const launchBack = forwardFromYaw(player.yaw);
    const launchVel = { x: -launchBack.x * 11, y: 1.8, z: -launchBack.z * 11 };
    renderer.spawnSparkBurst(
      { x: player.pos.x - launchBack.x * 1.6, y: player.pos.y + 0.4, z: player.pos.z - launchBack.z * 1.6 },
      [0.16, 0.94, 1.0], 18, 4.2, 0.16, launchVel,
    );

    updateRaceStandings(karts);
    hud.setModeVisibility('racing');
    // Keep upper center uncluttered so the pulsing INCOMING warning banner & Shortcut Arch sign read crisply!
    hud.setCenterCallout('', '');

    const fwd = forwardFromYaw(player.yaw);
    const right = rightFromYaw(player.yaw);
    state.cameraOverride = {
      pos: {
        x: player.pos.x - fwd.x * 10.2 + right.x * 2.6,
        y: player.pos.y + 4.0,
        z: player.pos.z - fwd.z * 10.2 + right.z * 2.6,
      },
      target: {
        x: player.pos.x + fwd.x * 17.5,
        y: player.pos.y + 0.8,
        z: player.pos.z + fwd.z * 17.5,
      },
      fov: 65,
    };
    renderer.time = 8.6;
    return true;
  }

  if (shotName === 'podium') {
    // Shot 4: Sunlit Checkered Flag Finish & 3D Gold/Silver/Bronze Winner's Podium with Confetti!
    state.mode = 'podium';
    state.raceTime = 73.4;
    const baseTimes = [73.4, 74.8, 76.1, 77.5, 78.9, 80.2, 81.7, 83.4];
    for (let i = 0; i < karts.length; i++) {
      karts[i].finished = true;
      karts[i].finishTime = baseTimes[i];
      karts[i].rank = i + 1;
      karts[i].lap = track.laps;
    }
    karts[0].bestLapTime = 23.6;
    karts[0].boostCount = 11;
    karts[0].hitsLanded = 4;

    const standings = [...karts];
    state.podiumWinners = standings.slice(0, 3);
    const sf = sampleTrackAtT(track, 0.015);
    renderer.seedPodiumConfetti(sf.pos);
    hud.populatePodium(standings, karts[0], track);
    hud.setModeVisibility('podium');
    hud.setCenterCallout('', '');

    // Camera stands ahead on the sunlit asphalt looking straight back at the 3D Gold/Silver/Bronze Podium
    // + Checkered Finish Gantry Arch + Grandstands + Blue Sky, framing all 3 podium karts with generous breathing room on the left 60%!
    const fwd = forwardFromYaw(sf.yaw);
    const right = rightFromYaw(sf.yaw);
    state.cameraOverride = {
      pos: {
        x: sf.pos.x + fwd.x * 20.6 - right.x * 5.0,
        y: sf.pos.y + 5.6,
        z: sf.pos.z + fwd.z * 20.6 - right.z * 5.0,
      },
      target: {
        x: sf.pos.x - right.x * 5.2,
        y: sf.pos.y + 3.0,
        z: sf.pos.z - right.z * 5.2,
      },
      fov: 50,
    };
    renderer.time = 12.1;
    return true;
  }

  return false;
}
