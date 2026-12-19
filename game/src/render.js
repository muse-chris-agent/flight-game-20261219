// Aurora Vale renderer: a layered pseudo-3D chase view on Canvas 2D.
// Golden-hour sky, parallax snow ridges, patchwork fields, a winding river,
// pine forest, a lit village, balloons, glowing rings and a lit runway,
// plus a glassy instrument HUD. Everything is drawn from code; no assets.

import { clamp, lerp, angDiff, hash2, TAU } from './rng.js';
import { RINGS, RUNWAY, VILLAGE, SUN_AZIMUTH, riverX, treesNear, fieldColor } from './world.js';

const CYAN = '#aee9ff';
const AMBER = '#ffc46b';

function makeProjector(s, W, H) {
  const p = s.plane;
  const focal = H * 1.12;
  const horizon = H * 0.44 + p.pitch * H * 0.9;
  const camAlt = p.alt + (s.view === 'cockpit' ? 2.5 : 9);
  const sinH = Math.sin(p.heading), cosH = Math.cos(p.heading);
  return {
    horizon, focal,
    project(wx, wz, wy) {
      const dx = wx - p.x, dz = wz - p.z;
      const forward = dx * sinH + dz * cosH;
      const right = dx * cosH - dz * sinH;
      if (forward < 3) return null;
      const scale = focal / forward;
      return {
        x: W / 2 + right * scale,
        y: horizon - (wy - camAlt) * scale,
        scale, forward, right,
      };
    },
  };
}

function poly(ctx, pts, fill) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function drawSky(ctx, W, H, s, proj, t) {
  const g = ctx.createLinearGradient(0, -H * 0.3, 0, proj.horizon + H * 0.12);
  g.addColorStop(0, '#232a5e');
  g.addColorStop(0.34, '#4a4a8f');
  g.addColorStop(0.58, '#a35d8f');
  g.addColorStop(0.78, '#e8836b');
  g.addColorStop(0.94, '#ffb36b');
  g.addColorStop(1, '#ffd98a');
  ctx.fillStyle = g;
  ctx.fillRect(-W * 0.4, -H * 0.5, W * 1.8, proj.horizon + H * 0.62);

  // Sun: placed by azimuth relative to heading, low over the ridge.
  const rel = angDiff(SUN_AZIMUTH, s.plane.heading);
  if (Math.abs(rel) < 1.25) {
    const sx = W / 2 + Math.tan(rel) * proj.focal;
    const sy = proj.horizon - H * 0.2 - s.plane.pitch * H * 0.2; // above the ridge line
    const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, H * 0.55);
    glow.addColorStop(0, 'rgba(255,236,180,0.95)');
    glow.addColorStop(0.12, 'rgba(255,196,110,0.55)');
    glow.addColorStop(0.45, 'rgba(255,150,90,0.18)');
    glow.addColorStop(1, 'rgba(255,140,80,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sx - H * 0.55, sy - H * 0.55, H * 1.1, H * 1.1);
    ctx.beginPath(); ctx.arc(sx, sy, H * 0.045, 0, TAU);
    ctx.fillStyle = '#fff3cf'; ctx.fill();
    ctx.beginPath(); ctx.arc(sx, sy, H * 0.058, 0, TAU);
    ctx.strokeStyle = 'rgba(255,220,160,0.65)'; ctx.lineWidth = 3; ctx.stroke();
  }

  // A few early stars up high, away from the sun.
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  for (let i = 0; i < 70; i++) {
    const az = hash2(i, 99, s.seed) * TAU;
    const relAz = angDiff(az, s.plane.heading);
    if (Math.abs(relAz) > 1.1) continue;
    const el = 0.34 + hash2(i, 98, s.seed) * 0.5;
    const x = W / 2 + Math.tan(relAz) * proj.focal;
    const y = proj.horizon - el * H - s.plane.pitch * H * 0.4;
    const tw = 0.35 + 0.65 * Math.abs(Math.sin(t * 1.7 + i * 2.3));
    ctx.globalAlpha = tw * clamp((el - 0.3) * 2.4, 0, 0.9);
    ctx.fillRect(x, y, 2, 2);
  }
  ctx.globalAlpha = 1;
}

function drawClouds(ctx, W, H, s, proj, world, t) {
  for (const c of world.clouds) {
    const rel = angDiff(c.az + t * 0.0016, s.plane.heading);
    if (Math.abs(rel) > 1.25) continue;
    const x = W / 2 + Math.tan(rel) * proj.focal;
    const y = proj.horizon - c.el * H * 0.82 - s.plane.pitch * H * 0.35;
    const w = 105 * c.scale, h = 34 * c.scale; // puff cluster footprint
    const warm = c.warm;
    // Warm-lit tops over violet shade: sunset clouds, not grey plates.
    const base = `rgba(${Math.round(lerp(148, 255, warm))},${Math.round(lerp(138, 186, warm))},${Math.round(lerp(198, 168, warm))},0.52)`;
    const shade = 'rgba(88,78,148,0.34)';
    for (let i = 0; i < c.puffs; i++) {
      const px = x + (hash2(c.seed, i, 1) - 0.5) * w * 1.5;
      const py = y + (hash2(c.seed, i, 2) - 0.5) * h * 1.15; // puffs stack vertically
      const pr = (0.3 + hash2(c.seed, i, 3) * 0.38) * w * 0.4;
      ctx.beginPath();
      ctx.ellipse(px, py + pr * 0.2, pr, pr * 0.52, 0, 0, TAU); // shaded underside
      ctx.fillStyle = shade; ctx.fill();
      ctx.beginPath();
      ctx.ellipse(px, py, pr, pr * 0.56, 0, 0, TAU); // round puff body
      ctx.fillStyle = base; ctx.fill();
      ctx.beginPath();
      ctx.ellipse(px - pr * 0.25, py - pr * 0.22, pr * 0.52, pr * 0.3, 0, 0, TAU);
      ctx.fillStyle = 'rgba(255,230,198,0.5)'; ctx.fill(); // sunlit crown
    }
  }
}

function drawRidges(ctx, W, H, s, proj, world) {
  const palette = [
    ['#5a5aa8', 'rgba(240,238,255,0.95)'],
    ['#46467f', 'rgba(225,224,250,0.9)'],
    ['#33335f', 'rgba(205,205,240,0.85)'],
  ];
  world.ridges.forEach((ridge, layer) => {
    const [fill, snow] = palette[layer];
    const pts = [];
    const steps = 130;
    for (let i = 0; i <= steps; i++) {
      const rel = -1.25 + (i / steps) * 2.5;
      const az = s.plane.heading + rel;
      const wrapped = ((az % TAU) + TAU) % TAU;
      const idx = (wrapped / TAU) * ridge.peaks;
      const i0 = Math.floor(idx) % ridge.peaks;
      const i1 = (i0 + 1) % ridge.peaks;
      const frac = idx - Math.floor(idx);
      const hgt = lerp(ridge.heights[i0], ridge.heights[i1], frac);
      const x = W / 2 + Math.tan(rel) * proj.focal;
      const y = proj.horizon + H * 0.012 - (ridge.base + hgt * ridge.amp) * H - s.plane.pitch * H * 0.1;
      pts.push({ x, y, hgt });
    }
    ctx.beginPath();
    ctx.moveTo(-W * 0.3, proj.horizon + H * 0.05);
    for (const pt of pts) ctx.lineTo(pt.x, pt.y);
    ctx.lineTo(W * 1.3, proj.horizon + H * 0.05);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.globalAlpha = 0.88;
    ctx.fill();
    ctx.globalAlpha = 1;
    // Snow caps on the taller peaks.
    ctx.fillStyle = snow;
    for (let i = 1; i < pts.length - 1; i++) {
      const pt = pts[i];
      if (pt.hgt < ridge.snow || pt.y > pts[i - 1].y || pt.y > pts[i + 1].y) continue;
      const capW = 16 + pt.hgt * 22;
      const capH = 9 + pt.hgt * 13;
      ctx.beginPath();
      ctx.moveTo(pt.x - capW, pt.y + capH);
      ctx.lineTo(pt.x - capW * 0.35, pt.y + capH * 0.55);
      ctx.lineTo(pt.x, pt.y);
      ctx.lineTo(pt.x + capW * 0.4, pt.y + capH * 0.6);
      ctx.lineTo(pt.x + capW, pt.y + capH);
      ctx.lineTo(pt.x + capW * 0.45, pt.y + capH * 0.8);
      ctx.lineTo(pt.x, pt.y + capH * 1.05);
      ctx.lineTo(pt.x - capW * 0.5, pt.y + capH * 0.82);
      ctx.closePath();
      ctx.fill();
    }
    // Warm haze between layers.
    const hz = ctx.createLinearGradient(0, proj.horizon - H * 0.16, 0, proj.horizon + H * 0.04);
    hz.addColorStop(0, 'rgba(255,170,110,0)');
    hz.addColorStop(1, 'rgba(255,170,110,0.20)');
    ctx.fillStyle = hz;
    ctx.fillRect(-W * 0.3, proj.horizon - H * 0.16, W * 1.6, H * 0.2);
  });
}

