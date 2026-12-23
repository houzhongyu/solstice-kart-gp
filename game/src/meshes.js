// Procedural 3D mesh builders for Solstice Kart GP: extruded banked road with red-white curbs,
// coastal cliffs & ocean, shortcut sky-ramp & arches, lighthouse, grandstands, checkered gantry,
// detailed multi-part 3D karts with drivers & steerable wheels, item crates, projectiles, and podium.

import { createRng, hexToRgb, TAU, v3Add, v3Cross, v3Norm, v3Scale, v3Sub } from './math.js';
import { sampleShortcutAtU, sampleTrackAtT } from './tracks.js';

export const STRIDE_FLOATS = 12; // pos(3) + norm(3) + color(3) + uv(2) + matId(1)

export class MeshBuilder {
  constructor() {
    this.verts = [];
    this.indices = [];
  }

  addVertex(x, y, z, nx, ny, nz, r, g, b, u = 0, v = 0, mat = 0) {
    const idx = this.verts.length / STRIDE_FLOATS;
    this.verts.push(x, y, z, nx, ny, nz, r, g, b, u, v, mat);
    return idx;
  }

  addTri(a, b, c, color, mat = 0, uvA = [0, 0], uvB = [1, 0], uvC = [0, 1]) {
    const ab = v3Sub(b, a);
    const ac = v3Sub(c, a);
    const n = v3Norm(v3Cross(ab, ac));
    const i0 = this.addVertex(a.x, a.y, a.z, n.x, n.y, n.z, color[0], color[1], color[2], uvA[0], uvA[1], mat);
    const i1 = this.addVertex(b.x, b.y, b.z, n.x, n.y, n.z, color[0], color[1], color[2], uvB[0], uvB[1], mat);
    const i2 = this.addVertex(c.x, c.y, c.z, n.x, n.y, n.z, color[0], color[1], color[2], uvC[0], uvC[1], mat);
    this.indices.push(i0, i1, i2);
  }

  addQuad(a, b, c, d, color, mat = 0, uvA = [0, 0], uvB = [1, 0], uvC = [1, 1], uvD = [0, 1], forcedNormal = null) {
    const n = forcedNormal ?? v3Norm(v3Cross(v3Sub(b, a), v3Sub(c, a)));
    const i0 = this.addVertex(a.x, a.y, a.z, n.x, n.y, n.z, color[0], color[1], color[2], uvA[0], uvA[1], mat);
    const i1 = this.addVertex(b.x, b.y, b.z, n.x, n.y, n.z, color[0], color[1], color[2], uvB[0], uvB[1], mat);
    const i2 = this.addVertex(c.x, c.y, c.z, n.x, n.y, n.z, color[0], color[1], color[2], uvC[0], uvC[1], mat);
    const i3 = this.addVertex(d.x, d.y, d.z, n.x, n.y, n.z, color[0], color[1], color[2], uvD[0], uvD[1], mat);
    this.indices.push(i0, i1, i2, i0, i2, i3);
  }

  addBox(cx, cy, cz, sx, sy, sz, color, mat = 0, yaw = 0, pitch = 0) {
    const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
    const cyw = Math.cos(yaw), syw = Math.sin(yaw);
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const xf = (lx, ly, lz) => {
      const py = ly * cp - lz * sp;
      const pz = ly * sp + lz * cp;
      return {
        x: cx + lx * cyw + pz * syw,
        y: cy + py,
        z: cz - lx * syw + pz * cyw,
      };
    };
    const p = [
      xf(-hx, -hy, -hz), xf(hx, -hy, -hz), xf(hx, hy, -hz), xf(-hx, hy, -hz),
      xf(-hx, -hy,  hz), xf(hx, -hy,  hz), xf(hx, hy,  hz), xf(-hx, hy,  hz),
    ];
    this.addQuad(p[4], p[5], p[6], p[7], color, mat); // +Z
    this.addQuad(p[1], p[0], p[3], p[2], color, mat); // -Z
    this.addQuad(p[5], p[1], p[2], p[6], color, mat); // +X
    this.addQuad(p[0], p[4], p[7], p[3], color, mat); // -X
    this.addQuad(p[3], p[7], p[6], p[2], color, mat); // +Y
    this.addQuad(p[0], p[1], p[5], p[4], color, mat); // -Y
  }

  addCylinder(cx, y0, cz, rBottom, rTop, height, segs, color, mat = 0, capTop = true) {
    const y1 = y0 + height;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * TAU;
      const a1 = ((i + 1) / segs) * TAU;
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);
      const b0 = { x: cx + c0 * rBottom, y: y0, z: cz + s0 * rBottom };
      const b1 = { x: cx + c1 * rBottom, y: y0, z: cz + s1 * rBottom };
      const t1 = { x: cx + c1 * rTop, y: y1, z: cz + s1 * rTop };
      const t0 = { x: cx + c0 * rTop, y: y1, z: cz + s0 * rTop };
      // Outward CCW winding: b1 -> b0 -> t0 -> t1 gives outward radial normal.
      this.addQuad(b1, b0, t0, t1, color, mat);
      if (capTop && rTop > 0.01) {
        this.addTri({ x: cx, y: y1, z: cz }, t1, t0, color, mat);
      }
    }
  }

  addSphere(cx, cy, cz, rx, ry, rz, latSegs, lonSegs, color, mat = 0) {
    for (let lat = 0; lat < latSegs; lat++) {
      const th0 = (lat / latSegs) * Math.PI;
      const th1 = ((lat + 1) / latSegs) * Math.PI;
      for (let lon = 0; lon < lonSegs; lon++) {
        const ph0 = (lon / lonSegs) * TAU;
        const ph1 = ((lon + 1) / lonSegs) * TAU;
        const pt = (th, ph) => ({
          x: cx + Math.sin(th) * Math.cos(ph) * rx,
          y: cy + Math.cos(th) * ry,
          z: cz + Math.sin(th) * Math.sin(ph) * rz,
        });
        const p00 = pt(th0, ph0), p10 = pt(th1, ph0), p11 = pt(th1, ph1), p01 = pt(th0, ph1);
        // Outward CCW winding so sphere tops catch full warm sunlight.
        if (lat > 0) this.addTri(p00, p11, p10, color, mat);
        if (lat < latSegs - 1) this.addTri(p00, p01, p11, color, mat);
      }
    }
  }

  build() {
    return {
      vertices: new Float32Array(this.verts),
      indices: new Uint32Array(this.indices),
    };
  }
}

