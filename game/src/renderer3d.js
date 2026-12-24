// Pure original WebGL2 3D rendering engine for Solstice Kart GP:
// sunlit Mediterranean sky dome, custom Blinn-Phong + hemisphere + procedural road/ocean/chevron/checker shaders,
// grounded contact shadows, dynamic tire skidmarks, 3-tier drift sparks, dual boost flames, and confetti.

import { clamp, DEG2RAD, forwardFromYaw, lerp, mat4FromTransform, mat4Identity, mat4LookAt, mat4Multiply, mat4Perspective, rightFromYaw, v3Add, v3Lerp, v3Scale } from './math.js';
import {
  buildItemBoxGeometry,
  buildKartBodyGeometry,
  buildPodiumGeometry,
  buildProjectileGeometry,
  buildWheelGeometry,
  buildWorldGeometry,
  STRIDE_FLOATS,
} from './meshes.js';
import { DRIFT_TIERS } from './physics.js';
import { RACER_ROSTER, sampleTrackAtT } from './tracks.js';

const SKY_VERT = `#version 300 es
layout(location = 0) in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.9999, 1.0);
}`;

const SKY_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform vec3 uSkyTop;
uniform vec3 uSkyMid;
uniform vec3 uSkyHorizon;
uniform vec2 uSunScreen;
out vec4 fragColor;
void main() {
  float h = clamp(vUv.y, 0.0, 1.0);
  vec3 col = mix(uSkyHorizon, uSkyMid, smoothstep(0.32, 0.62, h));
  col = mix(col, uSkyTop, smoothstep(0.58, 0.98, h));
  // Warm golden sunlit glow around sun position in upper sky.
  vec2 aspectDiff = (vUv - uSunScreen) * vec2(1.777, 1.0);
  float d = length(aspectDiff);
  float halo = exp(-d * 4.5) * 0.42;
  float disc = smoothstep(0.065, 0.042, d);
  col += vec3(1.0, 0.94, 0.72) * halo + vec3(1.0, 0.98, 0.88) * disc * 0.75;
  fragColor = vec4(col, 1.0);
}`;

const WORLD_VERT = `#version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;
layout(location = 2) in vec3 aColor;
layout(location = 3) in vec2 aUv;
layout(location = 4) in float aMat;

uniform mat4 uViewProj;
uniform mat4 uModel;

out vec3 vWorldPos;
out vec3 vNorm;
out vec3 vColor;
out vec2 vUv;
out float vMat;

void main() {
  vec4 wp = uModel * vec4(aPos, 1.0);
  vWorldPos = wp.xyz;
  vNorm = normalize(mat3(uModel) * aNorm);
  vColor = aColor;
  vUv = aUv;
  vMat = aMat;
  gl_Position = uViewProj * wp;
}`;

const WORLD_FRAG = `#version 300 es
precision highp float;
in vec3 vWorldPos;
in vec3 vNorm;
in vec3 vColor;
in vec2 vUv;
in float vMat;

uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uFogColor;
uniform vec3 uWaterDeep;
uniform float uTime;
uniform float uAlpha;

out vec4 fragColor;

