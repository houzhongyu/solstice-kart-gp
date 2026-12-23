// Three original sunlit Grand Prix circuits with smooth 3D Catmull-Rom splines,
// banking, elevation, boost pads, elevated shortcut ramps, item rows, and coastal landmarks.

import { catmullRomPoint, clamp, lerp, v3Add, v3Cross, v3Dist, v3Norm, v3Scale, v3Sub, yawFromDir } from './math.js';

export const RACER_ROSTER = [
  { id: 0, name: 'SOLSTICE', tag: 'YOU', color: '#ff2b4a', accent: '#ffffff', visor: '#ffd60a', isPlayer: true },
  { id: 1, name: 'MARINA',   tag: '02',  color: '#0077ff', accent: '#8ef9ff', visor: '#0a2240', isPlayer: false },
  { id: 2, name: 'HELIOS',   tag: '03',  color: '#ffbe0b', accent: '#1e293b', visor: '#ff5500', isPlayer: false },
  { id: 3, name: 'VERDE',    tag: '04',  color: '#10c96b', accent: '#ffffff', visor: '#064e3b', isPlayer: false },
  { id: 4, name: 'CANYON',   tag: '05',  color: '#ff6d1f', accent: '#fff5d6', visor: '#2a160c', isPlayer: false },
  { id: 5, name: 'VESPER',   tag: '06',  color: '#8f3dff', accent: '#ffe066', visor: '#1e0b3a', isPlayer: false },
  { id: 6, name: 'CORAL',    tag: '07',  color: '#ff3ea5', accent: '#ffffff', visor: '#3b0a29', isPlayer: false },
  { id: 7, name: 'BREEZE',   tag: '08',  color: '#00cfcf', accent: '#ff7a18', visor: '#06323a', isPlayer: false },
];

