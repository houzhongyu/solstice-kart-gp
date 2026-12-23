// Six comeback-balanced original racing items, glowing item box pickup & roulette,
// pre-hit telegraph threat tracking, homing darts, arcing ember bombs, tar hazards, and prism shields.

import { clamp, forwardFromYaw, lerp, v3Dist } from './math.js';
import { triggerBoost, triggerSingleSpinHit } from './physics.js';
import { sampleTrackAtS } from './tracks.js';

export const ITEM_CATALOG = {
  turbo: {
    id: 'turbo',
    name: 'SUNBURST TURBO',
    short: 'TURBO',
    icon: '⚡',
    color: '#ffbe0b',
    accent: '#ff6d00',
    charges: 1,
    desc: 'Massive instant boost surge',
  },
  triple_dash: {
    id: 'triple_dash',
    name: 'TRIPLE DASH',
    short: 'x3 BOOST',
    icon: '🔥',
    color: '#ff5400',
    accent: '#ffd166',
    charges: 3,
    desc: 'Three rapid boost charges',
  },
  solar_dart: {
    id: 'solar_dart',
    name: 'SOLAR DART',
    short: 'DART',
    icon: '🎯',
    color: '#ff2b4a',
    accent: '#ffe066',
    charges: 1,
    desc: 'Homing dart with pre-hit target lock',
  },
  ember_bomb: {
    id: 'ember_bomb',
    name: 'EMBER BOMB',
    short: 'BOMB',
    icon: '💥',
    color: '#ff6d1f',
    accent: '#ff2b4a',
    charges: 1,
    desc: 'Lobbed bomb with ground blast zone',
  },
  tar_canister: {
    id: 'tar_canister',
    name: 'TAR SLICK',
    short: 'TAR',
    icon: '🛢️',
    color: '#9b5de5',
    accent: '#f9c74f',
    charges: 1,
    desc: 'Drops a spinning hazard slick behind',
  },
  aegis_shield: {
    id: 'aegis_shield',
    name: 'AEGIS SHIELD',
    short: 'SHIELD',
    icon: '🛡️',
    color: '#00d2ff',
    accent: '#ffffff',
    charges: 1,
    desc: 'Blocks one hit and triggers counter-boost',
  },
};

export const ITEM_IDS = Object.keys(ITEM_CATALOG);

export function rollComebackItem(rank, rng) {
  // Comeback weighting: trailing karts pull strong boosts & darts; leaders pull shields & defensive traps.
  let table;
  if (rank <= 2) {
    table = [
      ['aegis_shield', 0.34],
      ['tar_canister', 0.30],
      ['turbo', 0.16],
      ['ember_bomb', 0.12],
      ['solar_dart', 0.08],
    ];
  } else if (rank <= 5) {
    table = [
      ['solar_dart', 0.28],
      ['turbo', 0.24],
      ['ember_bomb', 0.18],
      ['aegis_shield', 0.14],
      ['triple_dash', 0.10],
      ['tar_canister', 0.06],
    ];
  } else {
    table = [
      ['triple_dash', 0.34],
      ['solar_dart', 0.28],
      ['turbo', 0.22],
      ['ember_bomb', 0.10],
      ['aegis_shield', 0.06],
    ];
  }
  const r = rng();
  let acc = 0;
  for (const [id, weight] of table) {
    acc += weight;
    if (r <= acc) return id;
  }
  return 'turbo';
}

export function createItemSystem() {
  return {
    projectiles: [], // active homing darts & arcing ember bombs
    hazards: [],     // dropped tar slicks on the road
    bursts: [],      // visual explosion / pickup rings
    warnings: [],    // active incoming threat telegraphs targeting any kart
  };
}

export function clearItemSystem(sys) {
  sys.projectiles.length = 0;
  sys.hazards.length = 0;
  sys.bursts.length = 0;
  sys.warnings.length = 0;
}