function drawGround(ctx, W, H, s, proj) {
  const p = s.plane;
  // Valley floor base (covers any gaps at the screen edges).
  const g = ctx.createLinearGradient(0, proj.horizon, 0, H * 1.25);
  g.addColorStop(0, '#8a9a58');
  g.addColorStop(0.25, '#5d8a42');
  g.addColorStop(1, '#33512a');
  ctx.fillStyle = g;
  ctx.fillRect(-W * 0.4, proj.horizon - 2, W * 1.8, H * 1.3);

  // Patchwork fields: 200 m cells projected in world space.
  const cell = 200;
  const cx0 = Math.floor((p.x - 2100) / cell), cx1 = Math.floor((p.x + 2100) / cell);
  const cz0 = Math.floor((p.z - 500) / cell), cz1 = Math.floor((p.z + 3400) / cell);
  const cells = [];
  for (let cx = cx0; cx <= cx1; cx++) {
    for (let cz = cz0; cz <= cz1; cz++) {
      const corners = [
        proj.project(cx * cell, cz * cell, 0),
        proj.project((cx + 1) * cell, cz * cell, 0),
        proj.project((cx + 1) * cell, (cz + 1) * cell, 0),
        proj.project(cx * cell, (cz + 1) * cell, 0),
      ];
      if (corners.some((c) => !c || c.forward < 45)) continue;
      if (corners.every((c) => c.x < -80 || c.x > W + 80 || c.y < proj.horizon - 4 || c.y > H + 120)) continue;
      const dist = Math.min(...corners.map((c) => c.forward));
      cells.push({ corners, cx, cz, dist });
    }
  }
  cells.sort((a, b) => b.dist - a.dist);
  for (const { corners, cx, cz, dist } of cells) {
    poly(ctx, corners, fieldColor(cx, cz, s.seed));
    if ((cx + cz) % 2 === 0) poly(ctx, corners, 'rgba(255,240,200,0.06)');
    else poly(ctx, corners, 'rgba(10,30,10,0.07)');
    // Crop rows on nearer fields.
    if (dist < 1500) {
      ctx.strokeStyle = 'rgba(30,50,20,0.20)';
      ctx.lineWidth = 1;
      const rows = 5;
      for (let r = 1; r < rows; r++) {
        const f = r / rows;
        const a = { x: lerp(corners[0].x, corners[3].x, f), y: lerp(corners[0].y, corners[3].y, f) };
        const b = { x: lerp(corners[1].x, corners[2].x, f), y: lerp(corners[1].y, corners[2].y, f) };
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
    }
    ctx.beginPath();
    ctx.moveTo(corners[0].x, corners[0].y);
    for (let i = 1; i < 4; i++) ctx.lineTo(corners[i].x, corners[i].y);
    ctx.closePath();
    ctx.strokeStyle = 'rgba(38,62,28,0.55)';
    ctx.lineWidth = clamp(900 / dist, 0.6, 3);
    ctx.stroke();
  }

  // The river, catching the sky.
  const zStart = Math.floor((p.z - 400) / 150) * 150;
  for (let z = zStart; z < p.z + 3300; z += 150) {
    const z2 = z + 150;
    const quad = [
      proj.project(riverX(z) - 34, z, 0.5),
      proj.project(riverX(z) + 34, z, 0.5),
      proj.project(riverX(z2) + 34, z2, 0.5),
      proj.project(riverX(z2) - 34, z2, 0.5),
    ];
    if (quad.some((c) => !c || c.forward < 40)) continue;
    poly(ctx, quad, '#6fa8c8');
    const glint = [
      proj.project(riverX(z) - 14, z, 0.8),
      proj.project(riverX(z) + 4, z, 0.8),
      proj.project(riverX(z2) + 4, z2, 0.8),
      proj.project(riverX(z2) - 14, z2, 0.8),
    ];
    if (glint.every(Boolean)) poly(ctx, glint, 'rgba(255,205,140,0.55)');
  }
}

function drawRunway(ctx, W, H, s, proj, t) {
  const R = RUNWAY, hw = R.width / 2;
  const corners = [
    proj.project(R.x - hw, R.zNear, 0), proj.project(R.x + hw, R.zNear, 0),
    proj.project(R.x + hw, R.zFar, 0), proj.project(R.x - hw, R.zFar, 0),
  ];
  if (corners.some((c) => !c)) return;
  // Grass shoulder then asphalt.
  const shoulder = [
    proj.project(R.x - hw - 26, R.zNear - 30, 0), proj.project(R.x + hw + 26, R.zNear - 30, 0),
    proj.project(R.x + hw + 26, R.zFar + 30, 0), proj.project(R.x - hw - 26, R.zFar + 30, 0),
  ];
  if (shoulder.every(Boolean)) poly(ctx, shoulder, '#4c7038');
  poly(ctx, corners, '#3c414d');
  poly(ctx, corners, 'rgba(255,190,130,0.08)');

  const strip = (x0, z0, x1, z1, fill) => {
    const q = [proj.project(x0, z0, 0.4), proj.project(x1, z0, 0.4),
               proj.project(x1, z1, 0.4), proj.project(x0, z1, 0.4)];
    if (q.every(Boolean)) poly(ctx, q, fill);
  };
  // Edge lines, threshold piano keys, centreline dashes, touchdown marks.
  strip(R.x - hw + 2, R.zNear, R.x - hw + 4.5, R.zFar, 'rgba(240,244,255,0.9)');
  strip(R.x + hw - 4.5, R.zNear, R.x + hw - 2, R.zFar, 'rgba(240,244,255,0.9)');
  for (let i = 0; i < 8; i++) {
    const x = R.x - hw + 6 + i * ((R.width - 12) / 8);
    strip(x, R.zNear + 8, x + 3.6, R.zNear + 52, 'rgba(245,248,255,0.95)');
  }
  for (let z = R.zNear + 90; z < R.zFar - 60; z += 90) {
    strip(R.x - 1.4, z, R.x + 1.4, z + 42, 'rgba(245,248,255,0.85)');
  }
  for (const dz of [170, 230]) {
    strip(R.x - 14, R.zNear + dz, R.x - 9, R.zNear + dz + 34, 'rgba(245,248,255,0.8)');
    strip(R.x + 9, R.zNear + dz, R.x + 14, R.zNear + dz + 34, 'rgba(245,248,255,0.8)');
  }
  // Edge lights and sequenced approach flashers.
  const light = (x, z, y, color, r) => {
    const pt = proj.project(x, z, y);
    if (!pt || pt.forward > 4200 || pt.forward < 75) return; // skip lights under the nose
    const rad = clamp(r * pt.scale, 1.2, 7);
    const glow = ctx.createRadialGradient(pt.x, pt.y, 0, pt.x, pt.y, rad * 4);
    glow.addColorStop(0, color); glow.addColorStop(1, 'rgba(255,200,120,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(pt.x, pt.y, rad * 4, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(pt.x, pt.y, rad, 0, TAU);
    ctx.fillStyle = '#fff6dd'; ctx.fill();
  };
  for (let z = R.zNear; z <= R.zFar; z += 95) {
    light(R.x - hw - 7, z, 1.5, 'rgba(255,210,130,0.85)', 1.1);
    light(R.x + hw + 7, z, 1.5, 'rgba(255,210,130,0.85)', 1.1);
  }
  for (let i = 0; i < 9; i++) {
    const z = R.zNear - 60 - i * 62;
    const seq = (Math.floor(t * 2.2) % 9) === i;
    light(R.x, z, 2, seq ? 'rgba(255,255,255,1)' : 'rgba(190,220,255,0.75)', seq ? 1.7 : 1.1);
    if (i % 2 === 0) { light(R.x - 16, z, 2, 'rgba(190,220,255,0.7)', 0.9); light(R.x + 16, z, 2, 'rgba(190,220,255,0.7)', 0.9); }
  }
  // PAPI: two red, two white beside the threshold.
  for (let i = 0; i < 4; i++) {
    light(R.x - hw - 26 - i * 9, R.zNear + 190, 2, i < 2 ? 'rgba(255,70,60,0.95)' : 'rgba(255,255,255,0.95)', 1.2);
  }
  // Hangar and control tower east of the strip.
  drawBuilding(ctx, proj, R.x + 210, R.zNear + 330, 120, 70, 42, '#7a8296', '#4a5064', t);
  drawBuilding(ctx, proj, R.x + 300, R.zNear + 520, 46, 46, 120, '#c8ccd8', '#3e6a8a', t, true);
  // Windsock west of the threshold.
  const sockBase = proj.project(R.x - hw - 60, R.zNear + 90, 0);
  const sockTop = proj.project(R.x - hw - 60, R.zNear + 90, 26);
  if (sockBase && sockTop) {
    ctx.strokeStyle = '#d8dce8'; ctx.lineWidth = clamp(2.2 * sockBase.scale, 1, 4);
    ctx.beginPath(); ctx.moveTo(sockBase.x, sockBase.y); ctx.lineTo(sockTop.x, sockTop.y); ctx.stroke();
    const flut = Math.sin(t * 6) * 0.12;
    const len = 34 * sockTop.scale;
    ctx.beginPath();
    ctx.moveTo(sockTop.x, sockTop.y);
    ctx.lineTo(sockTop.x + len, sockTop.y + len * (0.18 + flut));
    ctx.lineTo(sockTop.x + len * 0.96, sockTop.y + len * (0.34 + flut));
    ctx.lineTo(sockTop.x, sockTop.y + 7 * sockTop.scale);
    ctx.closePath();
    ctx.fillStyle = '#ff7a3c'; ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(sockTop.x + len * 0.42, sockTop.y + len * (0.1 + flut * 0.6), len * 0.2, 6 * sockTop.scale);
  }
}

function drawBuilding(ctx, proj, x, z, w, d, h, wall, roof, t, tower = false) {
  const base = proj.project(x, z, 0);
  if (!base || base.forward > 4200) return;
  const sc = base.scale;
  const bw = w * sc, bh = h * sc, dx = d * 0.42 * sc, dy = -d * 0.16 * sc;
  const x0 = base.x - bw / 2, y0 = base.y;
  // Side face, front face, roof.
  poly(ctx, [
    { x: x0 + bw, y: y0 }, { x: x0 + bw + dx, y: y0 + dy },
    { x: x0 + bw + dx, y: y0 + dy - bh }, { x: x0 + bw, y: y0 - bh },
  ], shade(wall, -38));
  poly(ctx, [
    { x: x0, y: y0 }, { x: x0 + bw, y: y0 },
    { x: x0 + bw, y: y0 - bh }, { x: x0, y: y0 - bh },
  ], wall);
  poly(ctx, [
    { x: x0 - bw * 0.04, y: y0 - bh }, { x: x0 + bw * 1.04, y: y0 - bh },
    { x: x0 + bw + dx, y: y0 + dy - bh }, { x: x0 + dx, y: y0 + dy - bh },
  ], roof);
  // Lit windows.
  const cols = Math.max(2, Math.floor(w / 16)), rows = Math.max(1, Math.floor(h / 22));
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      if (hash2(Math.floor(x) + i * 7, Math.floor(z) + j * 13, 5) < 0.35) continue;
      const wx = x0 + bw * (0.12 + 0.76 * (cols === 1 ? 0.5 : i / (cols - 1)));
      const wy = y0 - bh * (0.18 + 0.64 * (rows === 1 ? 0.5 : j / (rows - 1)));
      ctx.fillStyle = 'rgba(255,205,120,0.95)';
      ctx.fillRect(wx - 2.4 * sc, wy - 3.2 * sc, 4.8 * sc, 6.4 * sc);
    }
  }
  if (tower) {
    // Glass cab and rotating beacon.
    ctx.fillStyle = 'rgba(140,220,255,0.9)';
    ctx.fillRect(x0 - bw * 0.14, y0 - bh - 20 * sc, bw * 1.28, 20 * sc);
    ctx.fillStyle = '#2c3448';
    ctx.fillRect(x0 - bw * 0.2, y0 - bh - 27 * sc, bw * 1.4, 7 * sc);
    if (Math.sin(t * 2.6) > 0.55) {
      const bx = x0 + bw / 2, by = y0 - bh - 34 * sc;
      const glow = ctx.createRadialGradient(bx, by, 0, bx, by, 26 * sc + 6);
      glow.addColorStop(0, 'rgba(120,255,170,0.95)'); glow.addColorStop(1, 'rgba(120,255,170,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(bx, by, 26 * sc + 6, 0, TAU); ctx.fill();
    }
  }
}

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp((n >> 16) + amt, 0, 255), g = clamp(((n >> 8) & 255) + amt, 0, 255), b = clamp((n & 255) + amt, 0, 255);
  return `rgb(${r},${g},${b})`;
}