function worldFramePoint(frame, rightOff, upOff = 0, fwdOff = 0) {
  return {
    x: frame.pos.x + frame.right.x * rightOff + frame.normal.x * upOff + frame.tangent.x * fwdOff,
    y: frame.pos.y + frame.right.y * rightOff + frame.normal.y * upOff + frame.tangent.y * fwdOff,
    z: frame.pos.z + frame.right.z * rightOff + frame.normal.z * upOff + frame.tangent.z * fwdOff,
  };
}

export function buildWorldGeometry(track) {
  const mb = new MeshBuilder();
  const theme = track.theme;
  const rng = createRng(101 + track.index * 777);

  // 1. Wide sunlit ocean water plane at Y = 0 (matId = 3.0).
  const waterSpan = 1400;
  const waterGrid = 18;
  const cx = (track.bounds.minX + track.bounds.maxX) * 0.5;
  const cz = (track.bounds.minZ + track.bounds.maxZ) * 0.5;
  for (let gx = 0; gx < waterGrid; gx++) {
    for (let gz = 0; gz < waterGrid; gz++) {
      const x0 = cx - waterSpan * 0.5 + (gx / waterGrid) * waterSpan;
      const x1 = cx - waterSpan * 0.5 + ((gx + 1) / waterGrid) * waterSpan;
      const z0 = cz - waterSpan * 0.5 + (gz / waterGrid) * waterSpan;
      const z1 = cz - waterSpan * 0.5 + ((gz + 1) / waterGrid) * waterSpan;
      mb.addQuad(
        { x: x0, y: 0, z: z0 },
        { x: x0, y: 0, z: z1 },
        { x: x1, y: 0, z: z1 },
        { x: x1, y: 0, z: z0 },
        theme.waterShallow,
        3.0,
        [x0 * 0.02, z0 * 0.02],
        [x0 * 0.02, z1 * 0.02],
        [x1 * 0.02, z1 * 0.02],
        [x1 * 0.02, z0 * 0.02],
        { x: 0, y: 1, z: 0 },
      );
    }
  }

  // 2. Extruded main circuit: asphalt road, raised red-white beveled curbs, grass/sand shoulders & cliffs.
  const samples = track.samples;
  const N = samples.length;
  const halfW = track.roadWidth * 0.5;
  const curbW = 1.85;
  const curbH = 0.24;
  const apronW = 9.5;
  const cliffOut = 18.0;

  for (let i = 0; i < N; i++) {
    const a = samples[i];
    const b = samples[(i + 1) % N];
    const v0 = a.s * 0.12;
    const v1 = (i === N - 1 ? track.totalLength : b.s) * 0.12;

    // Road surface (CCW upward winding: aL -> aR -> bR -> bL so normal points +Y).
    const aL = worldFramePoint(a, -halfW, 0);
    const aR = worldFramePoint(a, halfW, 0);
    const bL = worldFramePoint(b, -halfW, 0);
    const bR = worldFramePoint(b, halfW, 0);
    mb.addQuad(aL, aR, bR, bL, theme.asphalt, 2.0, [-1, v0], [1, v0], [1, v1], [-1, v1], a.normal);

    // Alternating high-contrast red & white raised beveled curbs on BOTH sides!
    const curbColor = (Math.floor(i / 2) % 2 === 0) ? theme.curbA : theme.curbB;
    for (const side of [-1, 1]) {
      const innerA = worldFramePoint(a, side * halfW, 0.01);
      const topInA = worldFramePoint(a, side * (halfW + 0.35), curbH);
      const topOutA = worldFramePoint(a, side * (halfW + curbW), curbH);
      const innerB = worldFramePoint(b, side * halfW, 0.01);
      const topInB = worldFramePoint(b, side * (halfW + 0.35), curbH);
      const topOutB = worldFramePoint(b, side * (halfW + curbW), curbH);
      if (side === -1) {
        mb.addQuad(topInA, innerA, innerB, topInB, curbColor, 0.0);
        mb.addQuad(topOutA, topInA, topInB, topOutB, curbColor, 0.0);
      } else {
        mb.addQuad(innerA, topInA, topInB, innerB, curbColor, 0.0);
        mb.addQuad(topInA, topOutA, topOutB, topInB, curbColor, 0.0);
      }

      // Lush sunlit grass/sand coastal shoulder + terraced cliff skirt down to water!
      const shoulderColor = (side === 1 && a.t > 0.16 && a.t < 0.48)
        ? theme.sand
        : (i % 3 === 0 ? theme.grassB : theme.grassA);
      const cliffColor = (i % 2 === 0) ? theme.cliffA : theme.cliffB;
      const shOutA = worldFramePoint(a, side * (halfW + curbW + apronW), -0.35);
      const shOutB = worldFramePoint(b, side * (halfW + curbW + apronW), -0.35);
      const clBaseA = {
        x: shOutA.x + a.right.x * side * cliffOut,
        y: -1.6,
        z: shOutA.z + a.right.z * side * cliffOut,
      };
      const clBaseB = {
        x: shOutB.x + b.right.x * side * cliffOut,
        y: -1.6,
        z: shOutB.z + b.right.z * side * cliffOut,
      };
      if (side === -1) {
        mb.addQuad(shOutA, topOutA, topOutB, shOutB, shoulderColor, 0.0);
        mb.addQuad(clBaseA, shOutA, shOutB, clBaseB, cliffColor, 0.0);
      } else {
        mb.addQuad(topOutA, shOutA, shOutB, topOutB, shoulderColor, 0.0);
        mb.addQuad(shOutA, clBaseA, clBaseB, shOutB, cliffColor, 0.0);
      }

      // Crisp colorful cliffside safety barriers on sweeping corners (skipping shortcut entry/exit!).
      const nearShortcut = Math.abs(a.t - track.shortcut.entryT) < 0.045 || Math.abs(a.t - track.shortcut.exitT) < 0.045;
      if (!nearShortcut && Math.abs(a.curvature) > 0.032 && side === Math.sign(a.curvature)) {
        const railCol = (i % 2 === 0) ? theme.curbA : [1.0, 0.98, 0.94];
        const rA0 = worldFramePoint(a, side * (halfW + curbW + 1.8), 0.15);
        const rA1 = worldFramePoint(a, side * (halfW + curbW + 1.8), 1.35);
        const rB0 = worldFramePoint(b, side * (halfW + curbW + 1.8), 0.15);
        const rB1 = worldFramePoint(b, side * (halfW + curbW + 1.8), 1.35);
        mb.addQuad(rA0, rB0, rB1, rA1, railCol, 0.0);
        mb.addQuad(rB0, rA0, rA1, rB1, railCol, 0.0);
      }
    }
  }

  // 3. Checkered Start/Finish Line strip across s = 0 (matId = 5.0, upward +Y winding).
  const sf0 = sampleTrackAtT(track, 0.995);
  const sf1 = sampleTrackAtT(track, 0.005);
  mb.addQuad(
    worldFramePoint(sf0, -halfW, 0.07),
    worldFramePoint(sf0, halfW, 0.07),
    worldFramePoint(sf1, halfW, 0.07),
    worldFramePoint(sf1, -halfW, 0.07),
    [1, 1, 1],
    5.0,
    [0, 0], [12, 0], [12, 3], [0, 3],
    { x: 0, y: 1, z: 0 },
  );

  // Starting grid slot paint brackets (bright white/gold starting boxes, upward +Y winding).
  for (const slot of track.gridSlots) {
    const f = sampleTrackAtT(track, slot.s / track.totalLength);
    const pFL = worldFramePoint(f, slot.lateral - 1.45, 0.06, 1.9);
    const pFR = worldFramePoint(f, slot.lateral + 1.45, 0.06, 1.9);
    const pBL = worldFramePoint(f, slot.lateral - 1.45, 0.06, 1.35);
    const pBR = worldFramePoint(f, slot.lateral + 1.45, 0.06, 1.35);
    mb.addQuad(pBL, pBR, pFR, pFL, [1.0, 0.96, 0.78], 0.0, [0, 0], [1, 0], [1, 1], [0, 1], { x: 0, y: 1, z: 0 });
  }

  // 4. Elevated Geometric Shortcut Ramp, Sky-Bridge Pillars & Twin 'SHORTCUT' Arch Gates!
  buildShortcutGeometry(mb, track.shortcut);

  // 5. Glowing Chevron Boost Pads (matId = 4.0, upward +Y winding).
  for (const pad of track.boostPads) {
    const hw = pad.width * 0.5;
    const hl = pad.length * 0.5;
    const pt = (r, f) => ({
      x: pad.pos.x + pad.right.x * r + pad.tangent.x * f + pad.normal.x * 0.12,
      y: pad.pos.y + pad.right.y * r + pad.tangent.y * f + pad.normal.y * 0.12,
      z: pad.pos.z + pad.right.z * r + pad.tangent.z * f + pad.normal.z * 0.12,
    });
    mb.addQuad(pt(-hw, -hl), pt(hw, -hl), pt(hw, hl), pt(-hw, hl), [0.12, 0.94, 1.0], 4.0, [0, 0], [1, 0], [1, 3], [0, 3], pad.normal);
  }

  // 6. Hero Landmarks: Start/Finish Checkered Gantry, Grandstands, Lighthouse, Stone Viaduct.
  buildStartGantry(mb, track);
  buildGrandstand(mb, track);
  if (track.theme.lighthouse) {
    buildLighthouse(mb, track);
  } else {
    buildCanyonMesaSpire(mb, track);
  }
  buildViaductArch(mb, track);

  // 7. Scenic Interior & Coastal Environment: sunlit hills, palm trees, cypresses, coastal villas, sailboats, clouds!
  buildCoastalScenery(mb, track, rng);

  return mb.build();
}