export function useKartItem(kart, karts, track, itemSys, audio, events) {
  if (!kart.item || kart.rouletteTimer > 0) return false;
  const kind = kart.item;

  if (kind === 'turbo') {
    triggerBoost(kart, 1.75, 31, [1.0, 0.80, 0.14], false);
    if (kart.isPlayer && audio) audio.playItemUse('turbo');
    events?.onItemBurst?.(kart.pos, [1.0, 0.78, 0.18], 3.2);
  } else if (kind === 'triple_dash') {
    triggerBoost(kart, 1.15, 25, [1.0, 0.45, 0.08], false);
    if (kart.isPlayer && audio) audio.playItemUse('triple_dash');
    events?.onItemBurst?.(kart.pos, [1.0, 0.46, 0.10], 2.8);
  } else if (kind === 'aegis_shield') {
    kart.shieldTimer = 9.0;
    if (kart.isPlayer && audio) audio.playItemUse('shield');
    events?.onItemBurst?.(kart.pos, [0.15, 0.88, 1.0], 3.4);
  } else if (kind === 'tar_canister') {
    const fwd = forwardFromYaw(kart.yaw);
    itemSys.hazards.push({
      id: Math.random(),
      kind: 'tar',
      ownerId: kart.id,
      pos: {
        x: kart.pos.x - fwd.x * 4.2,
        y: kart.groundY + 0.07,
        z: kart.pos.z - fwd.z * 4.2,
      },
      radius: 2.6,
      life: 24.0,
      armDelay: 0.45,
    });
    if (kart.isPlayer && audio) audio.playItemUse('tar');
  } else if (kind === 'solar_dart') {
    // Target nearest rival ahead by race rank/progress.
    const target = findRivalAhead(kart, karts);
    const fwd = forwardFromYaw(kart.yaw);
    itemSys.projectiles.push({
      kind: 'solar_dart',
      ownerId: kart.id,
      targetId: target ? target.id : -1,
      pos: { x: kart.pos.x + fwd.x * 3.2, y: kart.pos.y + 1.1, z: kart.pos.z + fwd.z * 3.2 },
      yaw: kart.yaw,
      speed: Math.max(82, kart.speed + 26),
      s: kart.trackS + 3.2,
      lateral: kart.lateral,
      life: 6.5,
      age: 0,
      color: [1.0, 0.22, 0.28],
    });
    if (kart.isPlayer && audio) audio.playItemUse('dart');
  } else if (kind === 'ember_bomb') {
    // Lob in a clear arc onto the road ~32m ahead with an immediately visible ground danger zone!
    const landS = (kart.trackS + 34) % track.totalLength;
    const landFrame = sampleTrackAtS(track, landS);
    const landLat = clamp(kart.lateral * 0.65, -track.roadWidth * 0.34, track.roadWidth * 0.34);
    const landPos = {
      x: landFrame.pos.x + landFrame.right.x * landLat,
      y: landFrame.pos.y + 0.08,
      z: landFrame.pos.z + landFrame.right.z * landLat,
    };
    itemSys.projectiles.push({
      kind: 'ember_bomb',
      ownerId: kart.id,
      targetId: -1,
      startPos: { x: kart.pos.x, y: kart.pos.y + 1.6, z: kart.pos.z },
      landPos,
      pos: { x: kart.pos.x, y: kart.pos.y + 1.6, z: kart.pos.z },
      blastRadius: 6.4,
      flightDur: 0.95,
      age: 0,
      life: 1.45,
      detonated: false,
      color: [1.0, 0.45, 0.12],
    });
    if (kart.isPlayer && audio) audio.playItemUse('bomb');
  }

  kart.itemCharges--;
  if (kart.itemCharges <= 0) {
    kart.item = null;
    kart.itemCharges = 0;
  }
  return true;
}

function findRivalAhead(kart, karts) {
  let best = null;
  let bestGap = Infinity;
  for (const other of karts) {
    if (other.id === kart.id || other.finished) continue;
    const gap = other.totalProgress - kart.totalProgress;
    if (gap > 0.002 && gap < bestGap) {
      bestGap = gap;
      best = other;
    }
  }
  if (!best) {
    // If leader fires a dart, lock onto 2nd place so no shot is wasted.
    for (const other of karts) {
      if (other.id !== kart.id && other.rank === 2) return other;
    }
  }
  return best;
}