export const TRACK_DEFS = [
  {
    id: 'solstice-bay',
    name: 'Solstice Bay',
    subtitle: 'Sunlit Riviera Coastline & Lighthouse Hairpin',
    laps: 3,
    roadWidth: 20,
    theme: {
      skyTop: [0.10, 0.48, 0.90],
      skyMid: [0.46, 0.80, 0.99],
      skyHorizon: [0.99, 0.95, 0.82],
      waterDeep: [0.04, 0.58, 0.78],
      waterShallow: [0.16, 0.82, 0.88],
      cliffA: [0.90, 0.58, 0.36],
      cliffB: [0.96, 0.74, 0.48],
      grassA: [0.24, 0.72, 0.34],
      grassB: [0.42, 0.84, 0.40],
      sand: [0.97, 0.86, 0.58],
      curbA: [0.95, 0.16, 0.24],
      curbB: [0.99, 0.99, 0.99],
      asphalt: [0.27, 0.31, 0.37],
      fogColor: [0.76, 0.91, 0.99],
      lighthouse: true,
    },
    // Sweeping clockwise coastal circuit with wide Start straight, Lighthouse hairpin, cliff S-curves & cove.
    controlPoints: [
      { x: 0,    y: 5.0,  z: -60,  bank: 0.00 },
      { x: 0,    y: 5.0,  z: 45,   bank: 0.00 },
      { x: 18,   y: 6.2,  z: 138,  bank: -0.05 },
      { x: 86,   y: 8.6,  z: 196,  bank: -0.09 },
      { x: 178,  y: 9.8,  z: 194,  bank: -0.10 },
      { x: 248,  y: 8.4,  z: 130,  bank: -0.08 },
      { x: 244,  y: 6.8,  z: 36,   bank: -0.04 },
      { x: 186,  y: 7.4,  z: -32,  bank: 0.06 },
      { x: 214,  y: 9.2,  z: -112, bank: -0.08 },
      { x: 162,  y: 8.2,  z: -186, bank: -0.09 },
      { x: 74,   y: 6.4,  z: -194, bank: -0.06 },
      { x: 14,   y: 5.2,  z: -142, bank: -0.03 },
    ],
    // Dramatic golden coastal sky-ramp shortcut cutting straight across the cove inside the Lighthouse hairpin!
    shortcutSpec: {
      entryT: 0.225,
      exitT: 0.395,
      entryLateral: -6.5,
      exitLateral: -5.5,
      width: 10.5,
      peakLift: 6.8,
      gapStart: 0.44,
      gapEnd: 0.72,
      label: 'CLIFFSIDE SKY RAMP',
    },
    boostPads: [
      { t: 0.13, lateral: -3.5 },
      { t: 0.31, lateral: 4.5 },
      { t: 0.49, lateral: 0.0 },
      { t: 0.64, lateral: -4.0 },
      { t: 0.78, lateral: 3.0 },
      { t: 0.92, lateral: 0.0 },
    ],
    itemRows: [0.105, 0.205, 0.355, 0.56, 0.74, 0.875],
    landmarks: {
      lighthouse: { t: 0.362, lateral: 30, scale: 1.24 },
      grandstand: { t: 0.015, lateral: 24, length: 70 },
      viaductT: 0.69,
    },
  },
  {
    id: 'canyon-archway',
    name: 'Canyon Archway',
    subtitle: 'Sunlit Red-Rock Mesa & Gorge Jump Bridge',
    laps: 3,
    roadWidth: 19.5,
    theme: {
      skyTop: [0.12, 0.44, 0.88],
      skyMid: [0.54, 0.80, 0.98],
      skyHorizon: [1.00, 0.90, 0.72],
      waterDeep: [0.06, 0.54, 0.74],
      waterShallow: [0.18, 0.76, 0.82],
      cliffA: [0.86, 0.41, 0.24],
      cliffB: [0.95, 0.62, 0.34],
      grassA: [0.48, 0.72, 0.28],
      grassB: [0.64, 0.80, 0.34],
      sand: [0.96, 0.78, 0.48],
      curbA: [0.96, 0.32, 0.12],
      curbB: [0.99, 0.96, 0.86],
      asphalt: [0.30, 0.29, 0.32],
      fogColor: [0.94, 0.87, 0.76],
      lighthouse: false,
    },
    controlPoints: [
      { x: 0,    y: 6.0,  z: -55,  bank: 0.00 },
      { x: 0,    y: 6.0,  z: 55,   bank: 0.00 },
      { x: 45,   y: 8.5,  z: 145,  bank: -0.07 },
      { x: 145,  y: 12.0, z: 185,  bank: -0.10 },
      { x: 240,  y: 10.5, z: 145,  bank: -0.08 },
      { x: 265,  y: 7.5,  z: 45,   bank: -0.06 },
      { x: 195,  y: 6.5,  z: -25,  bank: 0.07 },
      { x: 130,  y: 8.0,  z: -70,  bank: 0.06 },
      { x: 165,  y: 10.5, z: -155, bank: -0.09 },
      { x: 80,   y: 8.5,  z: -200, bank: -0.07 },
      { x: 12,   y: 6.2,  z: -145, bank: -0.03 },
    ],
    shortcutSpec: {
      entryT: 0.21,
      exitT: 0.38,
      entryLateral: -6.0,
      exitLateral: -5.0,
      width: 10.2,
      peakLift: 7.4,
      gapStart: 0.42,
      gapEnd: 0.70,
      label: 'CANYON GORGE JUMP',
    },
    boostPads: [
      { t: 0.14, lateral: 2.5 },
      { t: 0.30, lateral: -3.5 },
      { t: 0.48, lateral: 0.0 },
      { t: 0.67, lateral: 3.5 },
      { t: 0.84, lateral: -3.0 },
      { t: 0.94, lateral: 0.0 },
    ],
    itemRows: [0.11, 0.24, 0.41, 0.58, 0.76, 0.89],
    landmarks: {
      lighthouse: { t: 0.31, lateral: 27, scale: 1.0 },
      grandstand: { t: 0.015, lateral: 24, length: 68 },
      viaductT: 0.64,
    },
  },
  {
    id: 'emerald-causeway',
    name: 'Emerald Causeway',
    subtitle: 'Azure Harbor Meadow & Timber Pier Jump',
    laps: 3,
    roadWidth: 20.5,
    theme: {
      skyTop: [0.08, 0.52, 0.92],
      skyMid: [0.42, 0.84, 0.99],
      skyHorizon: [0.95, 0.98, 0.90],
      waterDeep: [0.04, 0.52, 0.82],
      waterShallow: [0.14, 0.80, 0.90],
      cliffA: [0.76, 0.68, 0.56],
      cliffB: [0.88, 0.80, 0.66],
      grassA: [0.16, 0.74, 0.38],
      grassB: [0.34, 0.88, 0.46],
      sand: [0.96, 0.90, 0.68],
      curbA: [0.06, 0.62, 0.94],
      curbB: [0.99, 0.99, 0.99],
      asphalt: [0.26, 0.32, 0.38],
      fogColor: [0.78, 0.94, 1.00],
      lighthouse: true,
    },
    controlPoints: [
      { x: 0,    y: 4.6,  z: -60,  bank: 0.00 },
      { x: 0,    y: 4.6,  z: 50,   bank: 0.00 },
      { x: 35,   y: 5.4,  z: 145,  bank: -0.06 },
      { x: 120,  y: 7.4,  z: 205,  bank: -0.09 },
      { x: 220,  y: 7.8,  z: 165,  bank: -0.08 },
      { x: 252,  y: 6.0,  z: 70,   bank: -0.06 },
      { x: 208,  y: 5.4,  z: -20,  bank: 0.05 },
      { x: 230,  y: 7.2,  z: -115, bank: -0.08 },
      { x: 155,  y: 6.8,  z: -190, bank: -0.08 },
      { x: 60,   y: 5.2,  z: -185, bank: -0.05 },
      { x: 8,    y: 4.6,  z: -135, bank: -0.02 },
    ],
    shortcutSpec: {
      entryT: 0.23,
      exitT: 0.39,
      entryLateral: -6.8,
      exitLateral: -5.8,
      width: 10.6,
      peakLift: 6.4,
      gapStart: 0.44,
      gapEnd: 0.72,
      label: 'TIMBER PIER JUMP',
    },
    boostPads: [
      { t: 0.12, lateral: -3.0 },
      { t: 0.32, lateral: 4.0 },
      { t: 0.51, lateral: 0.0 },
      { t: 0.69, lateral: -3.5 },
      { t: 0.85, lateral: 3.0 },
      { t: 0.93, lateral: 0.0 },
    ],
    itemRows: [0.10, 0.21, 0.36, 0.55, 0.73, 0.88],
    landmarks: {
      lighthouse: { t: 0.285, lateral: 29, scale: 1.1 },
      grandstand: { t: 0.015, lateral: 24, length: 72 },
      viaductT: 0.71,
    },
  },
];