function drawVillage(ctx, s, proj, world) {
  const items = [];
  for (const house of world.houses) {
    const pt = proj.project(house.x, house.z, 0);
    if (pt && pt.forward < 3400) items.push({ house, pt });
  }
  items.sort((a, b) => b.pt.forward - a.pt.forward);
  const roofColors = ['#a34a3a', '#7a4a52', '#54627e', '#3e6a8a'];
  for (const { house, pt } of items) {
    const sc = pt.scale;
    const bw = house.w * sc, bh = house.h * sc;
    if (bw < 1.5) continue;
    const dx = house.d * 0.4 * sc, dy = -house.d * 0.15 * sc;
    const x0 = pt.x - bw / 2, y0 = pt.y;
    poly(ctx, [
      { x: x0 + bw, y: y0 }, { x: x0 + bw + dx, y: y0 + dy },
      { x: x0 + bw + dx, y: y0 + dy - bh }, { x: x0 + bw, y: y0 - bh },
    ], '#8a7460');
    poly(ctx, [
      { x: x0, y: y0 }, { x: x0 + bw, y: y0 },
      { x: x0 + bw, y: y0 - bh }, { x: x0, y: y0 - bh },
    ], '#e3d3b8');
    // Pitched roof.
    poly(ctx, [
      { x: x0 - bw * 0.08, y: y0 - bh }, { x: x0 + bw / 2, y: y0 - bh - bw * 0.34 },
      { x: x0 + bw / 2 + dx, y: y0 - bh - bw * 0.34 + dy }, { x: x0 - bw * 0.08 + dx, y: y0 - bh + dy },
    ], shade(roofColors[house.roof], 18));
    poly(ctx, [
      { x: x0 + bw / 2, y: y0 - bh - bw * 0.34 }, { x: x0 + bw * 1.08, y: y0 - bh },
      { x: x0 + bw * 1.08 + dx, y: y0 - bh + dy }, { x: x0 + bw / 2 + dx, y: y0 - bh - bw * 0.34 + dy },
    ], roofColors[house.roof]);
    // Warm windows.
    const cols = Math.max(1, Math.floor(house.w / 15));
    const rows = Math.max(1, Math.floor(house.h / 18));
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        if (hash2(house.seed + i * 31, j * 17, 3) > house.lit) continue;
        const wx = x0 + bw * (0.18 + 0.64 * (cols === 1 ? 0.5 : i / (cols - 1)));
        const wy = y0 - bh * (0.22 + 0.56 * (rows === 1 ? 0.5 : j / (rows - 1)));
        ctx.fillStyle = 'rgba(255,208,125,0.96)';
        ctx.fillRect(wx - 2 * sc, wy - 2.8 * sc, 4 * sc, 5.6 * sc);
      }
    }
  }
}

function drawTrees(ctx, W, H, s, proj) {
  const trees = treesNear(s.plane.x, s.plane.z, s.seed);
  const items = [];
  for (const tree of trees) {
    const pt = proj.project(tree.x, tree.z, 0);
    if (pt && pt.forward > 26 && pt.forward < 3000 && pt.x > -60 && pt.x < W + 60) {
      items.push({ tree, pt });
    }
  }
  items.sort((a, b) => b.pt.forward - a.pt.forward);
  for (const { tree, pt } of items) {
    const hgt = 30 * tree.s * pt.scale;
    if (hgt < 3) continue;
    const wdt = hgt * 0.42;
    // Ground shadow stretching away from the low sun.
    ctx.beginPath();
    ctx.ellipse(pt.x + wdt * 0.9, pt.y + 1, wdt * 1.15, Math.max(1.2, hgt * 0.05), 0, 0, TAU);
    ctx.fillStyle = 'rgba(20,40,18,0.35)';
    ctx.fill();
    ctx.fillStyle = '#4a3524';
    ctx.fillRect(pt.x - Math.max(0.7, wdt * 0.05), pt.y - hgt * 0.16, Math.max(1.4, wdt * 0.1), hgt * 0.16);
    const greens = ['#1f4a2c', '#265732', '#2e663a'];
    for (let layer = 0; layer < 3; layer++) {
      const ly = pt.y - hgt * (0.12 + layer * 0.27);
      const lw = wdt * (1 - layer * 0.26);
      const tip = pt.y - hgt * (0.48 + layer * 0.27);
      ctx.beginPath();
      ctx.moveTo(pt.x - lw / 2, ly);
      ctx.lineTo(pt.x, tip);
      ctx.lineTo(pt.x + lw / 2, ly);
      ctx.closePath();
      ctx.fillStyle = greens[(layer + Math.floor(tree.tone * 3)) % 3];
      ctx.fill();
      // Sunlit edge.
      ctx.beginPath();
      ctx.moveTo(pt.x, tip);
      ctx.lineTo(pt.x + lw / 2, ly);
      ctx.lineTo(pt.x + lw * 0.18, ly);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,190,110,0.20)';
      ctx.fill();
    }
  }
}

function drawBalloons(ctx, s, proj, world, t) {
  for (const b of world.balloons) {
    const bx = b.x + Math.sin(t * 0.05 + b.phase) * 30;
    const balt = b.alt + Math.sin(t * 0.24 + b.phase) * 9;
    const pt = proj.project(bx, b.z, balt);
    if (!pt || pt.forward > 4200) continue;
    const r = 27 * pt.scale;
    if (r < 2.5) continue;
    // Envelope with vertical stripes.
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(pt.x, pt.y, r * 0.86, r, 0, 0, TAU);
    ctx.clip();
    for (let i = -3; i <= 3; i++) {
      ctx.fillStyle = i % 2 === 0 ? `hsl(${b.hue} 78% 56%)` : 'rgba(255,244,224,0.96)';
      ctx.fillRect(pt.x + i * r * 0.27 - r * 0.14, pt.y - r, r * 0.28, r * 2);
    }
    const sheen = ctx.createRadialGradient(pt.x - r * 0.35, pt.y - r * 0.4, r * 0.1, pt.x, pt.y, r * 1.25);
    sheen.addColorStop(0, 'rgba(255,255,255,0.5)');
    sheen.addColorStop(0.55, 'rgba(255,255,255,0)');
    sheen.addColorStop(1, 'rgba(30,20,60,0.35)');
    ctx.fillStyle = sheen;
    ctx.fillRect(pt.x - r, pt.y - r, r * 2, r * 2);
    ctx.restore();
    ctx.beginPath();
    ctx.ellipse(pt.x, pt.y, r * 0.86, r, 0, 0, TAU);
    ctx.strokeStyle = 'rgba(40,26,50,0.4)'; ctx.lineWidth = Math.max(1, r * 0.03); ctx.stroke();
    // Ropes and basket.
    const basketY = pt.y + r * 1.42;
    ctx.strokeStyle = 'rgba(50,38,30,0.8)';
    ctx.lineWidth = Math.max(0.8, r * 0.025);
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(pt.x + side * r * 0.42, pt.y + r * 0.82);
      ctx.lineTo(pt.x + side * r * 0.2, basketY);
      ctx.stroke();
    }
    ctx.fillStyle = '#7a5230';
    ctx.fillRect(pt.x - r * 0.24, basketY, r * 0.48, r * 0.34);
    ctx.fillStyle = 'rgba(255,190,110,0.5)';
    ctx.fillRect(pt.x - r * 0.24, basketY, r * 0.48, r * 0.09);
  }
}

