// High-contrast racing HUD, live color-coded minimap (with dashed golden shortcut),
// screen-space 3D overlay (floating '?' crate badges, shortcut signpost, pre-hit threat reticles,
// boost speed lines), and Winner's Podium standings panel.

import { clamp, projectPoint } from './math.js';
import { ITEM_CATALOG, ITEM_IDS } from './items.js';
import { DRIFT_TIERS } from './physics.js';
import { sampleShortcutAtU } from './tracks.js';

export function formatRaceTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '--:--.-';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const t = Math.floor((sec * 10) % 10);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${t}`;
}

export function ordinalSuffix(n) {
  if (n === 1) return 'ST';
  if (n === 2) return 'ND';
  if (n === 3) return 'RD';
  return 'TH';
}

export class RaceHud {
  constructor() {
    this.elHud = document.getElementById('hud');
    this.elRankNum = document.getElementById('rankNum');
    this.elRankOrd = document.getElementById('rankOrd');
    this.elRankCard = document.getElementById('rankCard');
    this.elLapVal = document.getElementById('lapVal');
    this.elTimeVal = document.getElementById('timeVal');
    this.elTrackPill = document.getElementById('trackPill');

    this.elItemBox = document.getElementById('itemBox');
    this.elItemIcon = document.getElementById('itemIcon');
    this.elItemName = document.getElementById('itemName');
    this.elItemCharges = document.getElementById('itemCharges');

    this.elWarnBanner = document.getElementById('warningBanner');
    this.elWarnText = document.getElementById('warningText');
    this.elCenterCallout = document.getElementById('centerCallout');

    this.elSpeedNum = document.getElementById('speedNum');
    this.elDriftFill = document.getElementById('driftFill');
    this.elDriftBadge = document.getElementById('driftBadge');
    this.elBoostTag = document.getElementById('boostTag');

    this.minimapCanvas = document.getElementById('minimapCanvas');
    this.minimapCtx = this.minimapCanvas.getContext('2d');
    this.overlayCanvas = document.getElementById('overlayCanvas');
    this.overlayCtx = this.overlayCanvas.getContext('2d');

    this.elTitleOverlay = document.getElementById('titleOverlay');
    this.elPodiumOverlay = document.getElementById('podiumOverlay');
    this.elPodiumTitle = document.getElementById('podiumTitle');
    this.elPodiumSub = document.getElementById('podiumSub');
    this.elPodiumStats = document.getElementById('podiumStats');
    this.elPodiumTable = document.getElementById('podiumTable');
  }

  setModeVisibility(mode) {
    this.elTitleOverlay.classList.toggle('hidden', mode !== 'title');
    this.elPodiumOverlay.classList.toggle('hidden', mode !== 'podium');
    this.elHud.classList.toggle('hidden', mode === 'title' || mode === 'podium');
  }

  setCenterCallout(text, styleClass = '') {
    if (!text) {
      this.elCenterCallout.classList.add('hidden');
      this.elCenterCallout.textContent = '';
      this.elCenterCallout.className = 'center-callout hidden';
      return;
    }
    this.elCenterCallout.textContent = text;
    this.elCenterCallout.className = `center-callout ${styleClass}`;
  }

  update(state, renderer) {
    const { track, karts, itemSys, mode, raceTime } = state;
    const player = karts[0];
    if (!player) return;

    // 1. Update crisp top-left Race Position, Lap Counter & Clock.
    this.elRankNum.textContent = String(player.rank);
    this.elRankOrd.textContent = ordinalSuffix(player.rank);
    this.elRankCard.dataset.rank = player.rank <= 3 ? String(player.rank) : 'other';
    this.elLapVal.textContent = `${Math.min(player.lap, track.laps)} / ${track.laps}`;
    this.elTimeVal.textContent = formatRaceTime(raceTime);
    this.elTrackPill.textContent = track.name.toUpperCase();

    // 2. Update Item Slot Box (with lively roulette animation while rolling!).
    if (player.rouletteTimer > 0) {
      const cycleIdx = Math.floor(renderer.time * 18) % ITEM_IDS.length;
      const spec = ITEM_CATALOG[ITEM_IDS[cycleIdx]];
      this.elItemBox.classList.add('rolling');
      this.elItemBox.style.setProperty('--item-accent', spec.color);
      this.elItemIcon.textContent = spec.icon;
      this.elItemName.textContent = 'ROLLING...';
      this.elItemCharges.textContent = '';
    } else if (player.item) {
      const spec = ITEM_CATALOG[player.item];
      this.elItemBox.classList.remove('rolling');
      this.elItemBox.classList.add('has-item');
      this.elItemBox.style.setProperty('--item-accent', spec.color);
      this.elItemIcon.textContent = spec.icon;
      this.elItemName.textContent = spec.name;
      this.elItemCharges.textContent = player.itemCharges > 1 ? `x${player.itemCharges}` : 'PRESS E';
    } else {
      this.elItemBox.classList.remove('rolling', 'has-item');
      this.elItemBox.style.setProperty('--item-accent', '#64748b');
      this.elItemIcon.textContent = '?';
      this.elItemName.textContent = 'NO ITEM';
      this.elItemCharges.textContent = 'GRAB CRATE';
    }

    // 3. Update Pre-Hit Incoming Threat Telegraph Banner!
    const playerWarning = itemSys.warnings.find((w) => w.targetId === player.id) ?? itemSys.warnings[0];
    const showWarn = Boolean(playerWarning && (playerWarning.targetId === player.id || playerWarning.dist < 30));
    if (showWarn && mode === 'racing') {
      this.elWarnBanner.classList.remove('hidden');
      this.elWarnText.textContent = playerWarning.label;
    } else {
      this.elWarnBanner.classList.add('hidden');
    }

    // 4. Update Speedometer & 3-Tier Drift Charge Gauge (Blue -> Orange -> Purple).
    const kmh = Math.round(Math.abs(player.speed) * 2.45);
    this.elSpeedNum.textContent = String(kmh);
    const driftPct = clamp((player.driftTime / DRIFT_TIERS[2].time) * 100, 0, 100);
    this.elDriftFill.style.width = `${driftPct.toFixed(1)}%`;
    this.elDriftFill.dataset.tier = String(player.driftTier);

    if (player.boostTimer > 0) {
      this.elBoostTag.classList.remove('hidden');
      this.elBoostTag.textContent = player.comboCount >= 2 ? `⚡ DRIFT COMBO x${player.comboCount}!` : '⚡ BOOST SURGE!';
      this.elDriftBadge.textContent = player.shieldTimer > 0 ? 'AEGIS BOOST!' : 'TURBO SURGE!';
      this.elDriftBadge.dataset.tier = 'boost';
    } else if (player.driftDir !== 0) {
      this.elBoostTag.classList.add('hidden');
      if (player.driftTier > 0) {
        this.elDriftBadge.textContent = DRIFT_TIERS[player.driftTier - 1].label;
        this.elDriftBadge.dataset.tier = String(player.driftTier);
      } else {
        this.elDriftBadge.textContent = 'DRIFTING...';
        this.elDriftBadge.dataset.tier = '0';
      }
    } else if (player.shieldTimer > 0) {
      this.elBoostTag.classList.add('hidden');
      this.elDriftBadge.textContent = 'AEGIS SHIELD ON';
      this.elDriftBadge.dataset.tier = '1';
    } else {
      this.elBoostTag.classList.add('hidden');
      this.elDriftBadge.textContent = 'HOLD SPACE TO DRIFT';
      this.elDriftBadge.dataset.tier = '0';
    }

    // 5. Render vibrant live minimap (main track + dashed golden shortcut + 8 color-coded dots).
    if (mode !== 'title' && mode !== 'podium') {
      this.drawMinimap(track, karts);
    }

    // 6. Render crisp 2D screen-space overlay (speed lines, '?' icons on crates, shortcut gate sign, incoming reticles, podium labels).
    this.drawWorldOverlay(state, renderer);
  }

  drawMinimap(track, karts) {
    const canvas = this.minimapCanvas;
    const ctx = this.minimapCtx;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const b = track.bounds;
    const pad = 20;
    const spanX = Math.max(1, b.maxX - b.minX);
    const spanZ = Math.max(1, b.maxZ - b.minZ);
    const scale = Math.min((w - pad * 2) / spanX, (h - pad * 2) / spanZ);
    const offX = (w - spanX * scale) * 0.5;
    const offY = (h - spanZ * scale) * 0.5;
    // Mirror X slightly so screen-left matches track-left intuitively.
    const toMap = (x, z) => ({
      x: offX + (b.maxX - x) * scale,
      y: offY + (b.maxZ - z) * scale,
    });

    // Main track white border + slate road core.
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    track.samples.forEach((smp, i) => {
      const pt = toMap(smp.pos.x, smp.pos.z);
      if (i === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.closePath();
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = 11;
    ctx.stroke();
    ctx.strokeStyle = '#364152';
    ctx.lineWidth = 7.5;
    ctx.stroke();

    // Bright dashed golden shortcut route!
    ctx.save();
    ctx.beginPath();
    track.shortcut.samples.forEach((smp, i) => {
      const pt = toMap(smp.pos.x, smp.pos.z);
      if (i === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.setLineDash([6, 4]);
    ctx.strokeStyle = '#ffd60a';
    ctx.lineWidth = 4.2;
    ctx.stroke();
    ctx.restore();

    // Small crisp gold 'JUMP' badge next to shortcut midpoint.
    const scMid = sampleShortcutAtU(track.shortcut, 0.5);
    const scPt = toMap(scMid.pos.x, scMid.pos.z);
    ctx.font = '800 9px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd60a';
    ctx.fillText('SHORTCUT', scPt.x, scPt.y - 8);

    // Checkered Start/Finish tick mark.
    const sfPt = toMap(track.samples[0].pos.x, track.samples[0].pos.z);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(sfPt.x - 6, sfPt.y - 3, 12, 6);
    ctx.fillStyle = '#111827';
    ctx.fillRect(sfPt.x - 6, sfPt.y - 3, 4, 3);
    ctx.fillRect(sfPt.x + 2, sfPt.y - 3, 4, 3);
    ctx.fillRect(sfPt.x - 2, sfPt.y, 4, 3);

    // Draw 7 rival karts first, then Player prominently on top!
    for (let i = karts.length - 1; i >= 0; i--) {
      const k = karts[i];
      const pt = toMap(k.pos.x, k.pos.z);
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, k.isPlayer ? 6.5 : 4.6, 0, Math.PI * 2);
      ctx.fillStyle = k.color;
      ctx.fill();
      ctx.lineWidth = k.isPlayer ? 2.4 : 1.5;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
    }
  }

  drawWorldOverlay(state, renderer) {
    const canvas = this.overlayCanvas;
    const ctx = this.overlayCtx;
    const w = canvas.clientWidth || 1280;
    const h = canvas.clientHeight || 720;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    ctx.clearRect(0, 0, w, h);

    const { track, karts, itemSys, mode, podiumWinners } = state;
    const player = karts[0];
    const vp = renderer.viewProj;

    // 1. Arcade radial speed lines around viewport perimeter during turbo surge!
    if (mode === 'racing' && player && player.boostTimer > 0) {
      const intensity = clamp(player.boostTimer * 0.9, 0.25, 0.95);
      ctx.save();
      const cx = w * 0.5;
      const cy = h * 0.52;
      const rays = 28;
      for (let i = 0; i < rays; i++) {
        const ang = (i / rays) * Math.PI * 2 + Math.sin(renderer.time * 9 + i) * 0.03;
        const inner = Math.min(w, h) * (0.42 + (i % 3) * 0.05);
        const outer = Math.max(w, h) * 0.78;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * inner, cy + Math.sin(ang) * inner);
        ctx.lineTo(cx + Math.cos(ang) * outer, cy + Math.sin(ang) * outer);
        ctx.strokeStyle = i % 2 === 0
          ? `rgba(255, 245, 190, ${0.42 * intensity})`
          : `rgba(110, 235, 255, ${0.38 * intensity})`;
        ctx.lineWidth = 2.2 + (i % 3);
        ctx.stroke();
      }
      ctx.restore();
    }

    if (mode === 'title') return;

    // 2. Crisp glowing '?' emblems centered on nearby visible Item Crates!
    if (mode === 'racing' || mode === 'countdown') {
      for (const box of track.itemBoxes) {
        if (!box.active) continue;
        const dist = Math.hypot(box.pos.x - renderer.camPos.x, box.pos.z - renderer.camPos.z);
        if (dist > 95) continue;
        const p = projectPoint({ x: box.pos.x, y: box.pos.y + 0.15, z: box.pos.z }, vp, w, h);
        if (!p || !p.visible) continue;
        const sz = clamp(420 / Math.max(10, dist), 11, 28);
        ctx.save();
        ctx.font = `900 ${Math.round(sz)}px system-ui, -apple-system, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = Math.max(2.5, sz * 0.18);
        ctx.strokeStyle = 'rgba(120, 48, 0, 0.92)';
        ctx.strokeText('?', p.x, p.y);
        ctx.fillStyle = '#ffffff';
        ctx.fillText('?', p.x, p.y);
        ctx.restore();
      }

      // 3. Bold floating 'SHORTCUT >>>' arch sign over the Shortcut Takeoff & Launch Gates!
      for (const uGate of [0.10, 0.40]) {
        const scGate = sampleShortcutAtU(track.shortcut, uGate);
        const gateDist = Math.hypot(scGate.pos.x - renderer.camPos.x, scGate.pos.z - renderer.camPos.z);
        if (gateDist < 95 && gateDist > 6) {
          const gp = projectPoint({ x: scGate.pos.x, y: scGate.pos.y + 8.4, z: scGate.pos.z }, vp, w, h);
          if (gp && gp.visible) {
            const fs = clamp(Math.round(520 / Math.max(16, gateDist)), 13, 21);
            ctx.save();
            ctx.font = `900 ${fs}px system-ui, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            const text = uGate < 0.2 ? '⚡ SHORTCUT >>>' : '⚡ SKY RAMP JUMP >>>';
            const tw = ctx.measureText(text).width + 22;
            ctx.fillStyle = 'rgba(220, 38, 38, 0.94)';
            ctx.strokeStyle = '#ffd60a';
            ctx.lineWidth = 2.8;
            roundRect(ctx, gp.x - tw * 0.5, gp.y - fs * 0.78, tw, fs * 1.56, 8);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#fff9d6';
            ctx.fillText(text, gp.x, gp.y + 1);
            ctx.restore();
            break;
          }
        }
      }

      // 4. Pre-Hit Item Threat Reticles (Solar Dart Lock-On & Ember Bomb Danger Tag)!
      for (const warn of itemSys.warnings) {
        const pt = projectPoint({ x: warn.pos.x, y: warn.pos.y + 1.6, z: warn.pos.z }, vp, w, h);
        if (!pt || !pt.visible) continue;
        const pulse = 1 + Math.sin(renderer.time * 18) * 0.12;
        const rad = 22 * pulse;
        ctx.save();
        ctx.translate(pt.x, pt.y);
        ctx.strokeStyle = '#ff2b4a';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(0, 0, rad, 0, Math.PI * 2);
        ctx.stroke();
        // Crosshair ticks
        for (let k = 0; k < 4; k++) {
          const a = (k * Math.PI) / 2;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * (rad - 6), Math.sin(a) * (rad - 6));
          ctx.lineTo(Math.cos(a) * (rad + 8), Math.sin(a) * (rad + 8));
          ctx.stroke();
        }
        ctx.fillStyle = 'rgba(220, 38, 38, 0.94)';
        const lbl = warn.kind === 'solar_dart' ? '⚠ SOLAR DART' : '💥 BLAST ZONE';
        ctx.font = '900 12px system-ui, sans-serif';
        const lw = ctx.measureText(lbl).width + 16;
        roundRect(ctx, -lw * 0.5, -rad - 26, lw, 20, 6);
        ctx.fill();
        ctx.fillStyle = '#fff7d6';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(lbl, 0, -rad - 16);
        ctx.restore();
      }
    }

    // 5. Celebratory 1ST / 2ND / 3RD crown badges aligned accurately above each stepped 3D podium kart!
    if (mode === 'podium') {
      const sf = track.samples[4];
      const podiumTags = [
        { lat: 0.0,  yOff: 5.7, text: '👑 1ST · ' + (podiumWinners?.[0]?.name ?? 'SOLSTICE'), bg: '#f59e0b', fg: '#111827' },
        { lat: 5.0,  yOff: 4.6, text: '🥈 2ND · ' + (podiumWinners?.[1]?.name ?? 'MARINA'), bg: '#e2e8f0', fg: '#0f172a' },
        { lat: -5.0, yOff: 3.9, text: '🥉 3RD · ' + (podiumWinners?.[2]?.name ?? 'HELIOS'), bg: '#d97706', fg: '#ffffff' },
      ];
      for (const tag of podiumTags) {
        const wp = {
          x: sf.pos.x + sf.right.x * tag.lat,
          y: sf.pos.y + tag.yOff,
          z: sf.pos.z + sf.right.z * tag.lat,
        };
        const p = projectPoint(wp, vp, w, h);
        if (!p || !p.visible) continue;
        ctx.save();
        ctx.font = '900 15px system-ui, sans-serif';
        const tw = ctx.measureText(tag.text).width + 24;
        ctx.fillStyle = tag.bg;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.6;
        roundRect(ctx, p.x - tw * 0.5, p.y - 16, tw, 32, 16);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = tag.fg;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(tag.text, p.x, p.y + 1);
        ctx.restore();
      }
    }
  }

  populatePodium(standings, player, track) {
    const win = player.rank === 1;
    this.elPodiumTitle.textContent = win
      ? '🏆 1ST PLACE — GRAND PRIX CHAMPION!'
      : `🏁 FINISHED ${player.rank}${ordinalSuffix(player.rank)} PLACE!`;
    this.elPodiumSub.textContent = `${track.name.toUpperCase()} · 3 LAPS COMPLETE`;

    const finishStr = formatRaceTime(player.finishTime || 74.6);
    const bestLapStr = formatRaceTime(Number.isFinite(player.bestLapTime) ? player.bestLapTime : 23.8);
    this.elPodiumStats.innerHTML = `
      <div class="stat-chip"><span>TOTAL TIME</span><strong>${finishStr}</strong></div>
      <div class="stat-chip"><span>BEST LAP</span><strong>${bestLapStr}</strong></div>
      <div class="stat-chip"><span>DRIFT BOOSTS</span><strong>${player.boostCount}</strong></div>
      <div class="stat-chip"><span>ITEMS LANDED</span><strong>${player.hitsLanded}</strong></div>
    `;

    this.elPodiumTable.innerHTML = standings.map((k, idx) => {
      const rank = idx + 1;
      const t = k.finished ? formatRaceTime(k.finishTime) : formatRaceTime((player.finishTime || 74.6) + idx * 1.4 + 0.6);
      const medal = rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : `${rank}.`;
      return `
        <div class="podium-row ${k.isPlayer ? 'is-player' : ''}">
          <span class="p-rank">${medal}</span>
          <span class="p-dot" style="background:${k.color}"></span>
          <span class="p-name">${k.name}${k.isPlayer ? ' (YOU)' : ''}</span>
          <span class="p-time">${t}</span>
        </div>
      `;
    }).join('');
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}