export function buildTrack(trackIndex = 0) {
  const def = TRACK_DEFS[trackIndex % TRACK_DEFS.length];
  const pts = def.controlPoints;
  const nCtrl = pts.length;
  const rawSteps = 26;
  const raw = [];

  for (let i = 0; i < nCtrl; i++) {
    const p0 = pts[(i - 1 + nCtrl) % nCtrl];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % nCtrl];
    const p3 = pts[(i + 2) % nCtrl];
    for (let k = 0; k < rawSteps; k++) {
      const t = k / rawSteps;
      const pos = catmullRomPoint(p0, p1, p2, p3, t);
      const bank = lerp(p1.bank, p2.bank, t);
      raw.push({ pos, bank });
    }
  }

  // Arc-length table for uniform sampling.
  const cumLen = [0];
  let totalLen = 0;
  for (let i = 1; i <= raw.length; i++) {
    const a = raw[i - 1].pos;
    const b = raw[i % raw.length].pos;
    totalLen += v3Dist(a, b);
    cumLen.push(totalLen);
  }

  const N = 280;
  const samples = [];
  let rawIdx = 0;
  for (let i = 0; i < N; i++) {
    const targetS = (i / N) * totalLen;
    while (rawIdx < raw.length - 1 && cumLen[rawIdx + 1] < targetS) rawIdx++;
    const segLen = Math.max(1e-5, cumLen[rawIdx + 1] - cumLen[rawIdx]);
    const localT = (targetS - cumLen[rawIdx]) / segLen;
    const a = raw[rawIdx];
    const b = raw[(rawIdx + 1) % raw.length];
    const pos = {
      x: lerp(a.pos.x, b.pos.x, localT),
      y: lerp(a.pos.y, b.pos.y, localT),
      z: lerp(a.pos.z, b.pos.z, localT),
    };
    const bank = lerp(a.bank, b.bank, localT);
    samples.push({
      index: i,
      s: targetS,
      t: i / N,
      pos,
      bank,
      width: def.roadWidth,
    });
  }

  // Compute tangents, right vectors, normals, and curvature.
  for (let i = 0; i < N; i++) {
    const prev = samples[(i - 1 + N) % N].pos;
    const next = samples[(i + 1) % N].pos;
    const tangent = v3Norm(v3Sub(next, prev));
    const flatRight = v3Norm(v3Cross(tangent, { x: 0, y: 1, z: 0 }));
    const baseNormal = v3Norm(v3Cross(flatRight, tangent));
    const bank = samples[i].bank;
    const cb = Math.cos(bank), sb = Math.sin(bank);
    const right = v3Add(v3Scale(flatRight, cb), v3Scale(baseNormal, sb));
    const normal = v3Add(v3Scale(baseNormal, cb), v3Scale(flatRight, -sb));
    const yaw = yawFromDir(tangent.x, tangent.z);

    const prev2 = samples[(i - 3 + N) % N].pos;
    const next2 = samples[(i + 3) % N].pos;
    const d1 = v3Norm(v3Sub(samples[i].pos, prev2));
    const d2 = v3Norm(v3Sub(next2, samples[i].pos));
    const crossY = d1.z * d2.x - d1.x * d2.z;

    samples[i].tangent = tangent;
    samples[i].right = right;
    samples[i].normal = normal;
    samples[i].yaw = yaw;
    samples[i].curvature = crossY;
  }

  // Compute world bounds for minimap.
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const smp of samples) {
    if (smp.pos.x < minX) minX = smp.pos.x;
    if (smp.pos.x > maxX) maxX = smp.pos.x;
    if (smp.pos.z < minZ) minZ = smp.pos.z;
    if (smp.pos.z > maxZ) maxZ = smp.pos.z;
  }

  const track = {
    index: trackIndex % TRACK_DEFS.length,
    id: def.id,
    name: def.name,
    subtitle: def.subtitle,
    laps: def.laps,
    roadWidth: def.roadWidth,
    theme: def.theme,
    totalLength: totalLen,
    samples,
    bounds: { minX, maxX, minZ, maxZ },
    boostPads: [],
    itemBoxes: [],
    shortcut: null,
    landmarks: def.landmarks,
  };

  // Build elevated geometric shortcut ramp & jump bridge.
  track.shortcut = buildShortcutSpline(track, def.shortcutSpec);

  // Build boost pads on main track + shortcut takeoff ramp.
  for (const pad of def.boostPads) {
    const frame = sampleTrackAtT(track, pad.t);
    const pos = v3Add(frame.pos, v3Scale(frame.right, pad.lateral));
    track.boostPads.push({
      t: pad.t,
      s: pad.t * totalLen,
      lateral: pad.lateral,
      pos,
      yaw: frame.yaw,
      right: frame.right,
      tangent: frame.tangent,
      normal: frame.normal,
      width: 4.8,
      length: 10.5,
      isShortcut: false,
    });
  }

  // Add two bright boost pads right on the shortcut entry ramp!
  for (const u of [0.16, 0.34]) {
    const sc = sampleShortcutAtU(track.shortcut, u);
    track.boostPads.push({
      t: lerp(def.shortcutSpec.entryT, def.shortcutSpec.exitT, u),
      s: lerp(def.shortcutSpec.entryT, def.shortcutSpec.exitT, u) * totalLen,
      lateral: 0,
      pos: sc.pos,
      yaw: sc.yaw,
      right: sc.right,
      tangent: sc.tangent,
      normal: sc.normal,
      width: 5.2,
      length: 9.0,
      isShortcut: true,
    });
  }

  // Build glowing '?' item crate rows across track + 2 bonus crates on shortcut!
  let boxId = 0;
  for (const rowT of def.itemRows) {
    const frame = sampleTrackAtT(track, rowT);
    const count = 4;
    for (let j = 0; j < count; j++) {
      const lat = ((j / (count - 1)) - 0.5) * (def.roadWidth * 0.64);
      const base = v3Add(frame.pos, v3Scale(frame.right, lat));
      track.itemBoxes.push({
        id: boxId++,
        t: rowT,
        s: rowT * totalLen,
        lateral: lat,
        pos: { x: base.x, y: base.y + 1.55, z: base.z },
        groundY: base.y,
        active: true,
        respawnTimer: 0,
        phase: j * 0.9 + rowT * 11,
      });
    }
  }

  // Shortcut bonus item crate right at the jump crest!
  const crest = sampleShortcutAtU(track.shortcut, 0.52);
  track.itemBoxes.push({
    id: boxId++,
    t: lerp(def.shortcutSpec.entryT, def.shortcutSpec.exitT, 0.52),
    s: lerp(def.shortcutSpec.entryT, def.shortcutSpec.exitT, 0.52) * totalLen,
    lateral: 0,
    pos: { x: crest.pos.x, y: crest.pos.y + 1.9, z: crest.pos.z },
    groundY: crest.pos.y,
    active: true,
    respawnTimer: 0,
    phase: 2.1,
    isShortcut: true,
  });

  // Compute grid spawn slots (2x4 staggered behind start line s = totalLen - 10 .. -34).
  track.gridSlots = [];
  for (let i = 0; i < RACER_ROSTER.length; i++) {
    const row = Math.floor(i / 2);
    const col = i % 2;
    const sBack = totalLen - 9.5 - row * 7.8 - col * 2.2;
    const frame = sampleTrackAtS(track, sBack);
    const lat = (col === 0 ? -3.4 : 3.4);
    const pos = v3Add(frame.pos, v3Scale(frame.right, lat));
    track.gridSlots.push({
      s: sBack,
      lateral: lat,
      pos,
      yaw: frame.yaw,
    });
  }

  return track;
}