function drawRings(ctx, W, H, s, proj, t) {
  // Far rings first so the next ring glows on top.
  const order = RINGS.map((ring, i) => ({ ring, i })).reverse();
  for (const { ring, i } of order) {
    const pt = proj.project(ring.x, ring.z, ring.alt);
    if (!pt || pt.forward > 5200) continue;
    const isNext = i === s.nextRing;
    const passed = i < s.nextRing;
    const missed = s.missedRings && s.missedRings.has(i);
    const rxFull = ring.r * pt.scale;
    const facing = clamp(Math.abs(Math.cos(angDiff(s.plane.heading, 0))), 0.16, 1);
    const rx = Math.max(2, rxFull * facing);
    const ry = Math.max(2, rxFull);
    const pulse = isNext ? 1 + Math.sin(t * 4.2) * 0.045 : 1;
    const color = passed ? '90,255,170' : missed ? '255,90,80' : isNext ? '255,196,64' : '96,220,255';
    const alpha = passed || missed ? 0.34 : isNext ? 1 : 0.78;
    ctx.save();
    ctx.globalAlpha = alpha;
    for (const [widthFrac, a] of [[0.34, 0.16], [0.2, 0.3], [0.11, 0.95]]) {
      ctx.beginPath();
      ctx.ellipse(pt.x, pt.y, rx * pulse, ry * pulse, 0, 0, TAU);
      ctx.strokeStyle = `rgba(${color},${a})`;
      ctx.lineWidth = Math.max(1.4, rxFull * widthFrac);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.ellipse(pt.x, pt.y, rx * pulse, ry * pulse, 0, 0, TAU);
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = Math.max(1, rxFull * 0.035);
    ctx.stroke();
    // Orbiting sparkles on the next ring.
    if (isNext) {
      for (let k = 0; k < 10; k++) {
        const ang = t * 1.9 + (k / 10) * TAU;
        const sx = pt.x + Math.cos(ang) * rx * pulse;
        const sy = pt.y + Math.sin(ang) * ry * pulse;
        ctx.beginPath(); ctx.arc(sx, sy, Math.max(1.6, rxFull * 0.045), 0, TAU);
        ctx.fillStyle = 'rgba(255,240,200,0.95)'; ctx.fill();
      }
      // Chevron + distance tag above the ring (only when it is on screen).
      if (s.mode !== 'flying' || pt.x < 100 || pt.x > W - 100 || pt.y < 110 || pt.y > H - 70) { ctx.restore(); continue; }
      const cy = pt.y - ry * pulse - 26 - Math.sin(t * 4.2) * 5;
      ctx.beginPath();
      ctx.moveTo(pt.x - 17, cy - 12); ctx.lineTo(pt.x, cy + 4); ctx.lineTo(pt.x + 17, cy - 12);
      ctx.strokeStyle = AMBER; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.stroke();
      ctx.font = '700 17px system-ui, sans-serif';
      ctx.textAlign = 'center';
      const dist = Math.round(Math.hypot(ring.x - s.plane.x, ring.z - s.plane.z));
      const label = `RING ${i + 1} · ${dist.toLocaleString('en-US')} m`;
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = 'rgba(10,16,34,0.72)';
      roundRect(ctx, pt.x - tw / 2 - 10, cy - 44, tw + 20, 26, 8); ctx.fill();
      ctx.strokeStyle = 'rgba(255,196,107,0.75)'; ctx.lineWidth = 1.4; ctx.stroke();
      ctx.fillStyle = '#ffe2ae';
      ctx.fillText(label, pt.x, cy - 26);
    }
    ctx.restore();
  }
}

export function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawPlaneShadow(ctx, s, proj) {
  const pt = proj.project(s.plane.x, s.plane.z, 0);
  if (!pt) return;
  const fade = clamp(1 - s.plane.alt / 700, 0.08, 0.5);
  ctx.save();
  ctx.translate(pt.x, pt.y);
  ctx.rotate(-s.plane.roll * 0.4);
  ctx.beginPath();
  ctx.ellipse(0, 0, clamp(15 * pt.scale, 4, 90), clamp(4.5 * pt.scale, 1.5, 26), 0, 0, TAU);
  ctx.fillStyle = `rgba(18,34,16,${fade})`;
  ctx.fill();
  ctx.restore();
}

function drawAircraft(ctx, W, H, s, t) {
  const p = s.plane;
  const cx = W / 2 + Math.sin(p.roll) * 26;
  const cy = H * 0.66 - p.pitch * H * 0.16 + Math.sin(t * 2.1) * 2.2; // gentle bob
  const span = W * 0.248; // wingspan in px: large in frame, ring still visible above
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(p.roll * 0.62);
  const u = span / 2; // half-span unit

  // Wingtip contrails are particles (main.js); here: the airframe itself.
  // Main wing: swept, tapered, red over cream with aileron lines.
  for (const side of [-1, 1]) {
    const wingGrad = ctx.createLinearGradient(0, -u * 0.16, 0, u * 0.3);
    wingGrad.addColorStop(0, '#d8433a');
    wingGrad.addColorStop(0.55, '#c0332c');
    wingGrad.addColorStop(1, '#8e231f');
    ctx.beginPath();
    ctx.moveTo(side * u * 0.1, -u * 0.2);
    ctx.lineTo(side * u * 0.99, u * 0.1);
    ctx.quadraticCurveTo(side * u * 1.03, u * 0.17, side * u * 0.97, u * 0.24);
    ctx.lineTo(side * u * 0.12, u * 0.3);
    ctx.closePath();
    ctx.fillStyle = wingGrad; ctx.fill();
    ctx.strokeStyle = 'rgba(60,10,10,0.45)'; ctx.lineWidth = 1.6; ctx.stroke();
    // Cream tip band + aileron split.
    ctx.beginPath();
    ctx.moveTo(side * u * 0.8, u * 0.045);
    ctx.lineTo(side * u * 0.99, u * 0.1);
    ctx.lineTo(side * u * 0.97, u * 0.24);
    ctx.lineTo(side * u * 0.8, u * 0.255);
    ctx.closePath();
    ctx.fillStyle = '#f6ead2'; ctx.fill();
    ctx.beginPath();
    ctx.moveTo(side * u * 0.34, u * 0.235);
    ctx.lineTo(side * u * 0.8, u * 0.13);
    ctx.strokeStyle = 'rgba(70,16,14,0.5)'; ctx.lineWidth = 1.4; ctx.stroke();
    // Sunlit leading edge.
    ctx.beginPath();
    ctx.moveTo(side * u * 0.1, -u * 0.2);
    ctx.lineTo(side * u * 0.99, u * 0.1);
    ctx.strokeStyle = 'rgba(255,205,150,0.75)'; ctx.lineWidth = 2.6; ctx.stroke();
    // Navigation light: red port, green starboard; white strobe flashes.
    const blink = Math.sin(t * 5.2) > 0.25;
    const lx = side * u * 0.99, ly = u * 0.17;
    const navColor = side < 0 ? '255,60,50' : '60,255,140';
    const glow = ctx.createRadialGradient(lx, ly, 0, lx, ly, u * 0.13);
    glow.addColorStop(0, `rgba(${navColor},${blink ? 0.95 : 0.45})`);
    glow.addColorStop(1, `rgba(${navColor},0)`);
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(lx, ly, u * 0.13, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(lx, ly, 3.4, 0, TAU);
    ctx.fillStyle = '#fff'; ctx.fill();
  }

  // Tailplane.
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * u * 0.05, u * 0.62);
    ctx.lineTo(side * u * 0.42, u * 0.76);
    ctx.lineTo(side * u * 0.42, u * 0.86);
    ctx.lineTo(side * u * 0.05, u * 0.8);
    ctx.closePath();
    ctx.fillStyle = '#b02e28'; ctx.fill();
    ctx.strokeStyle = 'rgba(60,10,10,0.45)'; ctx.lineWidth = 1.4; ctx.stroke();
  }

  // Fuselage: teardrop from spinner (far, up-screen) to tail (near, down-screen).
  const bodyGrad = ctx.createLinearGradient(-u * 0.17, 0, u * 0.17, 0);
  bodyGrad.addColorStop(0, '#b9a888');
  bodyGrad.addColorStop(0.3, '#f6ead2');
  bodyGrad.addColorStop(0.55, '#fffaf0');
  bodyGrad.addColorStop(1, '#a08a68');
  ctx.beginPath();
  ctx.moveTo(0, -u * 0.72);
  ctx.bezierCurveTo(u * 0.15, -u * 0.6, u * 0.19, -u * 0.24, u * 0.17, u * 0.06);
  ctx.bezierCurveTo(u * 0.15, u * 0.42, u * 0.09, u * 0.68, u * 0.045, u * 0.86);
  ctx.lineTo(-u * 0.045, u * 0.86);
  ctx.bezierCurveTo(-u * 0.09, u * 0.68, -u * 0.15, u * 0.42, -u * 0.17, u * 0.06);
  ctx.bezierCurveTo(-u * 0.19, -u * 0.24, -u * 0.15, -u * 0.6, 0, -u * 0.72);
  ctx.closePath();
  ctx.fillStyle = bodyGrad; ctx.fill();
  ctx.strokeStyle = 'rgba(70,52,34,0.5)'; ctx.lineWidth = 1.6; ctx.stroke();
  // Red cheatline along the spine.
  ctx.beginPath();
  ctx.moveTo(0, -u * 0.7);
  ctx.bezierCurveTo(u * 0.05, -u * 0.3, u * 0.055, u * 0.3, u * 0.03, u * 0.85);
  ctx.lineTo(-u * 0.03, u * 0.85);
  ctx.bezierCurveTo(-u * 0.055, u * 0.3, -u * 0.05, -u * 0.3, 0, -u * 0.7);
  ctx.closePath();
  ctx.fillStyle = 'rgba(200,52,44,0.9)'; ctx.fill();

  // Canopy glass with sky reflection and pilot.
  const canopyGrad = ctx.createLinearGradient(-u * 0.1, -u * 0.42, u * 0.1, u * 0.05);
  canopyGrad.addColorStop(0, '#bfe6ff');
  canopyGrad.addColorStop(0.45, '#4a7fb8');
  canopyGrad.addColorStop(1, '#1d3350');
  ctx.beginPath();
  ctx.ellipse(0, -u * 0.16, u * 0.105, u * 0.27, 0, 0, TAU);
  ctx.fillStyle = canopyGrad; ctx.fill();
  ctx.strokeStyle = 'rgba(20,30,50,0.65)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(-u * 0.035, -u * 0.28, u * 0.04, u * 0.13, -0.25, 0, TAU);
  ctx.fillStyle = 'rgba(255,255,255,0.65)'; ctx.fill();
  ctx.beginPath(); ctx.arc(0, -u * 0.1, u * 0.045, 0, TAU);
  ctx.fillStyle = 'rgba(24,20,28,0.85)'; ctx.fill(); // pilot helmet
  ctx.beginPath();
  ctx.ellipse(0, u * 0.005, u * 0.07, u * 0.05, 0, 0, TAU);
  ctx.fillStyle = 'rgba(24,20,28,0.7)'; ctx.fill(); // shoulders

  // Vertical fin with sunburst stripe.
  ctx.beginPath();
  ctx.moveTo(0, u * 0.5);
  ctx.quadraticCurveTo(u * 0.02, u * 0.78, u * 0.05, u * 0.92);
  ctx.lineTo(-u * 0.1, u * 0.95);
  ctx.quadraticCurveTo(-u * 0.06, u * 0.66, 0, u * 0.5);
  ctx.closePath();
  ctx.fillStyle = '#c0332c'; ctx.fill();
  ctx.strokeStyle = 'rgba(60,10,10,0.5)'; ctx.lineWidth = 1.4; ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-u * 0.045, u * 0.68);
  ctx.lineTo(u * 0.005, u * 0.9);
  ctx.lineTo(-u * 0.07, u * 0.93);
  ctx.closePath();
  ctx.fillStyle = '#ffc46b'; ctx.fill();

  // Propeller blur disc + spinner at the nose.
  const propY = -u * 0.74;
  ctx.beginPath();
  ctx.ellipse(0, propY, u * 0.52, u * 0.085, 0, 0, TAU);
  ctx.fillStyle = `rgba(230,238,255,${0.1 + s.plane.throttle * 0.13})`;
  ctx.fill();
  ctx.strokeStyle = 'rgba(240,246,255,0.4)'; ctx.lineWidth = 2; ctx.stroke();
  const bladeAng = t * (14 + s.plane.throttle * 30);
  ctx.strokeStyle = 'rgba(40,36,44,0.55)'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  for (const off of [0, Math.PI]) {
    ctx.beginPath();
    ctx.moveTo(Math.cos(bladeAng + off) * u * 0.5, propY + Math.sin(bladeAng + off) * u * 0.08);
    ctx.lineTo(-Math.cos(bladeAng + off) * u * 0.5, propY - Math.sin(bladeAng + off) * u * 0.08);
    ctx.stroke();
  }
  ctx.beginPath(); ctx.arc(0, propY, u * 0.05, 0, TAU);
  ctx.fillStyle = '#d8433a'; ctx.fill();
  ctx.beginPath(); ctx.arc(-u * 0.015, propY - u * 0.015, u * 0.018, 0, TAU);
  ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.fill();

  // Boost exhaust flame.
  if (s.boosting) {
    const flick = 0.8 + Math.sin(t * 47) * 0.25;
    const flame = ctx.createRadialGradient(0, u * 0.92, 2, 0, u * 0.92, u * 0.34 * flick);
    flame.addColorStop(0, 'rgba(255,246,200,0.95)');
    flame.addColorStop(0.35, 'rgba(255,160,60,0.8)');
    flame.addColorStop(1, 'rgba(255,90,40,0)');
    ctx.fillStyle = flame;
    ctx.beginPath();
    ctx.ellipse(0, u * (0.92 + 0.16 * flick), u * 0.09, u * 0.3 * flick, 0, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function drawCockpit(ctx, W, H, s, t) {
  const p = s.plane;
  // Windshield pillars.
  for (const side of [-1, 1]) {
    const grad = ctx.createLinearGradient(side < 0 ? 0 : W, 0, W / 2, 0);
    grad.addColorStop(0, '#141a2c');
    grad.addColorStop(1, 'rgba(20,26,44,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    if (side < 0) {
      ctx.moveTo(0, 0); ctx.lineTo(W * 0.13, 0); ctx.lineTo(W * 0.055, H); ctx.lineTo(0, H);
    } else {
      ctx.moveTo(W, 0); ctx.lineTo(W * 0.87, 0); ctx.lineTo(W * 0.945, H); ctx.lineTo(W, H);
    }
    ctx.closePath(); ctx.fill();
  }
  // Engine cowling nose.
  ctx.beginPath();
  ctx.moveTo(W * 0.4, H);
  ctx.quadraticCurveTo(W * 0.435, H * 0.76, W * 0.5, H * 0.745); // cowling crest
  ctx.quadraticCurveTo(W * 0.565, H * 0.76, W * 0.6, H);
  ctx.closePath();
  const cowl = ctx.createLinearGradient(W * 0.4, 0, W * 0.6, 0);
  cowl.addColorStop(0, '#8e231f'); cowl.addColorStop(0.5, '#d8433a'); cowl.addColorStop(1, '#7c1d19');
  ctx.fillStyle = cowl; ctx.fill();
  // Prop blur arc.
  ctx.beginPath();
  ctx.ellipse(W / 2, H * 0.745, W * 0.1, H * 0.02, 0, 0, TAU); // prop blur
  ctx.fillStyle = `rgba(235,242,255,${0.08 + p.throttle * 0.1})`;
  ctx.fill();
  ctx.strokeStyle = 'rgba(240,246,255,0.35)'; ctx.lineWidth = 2; ctx.stroke();

  // Glareshield + instrument panel.
  const panelY = H * 0.845;
  ctx.beginPath();
  ctx.moveTo(W * 0.06, H);
  ctx.lineTo(W * 0.1, panelY + 14);
  ctx.quadraticCurveTo(W * 0.5, panelY - 34, W * 0.9, panelY + 14);
  ctx.lineTo(W * 0.94, H);
  ctx.closePath();
  const panelGrad = ctx.createLinearGradient(0, panelY - 30, 0, H);
  panelGrad.addColorStop(0, '#232c44');
  panelGrad.addColorStop(0.25, '#161d30');
  panelGrad.addColorStop(1, '#0b0f1e');
  ctx.fillStyle = panelGrad; ctx.fill();
  ctx.strokeStyle = 'rgba(140,220,255,0.35)'; ctx.lineWidth = 1.6; ctx.stroke();

  const gauge = (cx, cy, r, label, frac, text, color = CYAN) => {
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU);
    ctx.fillStyle = '#0a1220'; ctx.fill();
    ctx.strokeStyle = 'rgba(160,225,255,0.55)'; ctx.lineWidth = 2; ctx.stroke();
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r * 0.8, cy + Math.sin(a) * r * 0.8);
      ctx.lineTo(cx + Math.cos(a) * r * 0.93, cy + Math.sin(a) * r * 0.93);
      ctx.strokeStyle = i > 8 ? '#ff7a6b' : 'rgba(200,235,255,0.8)';
      ctx.lineWidth = i % 5 === 0 ? 2.4 : 1.2; ctx.stroke();
    }
    const na = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
    ctx.beginPath();
    ctx.moveTo(cx - Math.cos(na) * r * 0.18, cy - Math.sin(na) * r * 0.18);
    ctx.lineTo(cx + Math.cos(na) * r * 0.82, cy + Math.sin(na) * r * 0.82);
    ctx.strokeStyle = AMBER; ctx.lineWidth = 3.4; ctx.lineCap = 'round'; ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, r * 0.11, 0, TAU);
    ctx.fillStyle = '#dfe9f5'; ctx.fill();
    ctx.font = `700 ${Math.round(r * 0.3)}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.fillStyle = color;
    ctx.fillText(text, cx, cy + r * 0.52);
    ctx.font = `600 ${Math.round(r * 0.22)}px system-ui, sans-serif`;
    ctx.fillStyle = 'rgba(190,225,255,0.75)';
    ctx.fillText(label, cx, cy - r * 0.42);
  };
  const gy = H * 0.945, gr = H * 0.062;
  gauge(W * 0.3, gy, gr, 'KNOTS', p.speed * 1.94 / 260, String(Math.round(p.speed * 1.94)));
  gauge(W * 0.5, gy - 6, gr * 1.12, 'ALT FT', (p.alt * 3.281) / 4000, String(Math.round(p.alt * 3.281)));
  const hdgDeg = ((p.heading * 180 / Math.PI) % 360 + 360) % 360;
  gauge(W * 0.7, gy, gr, 'HEADING', hdgDeg / 360, `${String(Math.round(hdgDeg)).padStart(3, '0')}°`);
  // Annunciator lights.
  const lights = [
    ['STALL', s.stall, '#ff5040'], ['BOOST', s.boosting, '#ffb03a'],
    ['GEAR', s.plane.alt < 90, '#57ff9a'], ['FUEL', s.fuel < 25, '#ffb03a'],
  ];
  lights.forEach(([label, on, color], i) => {
    const lx = W * 0.395 + i * W * 0.07, ly = panelY + 16;
    ctx.fillStyle = on ? color : 'rgba(90,110,140,0.35)';
    roundRect(ctx, lx - 26, ly - 10, 52, 20, 5); ctx.fill();
    ctx.font = '700 11px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillStyle = on ? '#14100a' : 'rgba(200,220,240,0.6)';
    ctx.fillText(label, lx, ly + 4);
  });
  void t;
}

function panel(ctx, x, y, w, h, r = 12) {
  roundRect(ctx, x, y, w, h, r);
  ctx.fillStyle = 'rgba(8,14,30,0.62)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(120,220,255,0.38)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
}

function drawCompass(ctx, W, s) {
  const p = s.plane;
  const w = 460, x0 = W / 2 - w / 2, y0 = 14, h = 44;
  panel(ctx, x0, y0, w, h, 10);
  const hdgDeg = ((p.heading * 180 / Math.PI) % 360 + 360) % 360;
  const pxPerDeg = w / 90;
  ctx.save();
  roundRect(ctx, x0 + 3, y0 + 3, w - 6, h - 6, 8);
  ctx.clip();
  ctx.textAlign = 'center';
  const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  for (let d = -60; d <= 60; d += 5) {
    const deg = ((Math.round(hdgDeg / 5) * 5 + d) % 360 + 360) % 360;
    const x = W / 2 + (deg - hdgDeg + (Math.abs(deg - hdgDeg) > 180 ? (deg > hdgDeg ? -360 : 360) : 0)) * pxPerDeg;
    if (x < x0 + 8 || x > x0 + w - 8) continue;
    const major = deg % 45 === 0, mid = deg % 15 === 0;
    ctx.strokeStyle = major ? AMBER : 'rgba(190,230,255,0.85)';
    ctx.lineWidth = major ? 2.6 : 1.4;
    ctx.beginPath();
    ctx.moveTo(x, y0 + h - 6);
    ctx.lineTo(x, y0 + h - (major ? 20 : mid ? 15 : 10));
    ctx.stroke();
    if (major) {
      ctx.font = '800 17px system-ui, sans-serif';
      ctx.fillStyle = deg === 0 ? '#ff8a70' : '#eaf6ff';
      ctx.fillText(names[deg], x, y0 + 21);
    } else if (deg % 30 === 0) { // numeric labels every 30 degrees (03, 06, ...)
      ctx.font = '600 12px system-ui, sans-serif';
      ctx.fillStyle = 'rgba(190,230,255,0.85)';
      ctx.fillText(String(deg / 10).padStart(2, '0'), x, y0 + 19);
    }
  }
  ctx.restore();
  // Centre lubber + numeric heading.
  ctx.beginPath();
  ctx.moveTo(W / 2 - 9, y0 + h + 1); ctx.lineTo(W / 2 + 9, y0 + h + 1); ctx.lineTo(W / 2, y0 + h - 11);
  ctx.closePath();
  ctx.fillStyle = AMBER; ctx.fill();
  panel(ctx, W / 2 - 42, y0 + h + 6, 84, 30, 8);
  ctx.font = '800 19px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe9c4';
  ctx.fillText(`${String(Math.round(hdgDeg)).padStart(3, '0')}°`, W / 2, y0 + h + 28);
}

function drawTape(ctx, x, y, h, value, step, fmt, label, accent) {
  const w = 86;
  panel(ctx, x, y, w, h, 10);
  ctx.save();
  roundRect(ctx, x + 3, y + 3, w - 6, h - 6, 8);
  ctx.clip();
  const pxPerUnit = h / (step * 6);
  const base = Math.round(value / step) * step;
  ctx.textAlign = 'center';
  for (let i = -4; i <= 4; i++) {
    const v = base + i * step;
    const ty = y + h / 2 - (v - value) * pxPerUnit;
    if (ty < y + 12 || ty > y + h - 8) continue;
    ctx.strokeStyle = 'rgba(190,230,255,0.7)';
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(x + 7, ty); ctx.lineTo(x + 19, ty); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + w - 19, ty); ctx.lineTo(x + w - 7, ty); ctx.stroke();
    if (v < 0 || Math.abs(ty - (y + h / 2)) < 25) continue; // keep centre box clear
    ctx.font = '600 14px ui-monospace, monospace';
    ctx.fillStyle = 'rgba(220,242,255,0.92)';
    ctx.fillText(fmt(v), x + w / 2, ty + 5);
  }
  ctx.restore();
  // Current value box.
  panel(ctx, x + 6, y + h / 2 - 19, w - 12, 38, 8);
  ctx.font = '800 21px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = accent;
  ctx.fillText(fmt(Math.round(value)), x + w / 2, y + h / 2 + 7);
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(190,230,255,0.85)';
  ctx.fillText(label, x + w / 2, y - 8);
}

function drawAttitude(ctx, cx, cy, r, s) {
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-s.plane.roll);
  const pitchPx = s.plane.pitch * r * 1.5;
  ctx.fillStyle = '#3a6ea8';
  ctx.fillRect(-r * 1.6, -r * 1.6 + pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = '#7a5a34';
  ctx.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.6);
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(-r * 1.6, pitchPx); ctx.lineTo(r * 1.6, pitchPx); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 1.6;
  for (const d of [-20, -10, 10, 20]) {
    const yy = pitchPx - d * r * 0.026;
    const len = Math.abs(d) === 10 ? r * 0.34 : r * 0.2;
    ctx.beginPath(); ctx.moveTo(-len, yy); ctx.lineTo(len, yy); ctx.stroke();
  }
  ctx.restore();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU);
  ctx.strokeStyle = 'rgba(160,225,255,0.6)'; ctx.lineWidth = 2.2; ctx.stroke();
  // Fixed aircraft symbol.
  ctx.strokeStyle = AMBER; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.62, cy); ctx.lineTo(cx - r * 0.2, cy); ctx.lineTo(cx - r * 0.2, cy + r * 0.14);
  ctx.moveTo(cx + r * 0.62, cy); ctx.lineTo(cx + r * 0.2, cy); ctx.lineTo(cx + r * 0.2, cy + r * 0.14);
  ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, 3.4, 0, TAU); ctx.fillStyle = AMBER; ctx.fill();
  // Roll pointer.
  const ra = -Math.PI / 2 - s.plane.roll;
  ctx.beginPath();
  ctx.moveTo(cx + Math.cos(ra) * (r - 3), cy + Math.sin(ra) * (r - 3));
  ctx.lineTo(cx + Math.cos(ra + 0.16) * (r - 13), cy + Math.sin(ra + 0.16) * (r - 13));
  ctx.lineTo(cx + Math.cos(ra - 0.16) * (r - 13), cy + Math.sin(ra - 0.16) * (r - 13));
  ctx.closePath(); ctx.fillStyle = '#fff'; ctx.fill();
}

function drawMinimap(ctx, x, y, w, h, s, t) {
  panel(ctx, x, y, w, h, 12);
  const mapX = (wx) => x + w / 2 + wx * 0.052;
  const mapZ = (wz) => y + h - 10 - wz * 0.0198; // whole course fits the minimap
  ctx.save();
  roundRect(ctx, x + 3, y + 3, w - 6, h - 6, 10);
  ctx.clip();
  ctx.fillStyle = 'rgba(24,52,38,0.85)';
  ctx.fillRect(x, y, w, h);
  // River and village.
  ctx.strokeStyle = 'rgba(120,190,230,0.85)'; ctx.lineWidth = 3;
  ctx.beginPath();
  for (let z = 0; z <= 9000; z += 300) {
    const px = mapX(riverX(z)), py = mapZ(z);
    if (z === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.stroke();
  ctx.beginPath(); ctx.arc(mapX(VILLAGE.x), mapZ(VILLAGE.z), 5, 0, TAU);
  ctx.fillStyle = '#ffd98a'; ctx.fill();
  // Course line through the rings to the runway.
  ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 1.6;
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  ctx.moveTo(mapX(0), mapZ(0));
  for (const ring of RINGS) ctx.lineTo(mapX(ring.x), mapZ(ring.z));
  ctx.lineTo(mapX(RUNWAY.x), mapZ(RUNWAY.zNear));
  ctx.stroke();
  ctx.setLineDash([]);
  RINGS.forEach((ring, i) => {
    ctx.beginPath(); ctx.arc(mapX(ring.x), mapZ(ring.z), i === s.nextRing ? 6.5 : 4.5, 0, TAU);
    ctx.fillStyle = i < s.nextRing ? '#57ff9a' : i === s.nextRing ? AMBER : 'rgba(140,225,255,0.9)';
    ctx.fill();
    if (i === s.nextRing) {
      ctx.beginPath(); ctx.arc(mapX(ring.x), mapZ(ring.z), 10 + Math.sin(t * 4) * 2.5, 0, TAU);
      ctx.strokeStyle = 'rgba(255,196,107,0.85)'; ctx.lineWidth = 2; ctx.stroke();
    }
  });
  // Runway strip.
  ctx.fillStyle = '#e8ecf5';
  ctx.fillRect(mapX(RUNWAY.x) - 3.5, mapZ(RUNWAY.zFar), 7, mapZ(RUNWAY.zNear) - mapZ(RUNWAY.zFar));
  // Own aircraft.
  const px = mapX(s.plane.x), py = mapZ(s.plane.z);
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(s.plane.heading);
  ctx.beginPath();
  ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 3.6); ctx.lineTo(-6, 7);
  ctx.closePath();
  ctx.fillStyle = '#fff'; ctx.fill();
  ctx.strokeStyle = '#c0332c'; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.restore();
  ctx.restore();
  ctx.font = '800 13px system-ui, sans-serif';
  ctx.textAlign = 'left'; ctx.fillStyle = CYAN;
  ctx.fillText('AURORA VALE', x + 12, y + 20);
  ctx.textAlign = 'right'; ctx.fillStyle = '#ff8a70';
  ctx.fillText('N ↑', x + w - 12, y + 20);
}

function drawHud(ctx, W, H, s, proj, t) {
  const p = s.plane;
  // Score block, top-left.
  panel(ctx, 18, 16, 232, 118, 12);
  ctx.textAlign = 'left';
  ctx.font = '700 13px system-ui, sans-serif'; ctx.fillStyle = 'rgba(170,225,255,0.9)';
  ctx.fillText('SCORE', 36, 42);
  ctx.font = '800 34px ui-monospace, monospace'; ctx.fillStyle = '#fff';
  ctx.fillText(s.score.toLocaleString('en-US'), 34, 78);
  ctx.font = '700 16px system-ui, sans-serif'; ctx.fillStyle = AMBER;
  const ringText = s.nextRing >= RINGS.length ? 'RINGS ✓ ALL' : `RINGS ${s.ringsCleared}/${RINGS.length}`;
  ctx.fillText(ringText, 36, 104);
  if (s.streak >= 2) {
    ctx.fillStyle = '#ff9a5c';
    ctx.fillText(`STREAK ×${s.streak}`, 150, 104);
  }
  ctx.font = '600 13px system-ui, sans-serif'; ctx.fillStyle = 'rgba(190,230,255,0.85)';
  const mm = Math.floor(s.elapsed / 60), ss = Math.floor(s.elapsed % 60);
  ctx.fillText(`TIME ${mm}:${String(ss).padStart(2, '0')}`, 36, 124);

  drawCompass(ctx, W, s);
  drawMinimap(ctx, W - 216, 16, 198, 196, s, t);

  // Mission banner under the heading readout.
  let mission;
  if (s.nextRing < RINGS.length) {
    const ring = RINGS[s.nextRing];
    const dist = Math.round(Math.hypot(ring.x - p.x, ring.z - p.z));
    mission = `▸ FLY THROUGH RING ${s.nextRing + 1} — ${dist.toLocaleString('en-US')} m`;
  } else {
    const dist = Math.round(Math.hypot(RUNWAY.x - p.x, RUNWAY.zNear - p.z));
    mission = `▸ LAND ON RUNWAY 36 — ${dist.toLocaleString('en-US')} m · slow & straight`;
  }
  ctx.font = '800 18px system-ui, sans-serif';
  const mw = ctx.measureText(mission).width + 36;
  panel(ctx, W / 2 - mw / 2, 104, mw, 36, 10);
  ctx.textAlign = 'center'; ctx.fillStyle = '#ffe2ae';
  ctx.fillText(mission, W / 2, 128);

  // Speed / altitude tapes.
  drawTape(ctx, 26, H * 0.29, H * 0.37, p.speed * 1.94, 20, (v) => String(v), 'KNOTS', CYAN);
  drawTape(ctx, W - 112, H * 0.29, H * 0.37, p.alt * 3.281, 200, (v) => v.toLocaleString('en-US'), 'ALT · FT', '#9dffc8'); // m/s and m to kt and ft
  // Vertical speed readout under the alt tape.
  const vsFpm = Math.round(s.vs * 196.85 / 50) * 50;
  const vsX = s.view === 'cockpit' ? 150 : 26; // clear of the attitude ball
  panel(ctx, vsX, H * 0.29 + H * 0.37 + 12, 86, 40, 9); // VS under the speed tape
  ctx.font = '700 11px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(170,225,255,0.9)';
  ctx.fillText('VERT SPD', vsX + 43, H * 0.29 + H * 0.37 + 27); // feet per minute
  ctx.font = '800 16px ui-monospace, monospace';
  ctx.fillStyle = vsFpm < -900 ? '#ff8a70' : '#eaf6ff';
  ctx.fillText(`${vsFpm > 0 ? '+' : ''}${vsFpm}`, vsX + 43, H * 0.29 + H * 0.37 + 46); // signed

  // Attitude + throttle/fuel, bottom corners (above cockpit panel if needed).
  const baseY = s.view === 'cockpit' ? H * 0.745 : H - 92; // clear of the panel
  drawAttitude(ctx, s.view === 'cockpit' ? 88 : 104, baseY, s.view === 'cockpit' ? 50 : 66, s);
  panel(ctx, W - 238, baseY - 62, 220, 118, 12);
  const bar = (label, frac, y, color, text) => {
    ctx.font = '700 12px system-ui, sans-serif'; ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(190,230,255,0.9)';
    ctx.fillText(label, W - 220, y + 4);
    roundRect(ctx, W - 152, y - 8, 92, 14, 6);
    ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fill();
    roundRect(ctx, W - 152, y - 8, 92 * clamp(frac, 0, 1), 14, 6);
    ctx.fillStyle = color; ctx.fill();
    ctx.font = '700 13px ui-monospace, monospace'; ctx.fillStyle = '#fff';
    ctx.fillText(text, W - 52, y + 4);
  };
  bar('THROTTLE', p.throttle, baseY - 34, AMBER, `${Math.round(p.throttle * 100)}%`);
  bar('FUEL', s.fuel / 100, baseY - 4, s.fuel < 25 ? '#ff7a5c' : '#57d9ff', `${Math.round(s.fuel)}%`);
  bar('BOOST', s.boost, baseY + 26, s.boosting ? '#ff9a3c' : '#b48cff', s.boosting ? 'ON' : `${Math.round(s.boost * 100)}%`);
  ctx.font = '600 12px system-ui, sans-serif'; ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(190,230,255,0.75)';
  ctx.fillText(s.view === 'cockpit' ? 'VIEW · COCKPIT (V)' : 'VIEW · CHASE (V)', W - 220, baseY + 50);

  // Centre reticle + off-centre target arrow.
  const cx = W / 2, cy = H * 0.46;
  ctx.strokeStyle = 'rgba(190,240,255,0.85)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy, 17, 0, TAU); ctx.stroke();
  ctx.beginPath();
  for (const [dx, dy] of [[-30, 0], [30, 0], [0, -30], [0, 30]]) {
    ctx.moveTo(cx + dx * 0.72, cy + dy * 0.72);
    ctx.lineTo(cx + dx, cy + dy);
  }
  ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, 2.4, 0, TAU); ctx.fillStyle = AMBER; ctx.fill();

  const target = s.nextRing < RINGS.length
    ? RINGS[s.nextRing]
    : { x: RUNWAY.x, z: RUNWAY.zNear + 200, alt: 40 };
  const tp = proj.project(target.x, target.z, target.alt);
  let arrowAng = null;
  if (tp) {
    const dx = tp.x - cx, dy = tp.y - cy;
    if (Math.hypot(dx, dy) > 120) arrowAng = Math.atan2(dy, dx);
  } else {
    // Target behind the camera: point left/right toward the shorter turn,
    // or straight down when it is directly behind.
    const bearing = Math.atan2(target.x - p.x, target.z - p.z);
    const rel = angDiff(bearing, p.heading);
    if (Math.abs(rel) > 2.8) arrowAng = Math.PI / 2;
    else arrowAng = rel >= 0 ? -0.35 : Math.PI + 0.35;
  }
  if (arrowAng !== null && s.mode === 'flying') {
    const ax = cx + Math.cos(arrowAng) * 86;
    const ay = cy + Math.sin(arrowAng) * 86;
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(arrowAng);
    ctx.beginPath();
    ctx.moveTo(20, 0); ctx.lineTo(-8, -13); ctx.lineTo(-2, 0); ctx.lineTo(-8, 13);
    ctx.closePath();
    ctx.fillStyle = AMBER; ctx.fill();
    ctx.strokeStyle = 'rgba(80,50,0,0.6)'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.restore();
  }

  // Warnings and toast messages.
  if (s.stall && s.mode === 'flying' && Math.sin(t * 9) > -0.25) {
    ctx.font = '900 34px system-ui, sans-serif'; ctx.textAlign = 'center';
    const tw = ctx.measureText('⚠ STALL — NOSE DOWN · ADD POWER').width;
    roundRect(ctx, W / 2 - tw / 2 - 22, H * 0.2, tw + 44, 54, 12);
    ctx.fillStyle = 'rgba(140,18,12,0.82)'; ctx.fill();
    ctx.strokeStyle = '#ff8a70'; ctx.lineWidth = 2.4; ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.fillText('⚠ STALL — NOSE DOWN · ADD POWER', W / 2, H * 0.2 + 38);
  }
  if (s.message && t < s.message.until) {
    const fade = clamp((s.message.until - t) / 0.5, 0, 1);
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.font = '900 40px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 12;
    ctx.fillStyle = s.message.color || '#ffe2ae';
    ctx.fillText(s.message.text, W / 2, H * 0.3);
    if (s.message.sub) {
      ctx.font = '700 19px system-ui, sans-serif';
      ctx.fillStyle = '#eaf6ff';
      ctx.fillText(s.message.sub, W / 2, H * 0.3 + 32);
    }
    ctx.restore();
  }
  if (s.muted) {
    ctx.font = '700 14px system-ui, sans-serif'; ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(220,240,255,0.85)';
    ctx.fillText('MUTED (M)', W - 24, H - 18);
  }
}

function drawOverlay(ctx, W, H, s, t) {
  if (s.mode === 'flying') return;
  ctx.fillStyle = s.mode === 'crashed' ? 'rgba(60,8,8,0.45)' : 'rgba(8,10,28,0.42)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';

  if (s.mode === 'title') {
    const titleGrad = ctx.createLinearGradient(0, H * 0.16, 0, H * 0.34);
    titleGrad.addColorStop(0, '#fff6dd');
    titleGrad.addColorStop(0.55, '#ffc46b');
    titleGrad.addColorStop(1, '#ff8a5c');
    ctx.font = '900 84px system-ui, sans-serif';
    ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 22;
    ctx.fillStyle = titleGrad;
    ctx.fillText('AURORA VALE', W / 2, H * 0.27);
    ctx.font = '800 30px system-ui, sans-serif';
    ctx.fillStyle = '#cfeeff';
    ctx.fillText('— R I N G   R U N N E R —', W / 2, H * 0.27 + 46);
    ctx.shadowBlur = 0;
    ctx.font = '600 19px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(240,248,255,0.95)';
    ctx.fillText('Thread 8 glowing rings over the sunset valley, then grease the landing on runway 36.', W / 2, H * 0.27 + 88);

    const bw = 620, bx = W / 2 - bw / 2, by = H * 0.52;
    panel(ctx, bx, by, bw, 168, 16);
    const rows = [
      ['Mouse / ← → ↑ ↓', 'bank & pitch (or A/D + arrow pitch)'],
      ['W / S  or  Shift / Ctrl', 'throttle up / down'],
      ['Space (hold)', 'boost — burns the purple bar'],
      ['V · P · R · M', 'cockpit view · pause · restart · mute'],
    ];
    ctx.font = '700 17px system-ui, sans-serif';
    rows.forEach(([key, what], i) => {
      ctx.textAlign = 'right'; ctx.fillStyle = AMBER;
      ctx.fillText(key, W / 2 - 18, by + 40 + i * 36);
      ctx.textAlign = 'left'; ctx.fillStyle = '#eaf6ff';
      ctx.fillText(what, W / 2 + 18, by + 40 + i * 36);
    });
    ctx.textAlign = 'center';
    const pulse = 0.72 + Math.sin(t * 3.4) * 0.28;
    ctx.font = '900 27px system-ui, sans-serif';
    ctx.fillStyle = `rgba(255,226,174,${pulse})`;
    ctx.fillText('PRESS ENTER OR CLICK TO FLY', W / 2, by + 216);
    if (s.best > 0) {
      ctx.font = '700 16px system-ui, sans-serif';
      ctx.fillStyle = 'rgba(200,235,255,0.9)';
      ctx.fillText(`Best score so far: ${s.best.toLocaleString('en-US')}`, W / 2, by + 248);
    }
    return;
  }

  if (s.mode === 'paused') {
    ctx.font = '900 56px system-ui, sans-serif';
    ctx.fillStyle = '#fff';
    ctx.fillText('PAUSED', W / 2, H * 0.44);
    ctx.font = '700 20px system-ui, sans-serif';
    ctx.fillStyle = '#cfeeff';
    ctx.fillText('P / Esc to resume · R to restart', W / 2, H * 0.44 + 44);
    return;
  }

  // Crashed or finished: results card.
  const won = s.mode === 'finished';
  ctx.font = '900 62px system-ui, sans-serif';
  ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 18;
  ctx.fillStyle = won ? '#ffe2ae' : '#ff9a80';
  ctx.fillText(won ? 'TOUCHDOWN!' : 'CRASHED', W / 2, H * 0.24);
  ctx.shadowBlur = 0;
  if (won && s.grade) {
    ctx.beginPath(); ctx.arc(W / 2, H * 0.24 + 86, 52, 0, TAU);
    ctx.fillStyle = 'rgba(255,196,107,0.16)'; ctx.fill();
    ctx.strokeStyle = AMBER; ctx.lineWidth = 3.4; ctx.stroke();
    ctx.font = '900 62px system-ui, sans-serif';
    ctx.fillStyle = AMBER;
    ctx.fillText(s.grade, W / 2, H * 0.24 + 108);
  }
  const bw = 480, bx = W / 2 - bw / 2, by = H * (won ? 0.47 : 0.36);
  panel(ctx, bx, by, bw, 196, 16);
  const mm = Math.floor(s.elapsed / 60), sec = Math.floor(s.elapsed % 60);
  const rows = [
    ['Final score', s.score.toLocaleString('en-US')],
    ['Rings cleared', `${s.ringsCleared} / ${RINGS.length}`],
    ['Best streak', `×${s.bestStreak}`],
    ['Flight time', `${mm}:${String(sec).padStart(2, '0')}`],
    [won ? 'Landing' : 'Cause', s.endNote || (won ? 'Smooth' : 'Terrain')],
  ];
  ctx.font = '700 19px system-ui, sans-serif';
  rows.forEach(([k, v], i) => {
    ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(190,230,255,0.9)';
    ctx.fillText(k, bx + 42, by + 42 + i * 36);
    ctx.textAlign = 'right'; ctx.fillStyle = '#fff';
    ctx.fillText(v, bx + bw - 42, by + 42 + i * 36);
  });
  ctx.textAlign = 'center';
  const pulse = 0.72 + Math.sin(t * 3.4) * 0.28;
  ctx.font = '900 25px system-ui, sans-serif';
  ctx.fillStyle = `rgba(255,226,174,${pulse})`;
  ctx.fillText('PRESS R OR CLICK TO FLY AGAIN', W / 2, by + 248);
}

export function render(ctx, W, H, s, world, t) {
  const proj = makeProjector(s, W, H);
  ctx.save();
  // Banking tilts the whole world; the HUD stays level.
  ctx.translate(W / 2, H * 0.46);
  ctx.rotate(-s.plane.roll * 0.72);
  ctx.translate(-W / 2, -H * 0.46);
  drawSky(ctx, W, H, s, proj, t);
  drawClouds(ctx, W, H, s, proj, world, t);
  drawRidges(ctx, W, H, s, proj, world);
  drawGround(ctx, W, H, s, proj);
  drawRunway(ctx, W, H, s, proj, t);
  drawVillage(ctx, s, proj, world);
  drawTrees(ctx, W, H, s, proj);
  drawPlaneShadow(ctx, s, proj);
  drawBalloons(ctx, s, proj, world, t);
  drawRings(ctx, W, H, s, proj, t);
  // Contrail / exhaust particles live in world space.
  for (const pt of s.particles) {
    const pr = proj.project(pt.x, pt.z, pt.alt);
    if (!pr) continue;
    const rad = clamp(pt.size * pr.scale, 0.8, 26);
    ctx.beginPath(); ctx.arc(pr.x, pr.y, rad, 0, TAU);
    ctx.fillStyle = pt.color.replace('A', String(clamp(pt.life, 0, 1) * 0.5));
    ctx.fill();
  }
  ctx.restore();

  if (s.view === 'cockpit' && s.mode !== 'title') drawCockpit(ctx, W, H, s, t);
  else drawAircraft(ctx, W, H, s, t);

  // Warm vignette.
  const vig = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95);
  vig.addColorStop(0, 'rgba(20,10,40,0)');
  vig.addColorStop(1, 'rgba(16,8,36,0.42)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);

  if (s.mode !== 'title') drawHud(ctx, W, H, s, proj, t);
  drawOverlay(ctx, W, H, s, t);
}