function buildShortcutGeometry(mb, sc) {
  const samples = sc.samples;
  const hw = sc.width * 0.5;
  const deckCol = [0.96, 0.74, 0.24];
  const trimCol = [0.98, 0.30, 0.16];
  const pillarCol = [0.84, 0.76, 0.62];

  for (let i = 0; i < samples.length - 1; i++) {
    const a = samples[i];
    const b = samples[i + 1];
    if (a.isGap && b.isGap) continue;

    const aL = v3Add(a.pos, v3Scale(a.right, -hw));
    const aR = v3Add(a.pos, v3Scale(a.right, hw));
    const bL = v3Add(b.pos, v3Scale(b.right, -hw));
    const bR = v3Add(b.pos, v3Scale(b.right, hw));
    const col = (i % 2 === 0) ? deckCol : [0.99, 0.84, 0.36];
    // Upward +Y winding on shortcut ramp surface!
    mb.addQuad(aL, aR, bR, bL, col, 0.0, [0, 0], [1, 0], [1, 1], [0, 1], a.normal);

    // Thick wooden/gold deck fascia + bright striped side guardrails.
    for (const side of [-1, 1]) {
      const topA = v3Add(a.pos, v3Scale(a.right, side * hw));
      const topB = v3Add(b.pos, v3Scale(b.right, side * hw));
      const railA = { x: topA.x, y: topA.y + 0.95, z: topA.z };
      const railB = { x: topB.x, y: topB.y + 0.95, z: topB.z };
      const botA = { x: topA.x, y: topA.y - 1.2, z: topA.z };
      const botB = { x: topB.x, y: topB.y - 1.2, z: topB.z };
      const rCol = (i % 2 === 0) ? trimCol : [1.0, 0.98, 0.90];
      mb.addQuad(topA, topB, railB, railA, rCol, 0.0);
      mb.addQuad(topB, topA, railA, railB, rCol, 0.0);
      mb.addQuad(botA, botB, topB, topA, pillarCol, 0.0);
      mb.addQuad(botB, botA, topA, topB, pillarCol, 0.0);
    }

    // Support piers down into the cove every 5 segments.
    if (i % 5 === 2) {
      const pL = v3Add(a.pos, v3Scale(a.right, -hw + 1.0));
      const pR = v3Add(a.pos, v3Scale(a.right, hw - 1.0));
      mb.addBox(pL.x, pL.y * 0.5 - 1.0, pL.z, 1.5, pL.y + 2.0, 1.5, pillarCol, 0.0);
      mb.addBox(pR.x, pR.y * 0.5 - 1.0, pR.z, 1.5, pR.y + 2.0, 1.5, pillarCol, 0.0);
    }
  }

  // Twin dramatic glowing golden-crimson SHORTCUT Arch Gates at takeoff & landing!
  for (const u of [0.10, 0.40, 0.84]) {
    const f = sampleShortcutAtU(sc, u);
    const pL = v3Add(f.pos, v3Scale(f.right, -(hw + 0.8)));
    const pR = v3Add(f.pos, v3Scale(f.right, hw + 0.8));
    const h = 7.4;
    mb.addBox(pL.x, pL.y + h * 0.5, pL.z, 1.3, h, 1.3, [1.0, 0.96, 0.88], 0.0, f.yaw);
    mb.addBox(pR.x, pR.y + h * 0.5, pR.z, 1.3, h, 1.3, [1.0, 0.96, 0.88], 0.0, f.yaw);
    const mid = { x: (pL.x + pR.x) * 0.5, y: (pL.y + pR.y) * 0.5 + h + 0.7, z: (pL.z + pR.z) * 0.5 };
    mb.addBox(mid.x, mid.y, mid.z, sc.width + 3.2, 1.9, 1.1, [1.0, 0.76, 0.10], 4.0, f.yaw);
    mb.addBox(mid.x, mid.y + 1.15, mid.z, sc.width + 3.6, 0.45, 1.2, [0.96, 0.18, 0.24], 0.0, f.yaw);
  }
}