function buildShortcutSpline(track, spec) {
  const fStart = sampleTrackAtT(track, spec.entryT);
  const fEnd = sampleTrackAtT(track, spec.exitT);
  const p0 = v3Add(fStart.pos, v3Scale(fStart.right, spec.entryLateral));
  const p3 = v3Add(fEnd.pos, v3Scale(fEnd.right, spec.exitLateral));

  // Smooth cubic Hermite arc connecting entry tangent to exit tangent across the inner cove.
  const chord = v3Dist(p0, p3);
  const m0 = v3Scale(v3Norm(v3Add(v3Scale(fStart.tangent, 0.65), v3Norm(v3Sub(p3, p0)))), chord * 0.85);
  const m1 = v3Scale(v3Norm(v3Add(v3Scale(fEnd.tangent, 0.65), v3Norm(v3Sub(p3, p0)))), chord * 0.85);

  const count = 42;
  const samples = [];
  let length = 0;
  for (let i = 0; i <= count; i++) {
    const u = i / count;
    const u2 = u * u;
    const u3 = u2 * u;
    const h00 = 2 * u3 - 3 * u2 + 1;
    const h10 = u3 - 2 * u2 + u;
    const h01 = -2 * u3 + 3 * u2;
    const h11 = u3 - u2;
    const x = h00 * p0.x + h10 * m0.x + h01 * p3.x + h11 * m1.x;
    const z = h00 * p0.z + h10 * m0.z + h01 * p3.z + h11 * m1.z;
    const baseY = lerp(p0.y, p3.y, u);
    // Smooth parabolic ramp lift peaking over the jump crest.
    const lift = Math.sin(u * Math.PI) * spec.peakLift;
    const y = baseY + lift;
    const pos = { x, y, z };
    if (i > 0) length += v3Dist(samples[i - 1].pos, pos);
    samples.push({
      u,
      pos,
      width: spec.width,
      isGap: u > spec.gapStart && u < spec.gapEnd,
    });
  }

  for (let i = 0; i <= count; i++) {
    const prev = samples[Math.max(0, i - 1)].pos;
    const next = samples[Math.min(count, i + 1)].pos;
    const tangent = v3Norm(v3Sub(next, prev));
    const right = v3Norm(v3Cross(tangent, { x: 0, y: 1, z: 0 }));
    const normal = v3Norm(v3Cross(right, tangent));
    samples[i].tangent = tangent;
    samples[i].right = right;
    samples[i].normal = normal;
    samples[i].yaw = yawFromDir(tangent.x, tangent.z);
  }

  return {
    ...spec,
    entryS: spec.entryT * track.totalLength,
    exitS: spec.exitT * track.totalLength,
    length,
    samples,
  };
}