export function stepItemSystem(itemSys, karts, track, dt, rng, audio, events) {
  // 1. Respawn & collect glowing item crates.
  for (const box of track.itemBoxes) {
    if (!box.active) {
      box.respawnTimer -= dt;
      if (box.respawnTimer <= 0) box.active = true;
      continue;
    }
    for (const kart of karts) {
      const dx = kart.pos.x - box.pos.x;
      const dz = kart.pos.z - box.pos.z;
      const dy = Math.abs(kart.pos.y + 0.8 - box.pos.y);
      if (dx * dx + dz * dz < 6.8 && dy < 3.2) {
        box.active = false;
        box.respawnTimer = 4.2;
        events?.onBoxBreak?.(box.pos);
        if (!kart.item && kart.rouletteTimer <= 0) {
          const picked = rollComebackItem(kart.rank, rng);
          kart.rouletteItem = picked;
          kart.rouletteTimer = kart.isPlayer ? 0.65 : 0.25;
          if (kart.isPlayer && audio) audio.playItemPickup();
        }
        break;
      }
    }
  }

  // Advance item roulette timers.
  for (const kart of karts) {
    if (kart.rouletteTimer > 0) {
      kart.rouletteTimer -= dt;
      if (kart.rouletteTimer <= 0) {
        kart.item = kart.rouletteItem;
        kart.itemCharges = ITEM_CATALOG[kart.item]?.charges ?? 1;
        kart.rouletteItem = null;
        kart.rouletteTimer = 0;
      }
    }
  }

  // 2. Step projectiles & build clear pre-hit warnings.
  itemSys.warnings.length = 0;
  for (let i = itemSys.projectiles.length - 1; i >= 0; i--) {
    const p = itemSys.projectiles[i];
    p.age += dt;
    p.life -= dt;
    if (p.life <= 0) {
      itemSys.projectiles.splice(i, 1);
      continue;
    }

    if (p.kind === 'solar_dart') {
      const target = karts.find((k) => k.id === p.targetId);
      if (target) {
        // Track target along spline cleanly until close, then steer directly in.
        const dist = v3Dist(p.pos, target.pos);
        if (dist < 42) {
          const dx = target.pos.x - p.pos.x;
          const dz = target.pos.z - p.pos.z;
          const len = Math.max(0.01, Math.hypot(dx, dz));
          p.pos.x += (dx / len) * p.speed * dt;
          p.pos.z += (dz / len) * p.speed * dt;
          p.pos.y = lerp(p.pos.y, target.pos.y + 1.0, Math.min(1, dt * 10));
          p.yaw = Math.atan2(dx, dz);
        } else {
          p.s = (p.s + p.speed * dt) % track.totalLength;
          p.lateral = lerp(p.lateral, target.lateral, Math.min(1, dt * 3.5));
          const frame = sampleTrackAtS(track, p.s);
          p.pos.x = frame.pos.x + frame.right.x * p.lateral;
          p.pos.y = frame.pos.y + 1.1;
          p.pos.z = frame.pos.z + frame.right.z * p.lateral;
          p.yaw = frame.yaw;
        }

        // Publish pre-hit incoming telegraph warning whenever dart is within 72m!
        if (dist < 72) {
          itemSys.warnings.push({
            kind: 'solar_dart',
            targetId: target.id,
            pos: p.pos,
            targetPos: target.pos,
            dist,
            urgency: clamp(1 - dist / 72, 0.2, 1),
            label: 'INCOMING SOLAR DART!',
          });
          if (target.isPlayer && audio) audio.playWarningPing();
        }
      } else {
        p.s = (p.s + p.speed * dt) % track.totalLength;
        const frame = sampleTrackAtS(track, p.s);
        p.pos.x = frame.pos.x + frame.right.x * p.lateral;
        p.pos.y = frame.pos.y + 1.1;
        p.pos.z = frame.pos.z + frame.right.z * p.lateral;
        p.yaw = frame.yaw;
      }

      // Check collision against any rival (not owner).
      let hit = false;
      for (const kart of karts) {
        if (kart.id === p.ownerId && p.age < 0.35) continue;
        if (v3Dist(p.pos, { x: kart.pos.x, y: kart.pos.y + 0.9, z: kart.pos.z }) < 2.65) {
          const res = triggerSingleSpinHit(kart, audio);
          const owner = karts.find((k) => k.id === p.ownerId);
          if (res === true && owner) owner.hitsLanded++;
          itemSys.bursts.push({ pos: { ...kart.pos }, radius: 4.5, maxRadius: 6.5, age: 0, life: 0.45, color: [1.0, 0.28, 0.24] });
          events?.onItemBurst?.(kart.pos, [1.0, 0.25, 0.25], 4.8);
          hit = true;
          break;
        }
      }
      if (hit) itemSys.projectiles.splice(i, 1);
    } else if (p.kind === 'ember_bomb') {
      const frac = clamp(p.age / p.flightDur, 0, 1);
      p.pos.x = lerp(p.startPos.x, p.landPos.x, frac);
      p.pos.z = lerp(p.startPos.z, p.landPos.z, frac);
      p.pos.y = lerp(p.startPos.y, p.landPos.y + 0.85, frac) + Math.sin(frac * Math.PI) * 9.5;

      // Publish ground blast zone warning for nearby karts!
      for (const kart of karts) {
        const d = v3Dist(kart.pos, p.landPos);
        if (d < 28) {
          itemSys.warnings.push({
            kind: 'ember_bomb',
            targetId: kart.id,
            pos: p.landPos,
            targetPos: kart.pos,
            dist: d,
            urgency: clamp(frac, 0.3, 1),
            label: 'EMBER BOMB BLAST ZONE!',
          });
          if (kart.isPlayer && d < 18 && audio) audio.playWarningPing();
        }
      }

      if (frac >= 1 && !p.detonated) {
        p.detonated = true;
        itemSys.bursts.push({ pos: { ...p.landPos }, radius: 1.5, maxRadius: p.blastRadius, age: 0, life: 0.55, color: [1.0, 0.45, 0.10] });
        events?.onItemBurst?.(p.landPos, [1.0, 0.48, 0.12], 6.4);
        const owner = karts.find((k) => k.id === p.ownerId);
        for (const kart of karts) {
          if (v3Dist(kart.pos, p.landPos) <= p.blastRadius) {
            const res = triggerSingleSpinHit(kart, audio);
            if (res === true && owner && owner.id !== kart.id) owner.hitsLanded++;
          }
        }
        itemSys.projectiles.splice(i, 1);
      }
    }
  }

  // 3. Step dropped tar hazards.
  for (let i = itemSys.hazards.length - 1; i >= 0; i--) {
    const h = itemSys.hazards[i];
    h.life -= dt;
    if (h.armDelay > 0) h.armDelay -= dt;
    if (h.life <= 0) {
      itemSys.hazards.splice(i, 1);
      continue;
    }
    for (const kart of karts) {
      if (kart.id === h.ownerId && h.armDelay > 0) continue;
      const dx = kart.pos.x - h.pos.x;
      const dz = kart.pos.z - h.pos.z;
      if (dx * dx + dz * dz < h.radius * h.radius && Math.abs(kart.pos.y - h.pos.y) < 1.8) {
        const res = triggerSingleSpinHit(kart, audio);
        const owner = karts.find((k) => k.id === h.ownerId);
        if (res === true && owner && owner.id !== kart.id) owner.hitsLanded++;
        events?.onItemBurst?.(h.pos, [0.75, 0.35, 1.0], 3.2);
        itemSys.hazards.splice(i, 1);
        break;
      }
    }
  }

  // 4. Step visual explosion rings.
  for (let i = itemSys.bursts.length - 1; i >= 0; i--) {
    const b = itemSys.bursts[i];
    b.age += dt;
    if (b.age >= b.life) itemSys.bursts.splice(i, 1);
  }
}