function buildStartGantry(mb, track) {
  const f = sampleTrackAtT(track, 0.0);
  const halfSpan = track.roadWidth * 0.5 + 3.0;
  const h = 11.2;
  const pL = worldFramePoint(f, -halfSpan, 0);
  const pR = worldFramePoint(f, halfSpan, 0);

  // Twin crimson-and-white racing towers.
  mb.addBox(pL.x, pL.y + h * 0.5, pL.z, 2.2, h, 2.6, [0.98, 0.98, 1.0], 0.0, f.yaw);
  mb.addBox(pR.x, pR.y + h * 0.5, pR.z, 2.2, h, 2.6, [0.98, 0.98, 1.0], 0.0, f.yaw);
  mb.addBox(pL.x, pL.y + 2.2, pL.z, 2.5, 1.8, 2.9, [0.95, 0.16, 0.24], 0.0, f.yaw);
  mb.addBox(pR.x, pR.y + 2.2, pR.z, 2.5, 1.8, 2.9, [0.95, 0.16, 0.24], 0.0, f.yaw);

  // Overhead checkered banner beam (matId = 5.0 front & back faces!).
  const beamY = f.pos.y + h - 0.8;
  mb.addBox(f.pos.x, beamY, f.pos.z, halfSpan * 2 + 2.4, 2.8, 1.9, [0.95, 0.18, 0.26], 0.0, f.yaw);
  mb.addBox(f.pos.x, beamY + 1.55, f.pos.z, halfSpan * 2 + 2.8, 0.5, 2.1, [1.0, 0.80, 0.14], 0.0, f.yaw);

  // Checkered front & back panels on gantry (both sides outward-facing!).
  for (const dir of [-1, 1]) {
    const a = worldFramePoint(f, -halfSpan + 1.2, h - 2.0, dir * 1.05);
    const b = worldFramePoint(f, halfSpan - 1.2, h - 2.0, dir * 1.05);
    const c = worldFramePoint(f, halfSpan - 1.2, h + 0.35, dir * 1.05);
    const d = worldFramePoint(f, -halfSpan + 1.2, h + 0.35, dir * 1.05);
    if (dir < 0) mb.addQuad(a, b, c, d, [1, 1, 1], 5.0, [0, 0], [14, 0], [14, 2], [0, 2]);
    else mb.addQuad(b, a, d, c, [1, 1, 1], 5.0, [0, 0], [14, 0], [14, 2], [0, 2]);
  }

  // Festive colorful flags across gantry top.
  const flagCols = [[1.0, 0.2, 0.28], [1.0, 0.82, 0.12], [0.06, 0.78, 0.96], [0.16, 0.82, 0.44]];
  for (let k = -4; k <= 4; k++) {
    const fp = worldFramePoint(f, k * 2.6, h + 1.8, 0);
    mb.addBox(fp.x, fp.y + 1.4, fp.z, 0.16, 2.8, 0.16, [0.95, 0.95, 0.98], 0.0);
    mb.addBox(fp.x + 0.65, fp.y + 2.2, fp.z, 1.3, 0.85, 0.12, flagCols[(k + 8) % flagCols.length], 0.0, f.yaw);
  }
}