export function sampleTrackAtT(track, tRaw) {
  let t = tRaw % 1;
  if (t < 0) t += 1;
  const samples = track.samples;
  const N = samples.length;
  const f = t * N;
  const i0 = Math.floor(f) % N;
  const i1 = (i0 + 1) % N;
  const frac = f - Math.floor(f);
  const a = samples[i0];
  const b = samples[i1];
  const pos = {
    x: lerp(a.pos.x, b.pos.x, frac),
    y: lerp(a.pos.y, b.pos.y, frac),
    z: lerp(a.pos.z, b.pos.z, frac),
  };
  const tangent = v3Norm({
    x: lerp(a.tangent.x, b.tangent.x, frac),
    y: lerp(a.tangent.y, b.tangent.y, frac),
    z: lerp(a.tangent.z, b.tangent.z, frac),
  });
  const right = v3Norm({
    x: lerp(a.right.x, b.right.x, frac),
    y: lerp(a.right.y, b.right.y, frac),
    z: lerp(a.right.z, b.right.z, frac),
  });
  const normal = v3Norm(v3Cross(right, tangent));
  return {
    t,
    s: t * track.totalLength,
    pos,
    tangent,
    right,
    normal,
    width: lerp(a.width, b.width, frac),
    bank: lerp(a.bank, b.bank, frac),
    yaw: yawFromDir(tangent.x, tangent.z),
    curvature: lerp(a.curvature, b.curvature, frac),
  };
}