void main() {
  vec3 N = normalize(vNorm);
  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 L = normalize(uSunDir);
  vec3 base = vColor;
  float mat = vMat;

  // Material 2: Crisp road asphalt with sharp white edge stripes & dashed center lane line!
  if (mat > 1.5 && mat < 2.5) {
    float grain = fract(sin(dot(floor(vWorldPos.xz * 2.4), vec2(12.9898, 78.233))) * 43758.5453);
    base *= 0.94 + grain * 0.11;
    float absU = abs(vUv.x);
    // Crisp bright white outer boundary lines.
    float edgeLine = smoothstep(0.875, 0.895, absU) * (1.0 - smoothstep(0.955, 0.975, absU));
    // Crisp dashed racing center line.
    float dash = step(0.45, fract(vUv.y * 0.85));
    float centerLine = (1.0 - smoothstep(0.020, 0.036, absU)) * dash;
    // Subtle dark rubber groove along inner racing tracks.
    float tireTrack = exp(-pow((absU - 0.42) * 5.0, 2.0)) * 0.08;
    base *= (1.0 - tireTrack);
    base = mix(base, vec3(0.98, 0.99, 1.0), clamp(edgeLine + centerLine * 0.88, 0.0, 1.0));
  }
  // Material 3: Sparkling Mediterranean sunlit turquoise ocean!
  else if (mat > 2.5 && mat < 3.5) {
    float w1 = sin(vWorldPos.x * 0.14 + uTime * 2.1 + sin(vWorldPos.z * 0.09) * 1.4);
    float w2 = cos(vWorldPos.z * 0.17 - uTime * 1.7 + vWorldPos.x * 0.06);
    float wave = (w1 + w2) * 0.5;
    N = normalize(vec3(w1 * 0.08, 1.0, w2 * 0.08));
    float distCenter = clamp(length(vWorldPos.xz - vec2(120.0, 0.0)) / 360.0, 0.0, 1.0);
    base = mix(base, uWaterDeep, distCenter * 0.72);
    float foam = smoothstep(0.68, 0.94, wave) * 0.22;
    base = mix(base, vec3(0.86, 0.98, 1.0), foam);
  }
  // Material 4: Glowing animated boost chevron pads / item crystals / emissive beacons!
  else if (mat > 3.5 && mat < 4.5) {
    float chev = fract(vUv.y - abs(vUv.x - 0.5) * 1.6 - uTime * 2.8);
    float stripe = smoothstep(0.35, 0.52, chev) * (1.0 - smoothstep(0.75, 0.92, chev));
    vec3 glow = mix(base, vec3(1.0, 0.98, 0.55), stripe * 0.85);
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.2);
    vec3 lit = glow * (1.08 + fresnel * 0.45);
    fragColor = vec4(lit, uAlpha);
    return;
  }
  // Material 5: Razor-sharp black & white checkered Start/Finish strip & banner!
  else if (mat > 4.5 && mat < 5.5) {
    float cx = floor(vUv.x);
    float cy = floor(vUv.y);
    float chk = mod(cx + cy, 2.0);
    base = mix(vec3(0.10, 0.12, 0.16), vec3(0.99, 0.99, 1.0), chk);
  }
  // Material 6: Soft airy sunlit Mediterranean white clouds!
  else if (mat > 5.5) {
    vec3 cloudCol = mix(vec3(0.84, 0.93, 1.0), vec3(1.0, 0.99, 0.96), smoothstep(-0.35, 0.65, N.y));
    fragColor = vec4(cloudCol, uAlpha);
    return;
  }

  // Bright, airy daytime hemisphere lighting + warm directional sun + crisp specular!
  float ndl = max(dot(N, L), 0.0);
  vec3 hemi = mix(vec3(0.64, 0.60, 0.52), vec3(0.70, 0.86, 1.0), N.y * 0.5 + 0.5);
  vec3 sunCol = vec3(1.06, 1.02, 0.92);
  vec3 lit = base * (hemi * 0.62 + sunCol * ndl * 0.76);

  // Glossy specular & rim pop for karts/helmets (mat 1) and sparkling water (mat 3).
  if ((mat > 0.5 && mat < 1.5) || (mat > 2.5 && mat < 3.5)) {
    vec3 H = normalize(L + V);
    float shininess = (mat > 2.5) ? 92.0 : 42.0;
    float specStr = (mat > 2.5) ? 0.85 : 0.46;
    float spec = pow(max(dot(N, H), 0.0), shininess) * specStr;
    float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0) * 0.24;
    lit += vec3(1.0, 0.98, 0.90) * spec + vec3(0.75, 0.92, 1.0) * rim;
  }

  // Gentle sunlit coastal horizon mist far away so foreground stays razor-crisp.
  float dist = length(vWorldPos - uCamPos);
  float fog = smoothstep(260.0, 760.0, dist) * 0.62;
  lit = mix(lit, uFogColor, fog);

  fragColor = vec4(lit, uAlpha);
}`;

const FX_VERT = `#version 300 es
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec4 aColor;
uniform mat4 uViewProj;
out vec4 vColor;
void main() {
  vColor = aColor;
  gl_Position = uViewProj * vec4(aPos, 1.0);
}`;

const FX_FRAG = `#version 300 es
precision highp float;
in vec4 vColor;
out vec4 fragColor;
void main() {
  fragColor = vColor;
}`;

function compileShader(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    throw new Error('Shader compile error: ' + gl.getShaderInfoLog(sh));
  }
  return sh;
}

function createProgram(gl, vsSrc, fsSrc) {
  const prog = gl.createProgram();
  gl.attachShader(prog, compileShader(gl, gl.VERTEX_SHADER, vsSrc));
  gl.attachShader(prog, compileShader(gl, gl.FRAGMENT_SHADER, fsSrc));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    throw new Error('Program link error: ' + gl.getProgramInfoLog(prog));
  }
  return prog;
}

export class Renderer3D {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    if (!gl) throw new Error('WebGL2 is required to play Solstice Kart GP.');
    this.gl = gl;

    this.skyProg = createProgram(gl, SKY_VERT, SKY_FRAG);
    this.worldProg = createProgram(gl, WORLD_VERT, WORLD_FRAG);
    this.fxProg = createProgram(gl, FX_VERT, FX_FRAG);

    this.skyVao = this.createFullscreenQuad();
    this.fxBuffer = gl.createBuffer();
    this.fxVao = this.createFxVao();

    this.worldGpu = null;
    this.kartBodyGpus = RACER_ROSTER.map((r) => this.uploadMesh(buildKartBodyGeometry(r.color, r.accent, r.visor)));
    this.wheelGpu = this.uploadMesh(buildWheelGeometry());
    this.itemBoxGpu = this.uploadMesh(buildItemBoxGeometry());
    this.dartGpu = this.uploadMesh(buildProjectileGeometry('solar_dart'));
    this.bombGpu = this.uploadMesh(buildProjectileGeometry('ember_bomb'));
    this.tarGpu = this.uploadMesh(buildProjectileGeometry('tar'));
    this.shieldGpu = this.uploadMesh(buildProjectileGeometry('shield'));
    this.podiumGpu = this.uploadMesh(buildPodiumGeometry());

    // Dynamic visual effects pools.
    this.particles = [];
    this.skidMarks = [];
    this.confetti = [];

    // Smooth dynamic chase camera state.
    this.camPos = { x: 0, y: 12, z: -20 };
    this.camTarget = { x: 0, y: 6, z: 0 };
    this.camFov = 58;
    this.viewProj = mat4Identity();
    this.time = 0;

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
  }

  createFullscreenQuad() {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    return vao;
  }

  createFxVao() {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.fxBuffer);
    const stride = 7 * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, stride, 12);
    gl.bindVertexArray(null);
    return vao;
  }

  uploadMesh(data) {
    const gl = this.gl;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, data.vertices, gl.STATIC_DRAW);

    const stride = STRIDE_FLOATS * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 24);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 2, gl.FLOAT, false, stride, 36);
    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 1, gl.FLOAT, false, stride, 44);

    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);

    return { vao, vbo, ibo, count: data.indices.length };
  }

  loadTrack(track) {
    const gl = this.gl;
    if (this.worldGpu) {
      gl.deleteVertexArray(this.worldGpu.vao);
      gl.deleteBuffer(this.worldGpu.vbo);
      gl.deleteBuffer(this.worldGpu.ibo);
    }
    this.worldGpu = this.uploadMesh(buildWorldGeometry(track));
    this.clearEffects();
  }

  clearEffects() {
    this.particles.length = 0;
    this.skidMarks.length = 0;
    this.confetti.length = 0;
  }

  spawnSparkBurst(pos, color, count = 8, spread = 4.2, size = 0.22, baseVel = null) {
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: pos.x + (Math.random() - 0.5) * 0.28,
        y: pos.y + 0.08 + Math.random() * 0.22,
        z: pos.z + (Math.random() - 0.5) * 0.28,
        vx: (baseVel?.x ?? 0) + (Math.random() - 0.5) * spread,
        vy: (baseVel?.y ?? 1.5) + Math.random() * spread * 0.65,
        vz: (baseVel?.z ?? 0) + (Math.random() - 0.5) * spread,
        r: color[0], g: color[1], b: color[2],
        size: size * (0.6 + Math.random() * 0.7),
        age: 0,
        life: 0.20 + Math.random() * 0.22,
      });
    }
    if (this.particles.length > 650) {
      this.particles.splice(0, this.particles.length - 650);
    }
  }

  addSkidPair(posL, posR, yaw) {
    this.skidMarks.push({ posL, posR, yaw, age: 0, life: 5.5 });
    if (this.skidMarks.length > 260) this.skidMarks.shift();
  }

  seedPodiumConfetti(centerPos) {
    this.confetti.length = 0;
    const palette = [
      [1.0, 0.22, 0.34], [1.0, 0.84, 0.14], [0.10, 0.82, 1.0],
      [0.20, 0.90, 0.46], [0.88, 0.32, 1.0], [1.0, 0.52, 0.12],
    ];
    for (let i = 0; i < 150; i++) {
      const c = palette[i % palette.length];
      this.confetti.push({
        x: centerPos.x + (Math.random() - 0.5) * 24,
        y: centerPos.y + 1.5 + Math.random() * 14,
        z: centerPos.z + (Math.random() - 0.5) * 16,
        vy: -1.8 - Math.random() * 2.2,
        phase: Math.random() * 6.28,
        r: c[0], g: c[1], b: c[2],
        size: 0.22 + Math.random() * 0.18,
      });
    }
  }

  stepEffects(dt, karts) {
    this.time += dt;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      if (p.age >= p.life) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vy -= 14 * dt;
    }
    for (let i = this.skidMarks.length - 1; i >= 0; i--) {
      this.skidMarks[i].age += dt;
      if (this.skidMarks[i].age >= this.skidMarks[i].life) {
        this.skidMarks.splice(i, 1);
      }
    }
    for (const c of this.confetti) {
      c.y += c.vy * dt;
      c.x += Math.sin(this.time * 3.0 + c.phase) * 1.4 * dt;
      if (c.y < 4.5) c.y += 14.0;
    }

    // Spawn continuous vivid 3-tier drift spark streaks flying back & out from rear tires!
    for (const kart of karts) {
      if (kart.driftDir !== 0 && !kart.airborne && kart.speed > 18) {
        const tierIdx = clamp(kart.driftTier - 1, 0, 2);
        const col = kart.driftTier > 0 ? DRIFT_TIERS[tierIdx].color : [0.85, 0.94, 1.0];
        const yawVis = kart.yaw + kart.driftAngle;
        const back = forwardFromYaw(yawVis);
        const right = rightFromYaw(yawVis);
        for (const side of [-1.04, 1.04]) {
          const spPos = {
            x: kart.pos.x - back.x * 1.48 + right.x * side,
            y: kart.pos.y + 0.12,
            z: kart.pos.z - back.z * 1.48 + right.z * side,
          };
          const sprayVel = {
            x: -back.x * 8.5 + right.x * (side * 3.8),
            y: 1.4 + kart.driftTier * 0.7,
            z: -back.z * 8.5 + right.z * (side * 3.8),
          };
          this.spawnSparkBurst(spPos, col, kart.driftTier >= 2 ? 2 : 1, 3.2, 0.12 + kart.driftTier * 0.02, sprayVel);
        }
      }
    }
  }

  snapCameraToKart(kart, customOffset = null) {
    const fwd = forwardFromYaw(kart.yaw);
    const right = rightFromYaw(kart.yaw);
    const dist = customOffset?.dist ?? 9.2;
    const height = customOffset?.height ?? 4.1;
    const lat = customOffset?.lateral ?? 0;
    this.camPos = {
      x: kart.pos.x - fwd.x * dist + right.x * lat,
      y: kart.pos.y + height,
      z: kart.pos.z - fwd.z * dist + right.z * lat,
    };
    this.camTarget = {
      x: kart.pos.x + fwd.x * 10.5,
      y: kart.pos.y + 1.55,
      z: kart.pos.z + fwd.z * 10.5,
    };
    this.camFov = customOffset?.fov ?? 58;
  }

  updateCamera(playerKart, mode, track, dt, cameraOverride = null) {
    if (cameraOverride) {
      this.camPos = { ...cameraOverride.pos };
      this.camTarget = { ...cameraOverride.target };
      this.camFov = cameraOverride.fov ?? 58;
      return;
    }

    if (mode === 'podium') {
      const sf = sampleTrackAtT(track, 0.015);
      const orbit = Math.sin(this.time * 0.45) * 0.24;
      const fwd = forwardFromYaw(sf.yaw + orbit);
      const right = rightFromYaw(sf.yaw + orbit);
      const pCenter = { x: sf.pos.x, y: sf.pos.y + 2.4, z: sf.pos.z };
      this.camPos = {
        x: pCenter.x + fwd.x * 15.8 + right.x * 2.4,
        y: pCenter.y + 4.0,
        z: pCenter.z + fwd.z * 15.8 + right.z * 2.4,
      };
      this.camTarget = { x: pCenter.x - right.x * 1.6, y: pCenter.y + 0.3, z: pCenter.z };
      this.camFov = 50;
      return;
    }

    if (mode === 'title') {
      const f = sampleTrackAtT(track, (this.time * 0.022) % 1);
      const right = rightFromYaw(f.yaw);
      this.camPos = {
        x: f.pos.x - f.tangent.x * 16 + right.x * 10,
        y: f.pos.y + 9.5,
        z: f.pos.z - f.tangent.z * 16 + right.z * 10,
      };
      this.camTarget = {
        x: f.pos.x + f.tangent.x * 18,
        y: f.pos.y + 2.0,
        z: f.pos.z + f.tangent.z * 18,
      };
      this.camFov = 56;
      return;
    }

    // Dynamic racing chase camera with 3 selectable views: 'chase', 'wide', and 'bumper'.
    const camMode = this.cameraMode ?? 'chase';
    const boosting = playerKart.boostTimer > 0;
    const baseFov = camMode === 'wide' ? 66 : (camMode === 'bumper' ? 68 : 58);
    const targetFov = boosting ? baseFov + 11 : (playerKart.airborne ? baseFov + 6 : baseFov);
    this.camFov = lerp(this.camFov, targetFov, Math.min(1, dt * 6.5));

    const fwd = forwardFromYaw(playerKart.yaw);
    const right = rightFromYaw(playerKart.yaw);
    let backDist = boosting ? 10.2 : (playerKart.airborne ? 10.6 : 8.9);
    let camHeight = playerKart.airborne ? 4.8 : 4.05;
    let driftSwing = -playerKart.driftDir * 1.85;
    let targetDist = 11.5;

    if (camMode === 'wide') {
      backDist += 3.6;
      camHeight += 1.65;
      driftSwing *= 1.15;
    } else if (camMode === 'bumper') {
      backDist = -0.85;
      camHeight = 1.65;
      driftSwing = 0;
      targetDist = 22.0;
    }

    const desiredPos = {
      x: playerKart.pos.x - fwd.x * backDist + right.x * driftSwing,
      y: playerKart.pos.y + camHeight,
      z: playerKart.pos.z - fwd.z * backDist + right.z * driftSwing,
    };
    const desiredTarget = {
      x: playerKart.pos.x + fwd.x * targetDist,
      y: playerKart.pos.y + (camMode === 'bumper' ? 1.45 : 1.55),
      z: playerKart.pos.z + fwd.z * targetDist,
    };

    const smooth = Math.min(1, dt * 11.5);
    this.camPos = v3Lerp(this.camPos, desiredPos, smooth);
    this.camTarget = v3Lerp(this.camTarget, desiredTarget, Math.min(1, dt * 14));
  }

  resizeIfNeeded() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.floor(this.canvas.clientWidth * dpr);
    const h = Math.floor(this.canvas.clientHeight * dpr);
    if (w > 0 && h > 0 && (this.canvas.width !== w || this.canvas.height !== h)) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  render(state) {
    const gl = this.gl;
    this.resizeIfNeeded();
    const w = this.canvas.width;
    const h = this.canvas.height;
    gl.viewport(0, 0, w, h);

    const { track, karts, itemSys, mode, countdownLight, podiumWinners } = state;
    const theme = track.theme;

    // Build camera matrices.
    const proj = mat4Perspective(this.camFov * DEG2RAD, w / Math.max(1, h), 0.35, 1100);
    const view = mat4LookAt(this.camPos, this.camTarget, { x: 0, y: 1, z: 0 });
    this.viewProj = mat4Multiply(proj, view);

    gl.clearColor(theme.skyMid[0], theme.skyMid[1], theme.skyMid[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // 1. Render bright Mediterranean daylight sky dome & glowing sun.
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.useProgram(this.skyProg);
    gl.uniform3fv(gl.getUniformLocation(this.skyProg, 'uSkyTop'), theme.skyTop);
    gl.uniform3fv(gl.getUniformLocation(this.skyProg, 'uSkyMid'), theme.skyMid);
    gl.uniform3fv(gl.getUniformLocation(this.skyProg, 'uSkyHorizon'), theme.skyHorizon);
    gl.uniform2f(gl.getUniformLocation(this.skyProg, 'uSunScreen'), 0.78, 0.84);
    gl.bindVertexArray(this.skyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);

    // 2. Render static track, cliffs, ocean, shortcut sky-ramp, lighthouse, grandstands, gantry.
    gl.useProgram(this.worldProg);
    const uViewProj = gl.getUniformLocation(this.worldProg, 'uViewProj');
    const uModel = gl.getUniformLocation(this.worldProg, 'uModel');
    const uCamPos = gl.getUniformLocation(this.worldProg, 'uCamPos');
    const uSunDir = gl.getUniformLocation(this.worldProg, 'uSunDir');
    const uFogColor = gl.getUniformLocation(this.worldProg, 'uFogColor');
    const uWaterDeep = gl.getUniformLocation(this.worldProg, 'uWaterDeep');
    const uTime = gl.getUniformLocation(this.worldProg, 'uTime');
    const uAlpha = gl.getUniformLocation(this.worldProg, 'uAlpha');

    gl.uniformMatrix4fv(uViewProj, false, this.viewProj);
    gl.uniform3f(uCamPos, this.camPos.x, this.camPos.y, this.camPos.z);
    gl.uniform3f(uSunDir, 0.48, 0.82, 0.34);
    gl.uniform3fv(uFogColor, theme.fogColor);
    gl.uniform3fv(uWaterDeep, theme.waterDeep);
    gl.uniform1f(uTime, this.time);
    gl.uniform1f(uAlpha, 1.0);

    const identity = mat4Identity();
    if (this.worldGpu) {
      gl.uniformMatrix4fv(uModel, false, identity);
      gl.bindVertexArray(this.worldGpu.vao);
      gl.drawElements(gl.TRIANGLES, this.worldGpu.count, gl.UNSIGNED_INT, 0);
    }

    // 3. Render 3D Winner's Podium & Top-3 Celebrating Karts when in podium mode!
    if (mode === 'podium') {
      const sf = sampleTrackAtT(track, 0.015);
      const podModel = mat4FromTransform(sf.pos, sf.yaw, 0, 0, 1, 1, 1);
      gl.uniformMatrix4fv(uModel, false, podModel);
      gl.bindVertexArray(this.podiumGpu.vao);
      gl.drawElements(gl.TRIANGLES, this.podiumGpu.count, gl.UNSIGNED_INT, 0);

      // Local -X maps to +right in our basis, so 2nd (silver step at local x=-5) is at +5.0*right,
      // and 3rd (bronze step at local x=+5) is at -5.0*right; karts face +yaw directly toward camera!
      const slots = [
        { lat: 0.0,  yOff: 2.72, scale: 1.15, turn: 0.04 },  // 1st place center gold
        { lat: 5.0,  yOff: 1.92, scale: 1.06, turn: -0.14 }, // 2nd place silver (camera-left)
        { lat: -5.0, yOff: 1.32, scale: 1.06, turn: 0.14 },  // 3rd place bronze (camera-right)
      ];
      const winners = podiumWinners ?? karts.slice(0, 3);
      for (let i = 0; i < Math.min(3, winners.length); i++) {
        const wKart = winners[i];
        const sl = slots[i];
        const pos = v3Add(sf.pos, v3Scale(sf.right, sl.lat));
        pos.y += sl.yOff + Math.abs(Math.sin(this.time * 4.0 + i)) * (i === 0 ? 0.14 : 0.05);
        this.drawKart(uModel, wKart, pos, sf.yaw + sl.turn, 0, 0, sl.scale);
      }
    } else {
      // 4. Render all 8 colorful karts & spinning steerable wheels!
      for (const kart of karts) {
        // Brief blink feedback during post-hit invulnerability.
        if (kart.invulnTimer > 0 && kart.spinTimer <= 0 && Math.floor(this.time * 18) % 2 === 0) {
          // Subtle alpha pulse without hiding kart completely.
        }
        const visYaw = kart.yaw + kart.driftAngle + kart.spinAngle;
        this.drawKart(uModel, kart, kart.pos, visYaw, kart.pitch, kart.roll, 1.0);
      }
    }

    // 5. Render glowing floating '?' item crates.
    for (const box of track.itemBoxes) {
      if (!box.active) continue;
      const bob = Math.sin(this.time * 3.2 + box.phase) * 0.28;
      const pos = { x: box.pos.x, y: box.pos.y + bob, z: box.pos.z };
      const m = mat4FromTransform(pos, this.time * 1.9 + box.phase, 0.42, 0.35, 1, 1, 1);
      gl.uniformMatrix4fv(uModel, false, m);
      gl.bindVertexArray(this.itemBoxGpu.vao);
      gl.drawElements(gl.TRIANGLES, this.itemBoxGpu.count, gl.UNSIGNED_INT, 0);
    }

    // 6. Render active projectiles (Homing Solar Darts, Arcing Ember Bombs) & Tar hazards!
    for (const p of itemSys.projectiles) {
      const gpu = p.kind === 'solar_dart' ? this.dartGpu : this.bombGpu;
      const spin = p.kind === 'ember_bomb' ? this.time * 5.0 : p.yaw;
      const m = mat4FromTransform(p.pos, spin, 0, 0, 1.2, 1.2, 1.2);
      gl.uniformMatrix4fv(uModel, false, m);
      gl.bindVertexArray(gpu.vao);
      gl.drawElements(gl.TRIANGLES, gpu.count, gl.UNSIGNED_INT, 0);
    }
    for (const h of itemSys.hazards) {
      const m = mat4FromTransform(h.pos, 0, 0, 0, 1, 1, 1);
      gl.uniformMatrix4fv(uModel, false, m);
      gl.bindVertexArray(this.tarGpu.vao);
      gl.drawElements(gl.TRIANGLES, this.tarGpu.count, gl.UNSIGNED_INT, 0);
    }

    // 7. Translucent Aegis Prism Shields orbiting protected karts!
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.uniform1f(uAlpha, 0.34);
    for (const kart of karts) {
      if (kart.shieldTimer > 0 && mode !== 'podium') {
        const pulse = 1.0 + Math.sin(this.time * 8.0) * 0.05;
        const m = mat4FromTransform(kart.pos, this.time * 2.2, 0, 0, pulse, pulse, pulse);
        gl.uniformMatrix4fv(uModel, false, m);
        gl.bindVertexArray(this.shieldGpu.vao);
        gl.drawElements(gl.TRIANGLES, this.shieldGpu.count, gl.UNSIGNED_INT, 0);
      }
    }
    gl.uniform1f(uAlpha, 1.0);
    gl.depthMask(true);

    // 8. Dynamic FX geometry pass: contact shadows, tire skidmarks, dual exhaust flames,
    //    ground bomb blast danger rings, incoming lock rings, traffic lights, lighthouse beam, sparks & confetti!
    this.renderDynamicFx(state, countdownLight);
  }

  drawKart(uModel, kart, pos, visYaw, pitch, roll, scale) {
    const gl = this.gl;
    const bodyModel = mat4FromTransform(pos, visYaw, pitch, roll, scale, scale, scale);
    gl.uniformMatrix4fv(uModel, false, bodyModel);
    const bodyGpu = this.kartBodyGpus[kart.id % this.kartBodyGpus.length];
    gl.bindVertexArray(bodyGpu.vao);
    gl.drawElements(gl.TRIANGLES, bodyGpu.count, gl.UNSIGNED_INT, 0);

    // Four wheels with steering & spin!
    const wheelOffsets = [
      { lx: -0.92, ly: 0.38, lz:  0.88, front: true },
      { lx:  0.92, ly: 0.38, lz:  0.88, front: true },
      { lx: -0.96, ly: 0.40, lz: -0.84, front: false },
      { lx:  0.96, ly: 0.40, lz: -0.84, front: false },
    ];
    const fwd = forwardFromYaw(visYaw);
    const right = rightFromYaw(visYaw);
    gl.bindVertexArray(this.wheelGpu.vao);
    for (const wo of wheelOffsets) {
      // Note: local -X corresponds to +right in our convention.
      const wx = pos.x - right.x * wo.lx * scale + fwd.x * wo.lz * scale;
      const wy = pos.y + wo.ly * scale;
      const wz = pos.z - right.z * wo.lx * scale + fwd.z * wo.lz * scale;
      const steerYaw = wo.front ? visYaw - kart.steerVisual * 0.42 : visYaw;
      const ws = wo.front ? 0.92 * scale : 1.06 * scale;
      const wm = mat4FromTransform({ x: wx, y: wy, z: wz }, steerYaw, kart.wheelSpin, 0, ws, ws, ws);
      gl.uniformMatrix4fv(uModel, false, wm);
      gl.drawElements(gl.TRIANGLES, this.wheelGpu.count, gl.UNSIGNED_INT, 0);
    }
  }

  renderDynamicFx(state, countdownLight) {
    const gl = this.gl;
    const { track, karts, itemSys, mode } = state;
    const verts = [];

    const pushTri = (a, b, c, r, g, bl, al) => {
      verts.push(
        a.x, a.y, a.z, r, g, bl, al,
        b.x, b.y, b.z, r, g, bl, al,
        c.x, c.y, c.z, r, g, bl, al,
      );
    };
    const pushDisc = (cx, cy, cz, rx, rz, segs, r, g, b, a) => {
      const center = { x: cx, y: cy, z: cz };
      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2;
        const a1 = ((i + 1) / segs) * Math.PI * 2;
        pushTri(
          center,
          { x: cx + Math.cos(a0) * rx, y: cy, z: cz + Math.sin(a0) * rz },
          { x: cx + Math.cos(a1) * rx, y: cy, z: cz + Math.sin(a1) * rz },
          r, g, b, a,
        );
      }
    };
    const pushRing = (cx, cy, cz, rIn, rOut, segs, r, g, b, a) => {
      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2;
        const a1 = ((i + 1) / segs) * Math.PI * 2;
        const c0 = Math.cos(a0), s0 = Math.sin(a0);
        const c1 = Math.cos(a1), s1 = Math.sin(a1);
        const i0 = { x: cx + c0 * rIn, y: cy, z: cz + s0 * rIn };
        const o0 = { x: cx + c0 * rOut, y: cy, z: cz + s0 * rOut };
        const o1 = { x: cx + c1 * rOut, y: cy, z: cz + s1 * rOut };
        const i1 = { x: cx + c1 * rIn, y: cy, z: cz + s1 * rIn };
        pushTri(i0, o0, o1, r, g, b, a);
        pushTri(i0, o1, i1, r, g, b, a);
      }
    };

    // A. Grounded dark oval contact shadows beneath every kart & item box!
    if (mode !== 'podium') {
      for (const kart of karts) {
        const air = Math.max(0, kart.pos.y - kart.groundY);
        const shrink = clamp(1 - air * 0.08, 0.35, 1.0);
        pushDisc(kart.pos.x, kart.groundY + 0.07, kart.pos.z, 1.55 * shrink, 2.05 * shrink, 12, 0.04, 0.07, 0.12, 0.44 * shrink);
      }
    }
    for (const box of track.itemBoxes) {
      if (!box.active) continue;
      pushRing(box.pos.x, box.groundY + 0.09, box.pos.z, 0.75, 1.35, 14, 1.0, 0.86, 0.18, 0.58);
    }

    // B. Crisp dark curved rubber skidmarks painted along drifting rear tire tracks!
    for (let i = 1; i < this.skidMarks.length; i++) {
      const prev = this.skidMarks[i - 1];
      const curr = this.skidMarks[i];
      if (Math.hypot(curr.posL.x - prev.posL.x, curr.posL.z - prev.posL.z) > 4.5) continue;
      const fade = clamp(1 - curr.age / curr.life, 0, 1) * 0.56;
      const rVec = rightFromYaw(curr.yaw);
      const w = 0.22;
      for (const pair of [[prev.posL, curr.posL], [prev.posR, curr.posR]]) {
        const p0 = pair[0], p1 = pair[1];
        const a = { x: p0.x - rVec.x * w, y: p0.y + 0.03, z: p0.z - rVec.z * w };
        const b = { x: p0.x + rVec.x * w, y: p0.y + 0.03, z: p0.z + rVec.z * w };
        const c = { x: p1.x + rVec.x * w, y: p1.y + 0.03, z: p1.z + rVec.z * w };
        const d = { x: p1.x - rVec.x * w, y: p1.y + 0.03, z: p1.z - rVec.z * w };
        pushTri(a, b, c, 0.07, 0.08, 0.11, fade);
        pushTri(a, c, d, 0.07, 0.08, 0.11, fade);
      }
    }

    // C. Dual Exhaust Boost Flames shooting out of twin chrome tailpipes!
    if (mode !== 'podium') {
      for (const kart of karts) {
        const activeBoost = kart.boostTimer > 0 || (mode === 'countdown' && countdownLight === 'go');
        if (!activeBoost) continue;
        const visYaw = kart.yaw + kart.driftAngle + kart.spinAngle;
        const fwd = forwardFromYaw(visYaw);
        const right = rightFromYaw(visYaw);
        const flameLen = (mode === 'countdown' ? 1.5 : 2.2 + Math.sin(this.time * 42 + kart.id) * 0.65);
        const fc = kart.boostColor ?? [1.0, 0.72, 0.14];
        for (const side of [-0.36, 0.36]) {
          const base = {
            x: kart.pos.x - fwd.x * 1.68 + right.x * side,
            y: kart.pos.y + 0.74,
            z: kart.pos.z - fwd.z * 1.68 + right.z * side,
          };
          const tip = {
            x: base.x - fwd.x * flameLen,
            y: base.y + 0.08,
            z: base.z - fwd.z * flameLen,
          };
          const l1 = { x: base.x - right.x * 0.24, y: base.y, z: base.z - right.z * 0.24 };
          const r1 = { x: base.x + right.x * 0.24, y: base.y, z: base.z + right.z * 0.24 };
          const u1 = { x: base.x, y: base.y + 0.24, z: base.z };
          const d1 = { x: base.x, y: base.y - 0.20, z: base.z };
          pushTri(l1, r1, tip, fc[0], fc[1], fc[2], 0.92);
          pushTri(u1, d1, tip, 1.0, 0.98, 0.78, 0.95);
        }
      }
    }

    // D. Pre-hit Item Telegraphs in 3D: Ember Bomb Ground Blast Warning Circle & Dart Trail Rings!
    for (const p of itemSys.projectiles) {
      if (p.kind === 'ember_bomb') {
        const pulse = 0.72 + Math.sin(this.time * 22) * 0.25;
        pushDisc(p.landPos.x, p.landPos.y + 0.08, p.landPos.z, p.blastRadius, p.blastRadius, 24, 1.0, 0.18, 0.14, 0.28 * pulse);
        pushRing(p.landPos.x, p.landPos.y + 0.11, p.landPos.z, p.blastRadius - 0.55, p.blastRadius, 24, 1.0, 0.22, 0.12, 0.92);
        const shrinkR = Math.max(0.5, p.blastRadius * (1 - clamp(p.age / p.flightDur, 0, 1)));
        pushRing(p.landPos.x, p.landPos.y + 0.13, p.landPos.z, shrinkR - 0.35, shrinkR, 20, 1.0, 0.92, 0.22, 0.95);
      } else if (p.kind === 'solar_dart') {
        // Vivid glowing red-gold streak behind homing dart.
        const fwd = forwardFromYaw(p.yaw);
        const tail = { x: p.pos.x - fwd.x * 5.2, y: p.pos.y, z: p.pos.z - fwd.z * 5.2 };
        pushTri(
          { x: p.pos.x, y: p.pos.y + 0.36, z: p.pos.z },
          { x: p.pos.x, y: p.pos.y - 0.36, z: p.pos.z },
          tail,
          1.0, 0.32, 0.18, 0.85,
        );
      }
    }

    // Expanding impact rings.
    for (const b of itemSys.bursts) {
      const f = clamp(b.age / b.life, 0, 1);
      const r = lerp(1.0, b.maxRadius, f);
      pushRing(b.pos.x, b.pos.y + 0.25, b.pos.z, Math.max(0.2, r - 0.9), r, 20, b.color[0], b.color[1], b.color[2], (1 - f) * 0.85);
    }

    // E. Glowing Traffic Light Pods hanging under the Start/Finish Gantry Arch!
    const sf = sampleTrackAtT(track, 0.0);
    const lightOff = [-3.0, 0.0, 3.0];
    for (let li = 0; li < 3; li++) {
      const lp = {
        x: sf.pos.x + sf.right.x * lightOff[li],
        y: sf.pos.y + 8.3,
        z: sf.pos.z + sf.right.z * lightOff[li],
      };
      let col = [0.22, 0.25, 0.30];
      if (countdownLight === 'go') col = [0.12, 1.0, 0.36];
      else if (countdownLight === 'red' && li <= 0) col = [1.0, 0.18, 0.20];
      else if (countdownLight === 'red2' && li <= 1) col = [1.0, 0.24, 0.18];
      else if (countdownLight === 'amber') col = [1.0, 0.82, 0.12];
      // Billboard glowing lens.
      this.pushBillboardQuad(verts, lp, 0.82, col[0], col[1], col[2], 0.98);
    }

    // F. Rotating Golden Beacon Beam from the Solstice Lighthouse!
    if (track.lighthouseBeacon) {
      const lb = track.lighthouseBeacon;
      const ang = this.time * 0.9;
      const dx = Math.cos(ang), dz = Math.sin(ang);
      const px = -dz, pz = dx;
      const far = { x: lb.x + dx * 48, y: lb.y - 3, z: lb.z + dz * 48 };
      pushTri(
        lb,
        { x: far.x + px * 5.5, y: far.y + 3.0, z: far.z + pz * 5.5 },
        { x: far.x - px * 5.5, y: far.y - 3.0, z: far.z - pz * 5.5 },
        1.0, 0.95, 0.52, 0.22,
      );
    }

    // G. Sleek Glowing Directional Drift Spark Streaks (sharp velocity-aligned rays + hot core)!
    for (const p of this.particles) {
      const alpha = clamp(1 - p.age / p.life, 0, 1);
      const tail = {
        x: p.x - p.vx * 0.085,
        y: p.y - p.vy * 0.075,
        z: p.z - p.vz * 0.085,
      };
      const w = p.size * (0.45 + alpha * 0.55);
      pushTri(
        { x: p.x, y: p.y + w, z: p.z },
        { x: p.x, y: p.y - w, z: p.z },
        tail,
        p.r, p.g, p.b, alpha * 0.96,
      );
      pushTri(
        { x: p.x + w, y: p.y, z: p.z },
        { x: p.x - w, y: p.y, z: p.z },
        tail,
        1.0, 0.96, 0.88, alpha * 0.85,
      );
    }

    // H. Crisp Fluttering Ribbon Confetti Petals in Podium Mode!
    if (mode === 'podium') {
      for (const c of this.confetti) {
        const s = c.size * 0.72;
        const rot = this.time * 4.2 + c.phase;
        const rx = Math.cos(rot) * s;
        const rz = Math.sin(rot) * s;
        pushTri(
          { x: c.x - rx, y: c.y, z: c.z - rz },
          { x: c.x, y: c.y + s * 1.4, z: c.z },
          { x: c.x + rx, y: c.y, z: c.z + rz },
          c.r, c.g, c.b, 0.96,
        );
        pushTri(
          { x: c.x - rx, y: c.y, z: c.z - rz },
          { x: c.x + rx, y: c.y, z: c.z + rz },
          { x: c.x, y: c.y - s * 1.4, z: c.z },
          c.r, c.g, c.b, 0.96,
        );
      }
    }

    if (verts.length === 0) return;
    gl.useProgram(this.fxProg);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.fxProg, 'uViewProj'), false, this.viewProj);
    gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);

    gl.bindVertexArray(this.fxVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.fxBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.DYNAMIC_DRAW);
    gl.drawArrays(gl.TRIANGLES, 0, verts.length / 7);

    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.enable(gl.CULL_FACE);
  }

  pushBillboardQuad(verts, pos, size, r, g, b, a) {
    // Camera-aligned quad in world space.
    const fwd = {
      x: this.camTarget.x - this.camPos.x,
      y: this.camTarget.y - this.camPos.y,
      z: this.camTarget.z - this.camPos.z,
    };
    const len = Math.max(1e-5, Math.hypot(fwd.x, fwd.z));
    const rx = (-fwd.z / len) * size;
    const rz = (fwd.x / len) * size;
    const uy = size;
    verts.push(
      pos.x - rx, pos.y - uy, pos.z - rz, r, g, b, a,
      pos.x + rx, pos.y - uy, pos.z + rz, r, g, b, a,
      pos.x + rx, pos.y + uy, pos.z + rz, r, g, b, a,
      pos.x - rx, pos.y - uy, pos.z - rz, r, g, b, a,
      pos.x + rx, pos.y + uy, pos.z + rz, r, g, b, a,
      pos.x - rx, pos.y + uy, pos.z - rz, r, g, b, a,
    );
  }
}