function buildGrandstand(mb, track) {
  const gs = track.landmarks.grandstand;
  const f = sampleTrackAtT(track, gs.t);
  const base = worldFramePoint(f, gs.lateral, 0);
  const len = gs.length;
  const yaw = f.yaw + Math.PI * 0.5;
  const crowdCols = [
    [1.0, 0.24, 0.34], [0.12, 0.64, 1.0], [1.0, 0.82, 0.14],
    [0.16, 0.84, 0.48], [1.0, 0.52, 0.14], [0.78, 0.36, 1.0], [1.0, 0.98, 0.94],
  ];

  // Stepped white-and-slate stadium tiers facing the start straight.
  for (let tier = 0; tier < 5; tier++) {
    const p = worldFramePoint(f, gs.lateral + tier * 2.2, 1.2 + tier * 1.45);
    mb.addBox(p.x, p.y, p.z, 2.4, 1.5, len, tier % 2 === 0 ? [0.94, 0.95, 0.98] : [0.84, 0.88, 0.94], 0.0, f.yaw);
    // Colorful cheering spectators along every tier!
    const count = 20;
    for (let c = 0; c < count; c++) {
      const zOff = ((c / (count - 1)) - 0.5) * (len - 5);
      const sp = worldFramePoint(f, gs.lateral + tier * 2.2 - 0.2, 2.3 + tier * 1.45, zOff);
      const col = crowdCols[(c * 3 + tier * 5) % crowdCols.length];
      mb.addBox(sp.x, sp.y, sp.z, 0.9, 1.1, 1.1, col, 0.0, f.yaw);
      mb.addBox(sp.x, sp.y + 0.8, sp.z, 0.65, 0.65, 0.65, [0.98, 0.84, 0.72], 0.0, f.yaw);
    }
  }

  // Sunlit striped canopy roof + columns.
  const roofCenter = worldFramePoint(f, gs.lateral + 4.5, 11.4);
  for (let s = 0; s < 10; s++) {
    const zOff = ((s / 9) - 0.5) * (len - 4);
    const rp = worldFramePoint(f, gs.lateral + 4.5, 11.4, zOff);
    const col = s % 2 === 0 ? [0.96, 0.20, 0.28] : [1.0, 0.99, 0.96];
    mb.addBox(rp.x, rp.y, rp.z, 12.2, 0.65, len / 10 + 0.3, col, 0.0, f.yaw);
  }
  for (let c = -2; c <= 2; c++) {
    const colP = worldFramePoint(f, gs.lateral + 9.2, 5.6, c * (len * 0.22));
    mb.addBox(colP.x, colP.y, colP.z, 0.9, 11.5, 0.9, [0.96, 0.96, 0.99], 0.0, f.yaw);
  }
  // Keep unused vars clean.
  void base; void yaw; void roofCenter;
}

function buildLighthouse(mb, track) {
  const lh = track.landmarks.lighthouse;
  const f = sampleTrackAtT(track, lh.t);
  const p = worldFramePoint(f, lh.lateral, 0);
  const s = lh.scale;

  // Rocky terraced coastal headland beneath the lighthouse.
  mb.addCylinder(p.x, -1.5, p.z, 17 * s, 11 * s, p.y + 2.5, 12, track.theme.cliffA, 0.0);
  mb.addCylinder(p.x, p.y + 1.0, p.z, 10.5 * s, 8.8 * s, 1.4, 12, track.theme.grassB, 0.0);

  // Iconic alternating bright red & pure white lighthouse tower bands!
  const baseY = p.y + 2.2;
  const bands = 6;
  const bandH = 4.2 * s;
  for (let i = 0; i < bands; i++) {
    const r0 = (4.6 - i * 0.35) * s;
    const r1 = (4.6 - (i + 1) * 0.35) * s;
    const col = i % 2 === 0 ? [0.99, 0.99, 0.99] : [0.95, 0.16, 0.22];
    mb.addCylinder(p.x, baseY + i * bandH, p.z, r0, r1, bandH, 14, col, 0.0);
  }

  // Gallery deck, bright glowing lantern glass, and red dome cap.
  const topY = baseY + bands * bandH;
  mb.addCylinder(p.x, topY, p.z, 3.6 * s, 3.8 * s, 0.9 * s, 14, [0.22, 0.28, 0.36], 0.0);
  mb.addCylinder(p.x, topY + 0.9 * s, p.z, 2.4 * s, 2.4 * s, 3.4 * s, 12, [1.0, 0.94, 0.56], 4.0);
  mb.addCylinder(p.x, topY + 4.3 * s, p.z, 2.9 * s, 0.3 * s, 2.8 * s, 12, [0.94, 0.16, 0.22], 0.0);

  // Store beacon position for dynamic rotating beam in renderer3d.
  track.lighthouseBeacon = { x: p.x, y: topY + 2.6 * s, z: p.z };
}

function buildCanyonMesaSpire(mb, track) {
  const lh = track.landmarks.lighthouse;
  const f = sampleTrackAtT(track, lh.t);
  const p = worldFramePoint(f, lh.lateral, 0);
  mb.addCylinder(p.x, -1.5, p.z, 20, 14, 16, 10, [0.86, 0.40, 0.22], 0.0);
  mb.addCylinder(p.x, 14.5, p.z, 13.5, 10, 11, 10, [0.94, 0.56, 0.30], 0.0);
  mb.addCylinder(p.x, 25.5, p.z, 9.5, 8.2, 6, 10, [0.98, 0.72, 0.42], 0.0);
}

function buildViaductArch(mb, track) {
  const f = sampleTrackAtT(track, track.landmarks.viaductT);
  const span = track.roadWidth * 0.5 + 4.5;
  const stone = [0.95, 0.89, 0.76];
  const accent = [0.94, 0.42, 0.22];
  const pL = worldFramePoint(f, -span, 0);
  const pR = worldFramePoint(f, span, 0);
  mb.addBox(pL.x, pL.y + 6.5, pL.z, 3.4, 15, 4.4, stone, 0.0, f.yaw);
  mb.addBox(pR.x, pR.y + 6.5, pR.z, 3.4, 15, 4.4, stone, 0.0, f.yaw);
  mb.addBox(f.pos.x, f.pos.y + 13.2, f.pos.z, span * 2 + 4.2, 3.0, 4.2, stone, 0.0, f.yaw);
  mb.addBox(f.pos.x, f.pos.y + 14.9, f.pos.z, span * 2 + 4.8, 0.8, 4.6, accent, 0.0, f.yaw);
}