export function sampleTrackAtS(track, s) {
  return sampleTrackAtT(track, s / track.totalLength);
}

export function sampleShortcutAtU(shortcut, uRaw) {
  const u = clamp(uRaw, 0, 1);
  const samples = shortcut.samples;
  const last = samples.length - 1;
  const f = u * last;
  const i0 = Math.min(last - 1, Math.floor(f));
  const i1 = i0 + 1;
  const frac = f - i0;
  const a = samples[i0];
  const b = samples[i1];
  const pos = {
    x: lerp(a.pos.x, b.pos.x, frac),
    y: lerp(a.pos.y, b.pos.y, frac),
    z: lerp(a.pos.z, b.pos.z, frac),
  };
  const tangent = v3Norm({
    x: lerp(a.tangent.x, b.tangent.x, frac),
    y: lerp(a.tangent.y, b.tangent.y, frac),
    z: lerp(a.tangent.z, b.tangent.z, frac),
  });
  const right = v3Norm({
    x: lerp(a.right.x, b.right.x, frac),
    y: lerp(a.right.y, b.right.y, frac),
    z: lerp(a.right.z, b.right.z, frac),
  });
  const normal = v3Norm(v3Cross(right, tangent));
  return {
    u,
    pos,
    tangent,
    right,
    normal,
    width: a.width,
    yaw: yawFromDir(tangent.x, tangent.z),
    isGap: u > shortcut.gapStart && u < shortcut.gapEnd,
  };
}

export function projectToTrack(track, worldPos, hintIndex = -1) {
  const samples = track.samples;
  const N = samples.length;
  let bestIdx = 0;
  let bestDistSq = Infinity;

  if (hintIndex >= 0) {
    const span = 22;
    for (let offset = -span; offset <= span; offset++) {
      const idx = (hintIndex + offset + N) % N;
      const dx = worldPos.x - samples[idx].pos.x;
      const dz = worldPos.z - samples[idx].pos.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        bestIdx = idx;
      }
    }
  }

  // Fallback global search if kart jumped far (e.g. shortcut landing).
  if (hintIndex < 0 || bestDistSq > 1400) {
    bestDistSq = Infinity;
    for (let i = 0; i < N; i++) {
      const dx = worldPos.x - samples[i].pos.x;
      const dz = worldPos.z - samples[i].pos.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        bestIdx = i;
      }
    }
  }

  const prev = samples[(bestIdx - 1 + N) % N];
  const curr = samples[bestIdx];
  const next = samples[(bestIdx + 1) % N];

  // Refine fractional t along segment.
  const seg = v3Sub(next.pos, prev.pos);
  const segLenSq = seg.x * seg.x + seg.z * seg.z + 1e-5;
  const rel = v3Sub(worldPos, curr.pos);
  const along = clamp((rel.x * seg.x + rel.z * seg.z) / segLenSq, -0.5, 0.5);
  const refinedT = (bestIdx + along * 2) / N;
  const frame = sampleTrackAtT(track, refinedT);
  const diff = v3Sub(worldPos, frame.pos);
  const lateral = diff.x * frame.right.x + diff.z * frame.right.z;

  return {
    index: bestIdx,
    t: frame.t,
    s: frame.s,
    lateral,
    frame,
    distSq: bestDistSq,
  };
}

export function projectToShortcut(shortcut, worldPos) {
  const samples = shortcut.samples;
  let bestIdx = 0;
  let bestDistSq = Infinity;
  for (let i = 0; i < samples.length; i++) {
    const dx = worldPos.x - samples[i].pos.x;
    const dz = worldPos.z - samples[i].pos.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < bestDistSq) {
      bestDistSq = d2;
      bestIdx = i;
    }
  }
  const smp = samples[bestIdx];
  const diff = v3Sub(worldPos, smp.pos);
  const lateral = diff.x * smp.right.x + diff.z * smp.right.z;
  return {
    u: smp.u,
    lateral,
    dist: Math.sqrt(bestDistSq),
    sample: smp,
    onCorridor: Math.abs(lateral) < smp.width * 0.62 && bestDistSq < 110,
  };
}