function addPalmTree(mb, x, y, z, scale = 1.0, lean = 0.2) {
  const segs = 5;
  let cx = x, cy = y, cz = z;
  for (let i = 0; i < segs; i++) {
    const h = 1.65 * scale;
    const r0 = (0.48 - i * 0.05) * scale;
    const r1 = (0.44 - i * 0.05) * scale;
    mb.addCylinder(cx, cy, cz, r0, r1, h, 6, [0.68, 0.46, 0.26], 0.0, false);
    cy += h * 0.94;
    cx += Math.cos(lean) * 0.35 * scale;
    cz += Math.sin(lean) * 0.35 * scale;
  }
  // Lush sunlit palm fronds fanning outward.
  const fronds = 7;
  for (let f = 0; f < fronds; f++) {
    const ang = (f / fronds) * TAU + lean;
    const dx = Math.cos(ang), dz = Math.sin(ang);
    const fx = cx + dx * 2.1 * scale;
    const fz = cz + dz * 2.1 * scale;
    const col = f % 2 === 0 ? [0.18, 0.78, 0.32] : [0.34, 0.88, 0.38];
    mb.addBox(fx, cy + 0.3 * scale, fz, 1.3 * scale, 0.22 * scale, 4.2 * scale, col, 0.0, Math.atan2(dx, dz), 0.28);
  }
}

function addCoastalVilla(mb, x, y, z, yaw, scale = 1.0) {
  const wall = [0.99, 0.96, 0.90];
  const roof = [0.90, 0.36, 0.22];
  const windowCol = [0.18, 0.56, 0.84];
  mb.addBox(x, y + 3.2 * scale, z, 8.2 * scale, 6.4 * scale, 6.6 * scale, wall, 0.0, yaw);
  mb.addBox(x, y + 6.9 * scale, z, 9.0 * scale, 1.4 * scale, 7.4 * scale, roof, 0.0, yaw);
  mb.addBox(x, y + 3.8 * scale, z, 8.4 * scale, 1.5 * scale, 1.8 * scale, windowCol, 1.0, yaw);
}

function addSailboat(mb, x, z, yaw, sailColor) {
  mb.addBox(x, 0.55, z, 2.2, 1.1, 6.2, [0.98, 0.98, 1.0], 1.0, yaw);
  mb.addBox(x, 0.25, z, 2.3, 0.35, 6.4, [0.95, 0.24, 0.30], 0.0, yaw);
  mb.addBox(x, 4.4, z, 0.16, 7.2, 0.16, [0.85, 0.86, 0.90], 0.0, yaw);
  // Crisp triangular sunlit sail.
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const pt = (lx, ly, lz) => ({ x: x + lx * cy + lz * sy, y: ly, z: z - lx * sy + lz * cy });
  mb.addTri(pt(0, 1.5, -0.1), pt(0, 7.8, 0.0), pt(0, 1.7, 3.6), sailColor, 0.0);
  mb.addTri(pt(0, 1.5, -0.1), pt(0, 1.7, 3.6), pt(0, 7.8, 0.0), sailColor, 0.0);
}

function buildCoastalScenery(mb, track, rng) {
  const theme = track.theme;

  // Scenic sunlit islands & headland hills around outer bay & inner peninsula.
  const cx = (track.bounds.minX + track.bounds.maxX) * 0.5;
  const cz = (track.bounds.minZ + track.bounds.maxZ) * 0.5;
  const hillSpots = [
    { x: cx + 10, z: cz + 12, r: 42, h: 16, col: theme.grassA },
    { x: cx - 45, z: cz + 25, r: 34, h: 13, col: theme.grassB },
    { x: cx + 175, z: cz + 95, r: 48, h: 24, col: theme.cliffA },
    { x: cx - 145, z: cz - 10, r: 52, h: 22, col: theme.cliffB },
    { x: cx + 70, z: cz - 190, r: 46, h: 18, col: theme.grassA },
    { x: cx + 185, z: cz - 120, r: 44, h: 21, col: theme.cliffA },
  ];
  for (const h of hillSpots) {
    mb.addCylinder(h.x, -1.5, h.z, h.r, h.r * 0.48, h.h, 10, h.col, 0.0);
    mb.addCylinder(h.x, h.h - 1.6, h.z, h.r * 0.5, h.r * 0.16, h.h * 0.35, 10, theme.grassB, 0.0);
  }

  // Palm trees & sunlit villas lining the scenic shoulders (keeping shortcut corridor clear!).
  const sc = track.shortcut;
  for (let i = 0; i < 42; i++) {
    const t = (i / 42 + 0.02) % 1;
    if (Math.abs(t - sc.entryT) < 0.045 || Math.abs(t - sc.exitT) < 0.045) continue;
    const f = sampleTrackAtT(track, t);
    const side = (i % 2 === 0) ? 1 : -1;
    // Don't block grandstand on start straight.
    if (t < 0.06 || t > 0.94) {
      if (side === 1) continue;
    }
    const lat = side * (track.roadWidth * 0.5 + 8.5 + rng() * 6.5);
    const p = worldFramePoint(f, lat, -0.35);
    // Skip if near shortcut bridge.
    if (t > sc.entryT - 0.02 && t < sc.exitT + 0.02 && side === -1) continue;
    addPalmTree(mb, p.x, p.y, p.z, 0.85 + rng() * 0.45, rng() * TAU);

    if (i % 6 === 2) {
      const vp = worldFramePoint(f, side * (track.roadWidth * 0.5 + 22), 0.2);
      addCoastalVilla(mb, vp.x, vp.y, vp.z, f.yaw + side * 0.4, 0.95 + rng() * 0.25);
    }
  }

  // Crisp sailboats in the bright turquoise bay around the peninsula.
  const sailCols = [[1.0, 1.0, 1.0], [1.0, 0.86, 0.24], [1.0, 0.34, 0.40], [0.22, 0.86, 1.0]];
  for (let b = 0; b < 8; b++) {
    const ang = (b / 8) * TAU + 0.35;
    const rad = 255 + (b % 3) * 35;
    addSailboat(mb, cx + Math.cos(ang) * rad, cz + Math.sin(ang) * rad, ang + 1.1, sailCols[b % sailCols.length]);
  }

  // Bright fluffy sunlit 3D clouds drifting high in the cerulean sky (matId = 6.0 for pure sunlit cloud shading)!
  for (let c = 0; c < 14; c++) {
    const ang = (c / 14) * TAU;
    const rad = 260 + (c % 3) * 95;
    const clX = cx + Math.cos(ang) * rad;
    const clZ = cz + Math.sin(ang) * rad;
    const clY = 85 + (c % 4) * 14;
    const white = [1.0, 1.0, 1.0];
    mb.addSphere(clX, clY, clZ, 26, 9, 16, 6, 8, white, 6.0);
    mb.addSphere(clX + 16, clY - 1.5, clZ + 5, 18, 7.5, 13, 5, 8, white, 6.0);
    mb.addSphere(clX - 17, clY - 2, clZ - 4, 17, 7, 12, 5, 8, white, 6.0);
  }
}

export function buildKartBodyGeometry(colorHex, accentHex, visorHex) {
  const mb = new MeshBuilder();
  const body = hexToRgb(colorHex);
  const accent = hexToRgb(accentHex);
  const visor = hexToRgb(visorHex);
  const dark = [0.16, 0.19, 0.24];
  const chrome = [0.88, 0.91, 0.96];
  const skin = [0.98, 0.83, 0.70];

  // Lower chassis floor & front bumper wing.
  mb.addBox(0, 0.34, 0.05, 1.56, 0.24, 2.75, dark, 0.0);
  mb.addBox(0, 0.38, 1.48, 1.62, 0.22, 0.42, accent, 1.0);

  // Sculpted tapered nose cone & hood racing stripe!
  mb.addBox(0, 0.56, 0.82, 1.12, 0.34, 1.15, body, 1.0, 0, 0.12);
  mb.addBox(0, 0.74, 0.84, 0.34, 0.06, 1.12, accent, 1.0, 0, 0.12);

  // Wide sidepods & bold accent racing flanks.
  mb.addBox(-0.78, 0.52, -0.05, 0.44, 0.36, 1.55, body, 1.0);
  mb.addBox(0.78, 0.52, -0.05, 0.44, 0.36, 1.55, body, 1.0);
  mb.addBox(-0.98, 0.54, -0.05, 0.08, 0.16, 1.32, accent, 1.0);
  mb.addBox(0.98, 0.54, -0.05, 0.08, 0.16, 1.32, accent, 1.0);

  // Rear cowling, engine block, & glowing tail light strip.
  mb.addBox(0, 0.62, -0.92, 1.24, 0.46, 0.82, body, 1.0);
  mb.addBox(0, 0.54, -1.35, 0.86, 0.14, 0.08, [1.0, 0.22, 0.26], 4.0);

  // Elevated rear aero spoiler wing + twin struts.
  mb.addBox(-0.46, 0.96, -1.24, 0.10, 0.46, 0.24, dark, 0.0);
  mb.addBox(0.46, 0.96, -1.24, 0.10, 0.46, 0.24, dark, 0.0);
  mb.addBox(0, 1.20, -1.28, 1.58, 0.12, 0.42, body, 1.0, 0, -0.14);
  mb.addBox(-0.78, 1.22, -1.28, 0.08, 0.30, 0.48, accent, 1.0);
  mb.addBox(0.78, 1.22, -1.28, 0.08, 0.30, 0.48, accent, 1.0);

  // Twin angled chrome exhaust pipes at rear!
  mb.addBox(-0.36, 0.72, -1.48, 0.20, 0.20, 0.52, chrome, 1.0, 0, -0.22);
  mb.addBox(0.36, 0.72, -1.48, 0.20, 0.20, 0.52, chrome, 1.0, 0, -0.22);

  // Cockpit seat, steering column & wheel.
  mb.addBox(0, 0.68, -0.48, 0.72, 0.52, 0.22, dark, 0.0);
  mb.addBox(0, 0.84, 0.32, 0.42, 0.32, 0.08, dark, 0.0, 0, 0.35);

  // Stylized 3D Driver: racing suit, arms, scarf, and glossy racing helmet with visor!
  mb.addBox(0, 0.96, -0.14, 0.62, 0.56, 0.42, accent, 1.0);
  mb.addBox(0, 0.96, -0.12, 0.32, 0.54, 0.45, body, 1.0);
  mb.addBox(-0.34, 0.92, 0.14, 0.16, 0.16, 0.48, body, 1.0);
  mb.addBox(0.34, 0.92, 0.14, 0.16, 0.16, 0.48, body, 1.0);
  mb.addBox(0, 1.26, -0.14, 0.24, 0.14, 0.24, skin, 0.0);

  // Glossy racing helmet + visor + bold top racing stripe!
  mb.addSphere(0, 1.54, -0.12, 0.37, 0.35, 0.39, 7, 10, body, 1.0);
  mb.addBox(0, 1.55, 0.14, 0.56, 0.22, 0.34, visor, 1.0);
  mb.addBox(0, 1.84, -0.12, 0.14, 0.12, 0.58, accent, 1.0);

  return mb.build();
}

export function buildWheelGeometry() {
  const mb = new MeshBuilder();
  const tire = [0.13, 0.15, 0.19];
  const rim = [0.92, 0.94, 0.98];
  const hub = [1.0, 0.76, 0.16];
  const segs = 12;
  const rOut = 0.38;
  const rRim = 0.22;
  const hw = 0.19;

  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * TAU;
    const a1 = ((i + 1) / segs) * TAU;
    const c0 = Math.cos(a0), s0 = Math.sin(a0);
    const c1 = Math.cos(a1), s1 = Math.sin(a1);
    const pL0 = { x: -hw, y: c0 * rOut, z: s0 * rOut };
    const pL1 = { x: -hw, y: c1 * rOut, z: s1 * rOut };
    const pR0 = { x: hw,  y: c0 * rOut, z: s0 * rOut };
    const pR1 = { x: hw,  y: c1 * rOut, z: s1 * rOut };
    mb.addQuad(pL0, pR0, pR1, pL1, tire, 0.0);
    mb.addTri({ x: -hw, y: 0, z: 0 }, pL1, pL0, tire, 0.0);
    mb.addTri({ x: hw,  y: 0, z: 0 }, pR0, pR1, tire, 0.0);

    const rL0 = { x: -hw - 0.01, y: c0 * rRim, z: s0 * rRim };
    const rL1 = { x: -hw - 0.01, y: c1 * rRim, z: s1 * rRim };
    const rR0 = { x: hw + 0.01,  y: c0 * rRim, z: s0 * rRim };
    const rR1 = { x: hw + 0.01,  y: c1 * rRim, z: s1 * rRim };
    mb.addTri({ x: -hw - 0.01, y: 0, z: 0 }, rL1, rL0, i % 2 === 0 ? rim : hub, 1.0);
    mb.addTri({ x: hw + 0.01,  y: 0, z: 0 }, rR0, rR1, i % 2 === 0 ? rim : hub, 1.0);
  }
  return mb.build();
}

export function buildItemBoxGeometry() {
  const mb = new MeshBuilder();
  const gold = [1.0, 0.82, 0.14];
  const prism = [0.20, 0.90, 1.0];
  const white = [1.0, 1.0, 1.0];
  // Outer glowing crystal cube + inner rotating prism core + crisp white edge ribs!
  mb.addBox(0, 0, 0, 1.75, 1.75, 1.75, gold, 4.0);
  mb.addBox(0, 0, 0, 1.15, 1.15, 1.15, prism, 4.0, 0.78, 0.78);
  // Crisp bright corner bands.
  mb.addBox(0, 0.88, 0, 1.84, 0.12, 1.84, white, 1.0);
  mb.addBox(0, -0.88, 0, 1.84, 0.12, 1.84, white, 1.0);
  mb.addBox(0.88, 0, 0, 0.12, 1.84, 1.84, white, 1.0);
  mb.addBox(-0.88, 0, 0, 0.12, 1.84, 1.84, white, 1.0);
  return mb.build();
}

export function buildProjectileGeometry(kind) {
  const mb = new MeshBuilder();
  if (kind === 'solar_dart') {
    // Sleek glowing crimson-gold winged homing missile!
    mb.addBox(0, 0, 0.0, 0.52, 0.52, 2.2, [1.0, 0.18, 0.24], 4.0);
    mb.addBox(0, 0, 1.25, 0.34, 0.34, 0.65, [1.0, 0.92, 0.26], 4.0);
    mb.addBox(0, 0, -0.65, 1.45, 0.10, 0.72, [1.0, 0.76, 0.12], 1.0);
    mb.addBox(0, 0, -0.65, 0.10, 1.15, 0.72, [1.0, 0.76, 0.12], 1.0);
  } else if (kind === 'ember_bomb') {
    mb.addSphere(0, 0, 0, 0.78, 0.78, 0.78, 7, 10, [0.22, 0.14, 0.20], 1.0);
    mb.addBox(0, 0.85, 0, 0.24, 0.38, 0.24, [1.0, 0.62, 0.10], 4.0);
    mb.addSphere(0, 1.12, 0, 0.30, 0.30, 0.30, 5, 6, [1.0, 0.92, 0.24], 4.0);
  } else if (kind === 'tar') {
    mb.addCylinder(0, 0, 0, 2.5, 2.35, 0.12, 16, [0.16, 0.12, 0.22], 1.0);
    mb.addCylinder(0, 0.02, 0, 2.75, 2.52, 0.07, 16, [1.0, 0.82, 0.12], 4.0);
  } else if (kind === 'shield') {
    mb.addSphere(0, 0.85, 0, 1.95, 1.55, 2.35, 6, 10, [0.14, 0.90, 1.0], 4.0);
  }
  return mb.build();
}

export function buildPodiumGeometry() {
  const mb = new MeshBuilder();
  const marble = [0.97, 0.97, 0.99];
  const gold = [1.0, 0.80, 0.14];
  const silver = [0.80, 0.85, 0.92];
  const bronze = [0.86, 0.52, 0.28];
  const carpet = [0.92, 0.16, 0.26];

  // Wide red-carpet celebration stage.
  mb.addBox(0, 0.15, 0, 19.0, 0.30, 11.0, carpet, 0.0);
  mb.addBox(0, 0.12, 0, 19.8, 0.26, 11.8, gold, 1.0);

  // 1ST PLACE center gold step (tallest).
  mb.addBox(0, 1.35, -0.4, 4.6, 2.4, 5.2, marble, 1.0);
  mb.addBox(0, 2.58, -0.4, 4.8, 0.22, 5.4, gold, 1.0);
  mb.addBox(0, 1.4, 2.25, 1.1, 1.6, 0.14, gold, 4.0);

  // 2ND PLACE left silver step.
  mb.addBox(-5.0, 0.95, -0.4, 4.4, 1.6, 5.0, marble, 1.0);
  mb.addBox(-5.0, 1.78, -0.4, 4.6, 0.22, 5.2, silver, 1.0);
  mb.addBox(-5.0, 1.0, 2.15, 1.1, 1.2, 0.14, silver, 1.0);

  // 3RD PLACE right bronze step.
  mb.addBox(5.0, 0.65, -0.4, 4.4, 1.0, 5.0, marble, 1.0);
  mb.addBox(5.0, 1.18, -0.4, 4.6, 0.22, 5.2, bronze, 1.0);
  mb.addBox(5.0, 0.7, 2.15, 1.1, 0.8, 0.14, bronze, 1.0);

  // Twin golden trophy columns flanking the podium.
  for (const side of [-8.2, 8.2]) {
    mb.addCylinder(side, 0.3, -3.5, 0.75, 0.65, 5.4, 10, marble, 0.0);
    mb.addSphere(side, 6.2, -3.5, 0.95, 0.95, 0.95, 6, 10, gold, 4.0);
  }

  return mb.build();
}
