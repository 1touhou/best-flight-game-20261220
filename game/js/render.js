// Rendering Ember Vale on a 2D canvas with a real perspective camera:
// heightfield terrain quads, the grass strip, beacon rings, pine trees,
// drifting clouds, the mail plane itself, and a lit instrument HUD.

import { RUNWAY, RINGS, terrainHeight, terrainColor, treesNear, cloudsNear } from './world.js';
import { headingDegrees } from './plane.js';

const FOG = [168, 196, 220];
const SUN_DIR = normalize([-0.45, 0.38, 0.8]);

function normalize(v) {
  const m = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / m, v[1] / m, v[2] / m];
}
function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

export function makeCamera(flight, mode) {
  const cosP = Math.cos(flight.pitch * 0.72);
  const fwd = normalize([
    Math.sin(flight.heading) * cosP,
    Math.sin(flight.pitch * 0.72) - 0.045,
    Math.cos(flight.heading) * cosP,
  ]);
  let right = normalize(cross(fwd, [0, 1, 0]));
  let up = cross(right, fwd);
  const roll = flight.bank * (mode === 'cockpit' ? 0.92 : 0.5);
  const cr = Math.cos(roll), sr = Math.sin(roll);
  const rolledRight = [
    right[0] * cr + up[0] * sr, right[1] * cr + up[1] * sr, right[2] * cr + up[2] * sr,
  ];
  const rolledUp = [
    up[0] * cr - right[0] * sr, up[1] * cr - right[1] * sr, up[2] * cr - right[2] * sr,
  ];
  right = rolledRight; up = rolledUp;
  const back = mode === 'cockpit' ? 2.2 : 34;
  const lift = mode === 'cockpit' ? 2.4 : 10.5;
  const pos = [
    flight.x - fwd[0] * back + up[0] * lift,
    flight.y - fwd[1] * back + up[1] * lift,
    flight.z - fwd[2] * back + up[2] * lift,
  ];
  return { pos, fwd, right, up };
}

function projector(cam, W, H) {
  const focal = H * 0.92;
  return (x, y, z) => {
    const d = [x - cam.pos[0], y - cam.pos[1], z - cam.pos[2]];
    const cz = dot(d, cam.fwd);
    if (cz < 4) return null;
    return {
      x: W / 2 + (dot(d, cam.right) / cz) * focal,
      y: H / 2 - (dot(d, cam.up) / cz) * focal,
      z: cz,
      scale: focal / cz,
    };
  };
}

function fogged(rgb, dist) {
  const t = clamp((dist - 500) / 2600, 0, 0.88);
  const c = rgb.map((v, i) => Math.round(v + (FOG[i] - v) * t));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

function drawSky(ctx, W, H, flight, cam) {
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#3d6ea8');
  grad.addColorStop(0.42, '#7fb0d8');
  grad.addColorStop(0.62, '#c8dcea');
  grad.addColorStop(1, '#e8d9b8');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  // Sun glow, fixed in the world so turning sweeps it across the sky.
  const project = projector(cam, W, H);
  const sun = project(
    cam.pos[0] + SUN_DIR[0] * 6000,
    cam.pos[1] + SUN_DIR[1] * 6000,
    cam.pos[2] + SUN_DIR[2] * 6000,
  );
  if (sun) {
    const glow = ctx.createRadialGradient(sun.x, sun.y, 4, sun.x, sun.y, 300);
    glow.addColorStop(0, 'rgba(255,244,200,0.95)');
    glow.addColorStop(0.18, 'rgba(255,226,150,0.55)');
    glow.addColorStop(1, 'rgba(255,226,150,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sun.x - 300, sun.y - 300, 600, 600);
    ctx.fillStyle = '#fff6d8';
    ctx.beginPath(); ctx.arc(sun.x, sun.y, 26, 0, Math.PI * 2); ctx.fill();
  }
  void flight;
}

function drawTerrain(ctx, W, H, flight, cam, project) {
  const step = 44;
  const extent = 34;
  const gx = Math.round(flight.x / step) * step;
  const gz = Math.round(flight.z / step) * step;
  const heights = [];
  for (let j = -extent; j <= extent; j++) {
    const row = [];
    for (let i = -extent; i <= extent; i++) {
      row.push(terrainHeight(gx + i * step, gz + j * step));
    }
    heights.push(row);
  }
  const quads = [];
  for (let j = 0; j < extent * 2; j++) {
    for (let i = 0; i < extent * 2; i++) {
      const x = gx + (i - extent) * step;
      const z = gz + (j - extent) * step;
      const h00 = heights[j][i], h10 = heights[j][i + 1];
      const h01 = heights[j + 1][i], h11 = heights[j + 1][i + 1];
      const cx = x + step / 2, cz = z + step / 2;
      const dist = Math.hypot(cx - cam.pos[0], cz - cam.pos[2]);
      if (dist > 3400) continue;
      quads.push({ x, z, h00, h10, h01, h11, dist });
    }
  }
  quads.sort((a, b) => b.dist - a.dist);
  for (const q of quads) {
    const pts = [
      project(q.x, q.h00, q.z),
      project(q.x + step, q.h10, q.z),
      project(q.x + step, q.h11, q.z + step),
      project(q.x, q.h01, q.z + step),
    ];
    if (pts.some((p) => !p)) continue;
    const hMid = (q.h00 + q.h10 + q.h01 + q.h11) / 4;
    const slope = Math.max(Math.abs(q.h10 - q.h00), Math.abs(q.h01 - q.h00)) / step;
    // Cheap sun shading from the east-west height difference.
    const shade = clamp(1 + (q.h00 - q.h10) * 0.012, 0.72, 1.18);
    const base = terrainColor(q.x, q.z, hMid, slope);
    const lit = base.map((v) => clamp(Math.round(v * shade), 0, 255));
    ctx.fillStyle = fogged(lit, q.dist);
    ctx.strokeStyle = ctx.fillStyle;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let k = 1; k < 4; k++) ctx.lineTo(pts[k].x, pts[k].y);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
}

function groundQuad(ctx, project, corners, fill) {
  const pts = corners.map(([x, z]) => project(x, terrainHeight(x, z) + 0.35, z));
  if (pts.some((p) => !p)) return;
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k].x, pts[k].y);
  ctx.closePath();
  ctx.fill();
}

function drawRunway(ctx, flight, project) {
  const { x, z0, z1, halfWidth } = RUNWAY;
  // Apron, strip, threshold bars and centreline dashes.
  groundQuad(ctx, project, [[x - halfWidth - 16, z0 - 30], [x + halfWidth + 16, z0 - 30], [x + halfWidth + 16, z1 + 30], [x - halfWidth - 16, z1 + 30]], '#7d8a68');
  groundQuad(ctx, project, [[x - halfWidth, z0], [x + halfWidth, z0], [x + halfWidth, z1], [x - halfWidth, z1]], '#4a4d52');
  for (let z = z0 + 24; z < z1 - 10; z += 64) {
    groundQuad(ctx, project, [[x - 2.2, z], [x + 2.2, z], [x + 2.2, z + 30], [x - 2.2, z + 30]], '#e8e4d4');
  }
  for (const zEnd of [z0 + 8, z1 - 26]) {
    for (let i = -3; i <= 3; i++) {
      groundQuad(ctx, project, [[x + i * 6.4 - 1.8, zEnd], [x + i * 6.4 + 1.8, zEnd], [x + i * 6.4 + 1.8, zEnd + 18], [x + i * 6.4 - 1.8, zEnd + 18]], '#f2ecd8');
    }
  }
  // Edge lights, lit amber, so the strip reads from a mile out.
  for (let z = z0; z <= z1; z += 70) {
    for (const side of [-1, 1]) {
      const p = project(x + side * (halfWidth + 5), RUNWAY.elevation + 2, z);
      if (!p) continue;
      const r = clamp(p.scale * 1.1, 1.2, 5);
      ctx.fillStyle = 'rgba(255,180,84,0.35)';
      ctx.beginPath(); ctx.arc(p.x, p.y, r * 2.4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffcf87';
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
    }
  }
  // A little hangar and windsock beside the strip.
  drawHangar(ctx, project);
  void flight;
}

function drawHangar(ctx, project) {
  const bx = 92, bz = -120, by = terrainHeight(bx, bz);
  const corners = [
    [bx - 34, by, bz - 22], [bx + 34, by, bz - 22], [bx + 34, by, bz + 22], [bx - 34, by, bz + 22],
  ].map(([x, y, z]) => project(x, y, z));
  const roofL = project(bx - 38, by + 17, bz);
  const roofR = project(bx + 38, by + 17, bz);
  const eaveL = project(bx - 38, by + 10, bz - 24);
  const eaveR = project(bx + 38, by + 10, bz - 24);
  if ([...corners, roofL, roofR, eaveL, eaveR].some((p) => !p)) return;
  ctx.fillStyle = '#8a5a44';
  ctx.beginPath();
  ctx.moveTo(corners[0].x, corners[0].y);
  ctx.lineTo(corners[1].x, corners[1].y);
  ctx.lineTo(eaveR.x, eaveR.y);
  ctx.lineTo(eaveL.x, eaveL.y);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#5d6b74';
  ctx.beginPath();
  ctx.moveTo(eaveL.x, eaveL.y);
  ctx.lineTo(eaveR.x, eaveR.y);
  ctx.lineTo(roofR.x, roofR.y);
  ctx.lineTo(roofL.x, roofL.y);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#3c2e26';
  const door = project(bx, by, bz - 23);
  if (door) ctx.fillRect(door.x - door.scale * 11, door.y - door.scale * 10, door.scale * 22, door.scale * 10);
}

function drawTreesAndClouds(ctx, flight, project) {
  const trees = treesNear(flight.x, flight.z, 1500)
    .map((t) => ({ ...t, p: project(t.x, t.y, t.z) }))
    .filter((t) => t.p && t.p.z < 2200)
    .sort((a, b) => b.p.z - a.p.z);
  for (const t of trees) {
    const h = t.p.scale * 17 * t.s;
    if (h < 2) continue;
    const w = h * 0.42;
    ctx.fillStyle = fogged([46, 92, 52], t.p.z);
    ctx.beginPath();
    ctx.moveTo(t.p.x, t.p.y - h);
    ctx.lineTo(t.p.x - w / 2, t.p.y);
    ctx.lineTo(t.p.x + w / 2, t.p.y);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = fogged([64, 116, 62], t.p.z);
    ctx.beginPath();
    ctx.moveTo(t.p.x, t.p.y - h * 0.82);
    ctx.lineTo(t.p.x - w * 0.34, t.p.y - h * 0.28);
    ctx.lineTo(t.p.x + w * 0.34, t.p.y - h * 0.28);
    ctx.closePath(); ctx.fill();
  }
  const clouds = cloudsNear(flight.x, flight.z)
    .map((c) => ({ ...c, p: project(c.x, c.y, c.z) }))
    .filter((c) => c.p)
    .sort((a, b) => b.p.z - a.p.z);
  for (const c of clouds) {
    const w = c.p.scale * c.s;
    if (w < 8) continue;
    ctx.fillStyle = 'rgba(255,252,246,0.85)';
    for (const [ox, oy, s] of [[0, 0, 1], [-0.42, 0.05, 0.72], [0.42, 0.04, 0.78], [-0.18, -0.14, 0.66], [0.2, -0.17, 0.7], [0, -0.22, 0.58]]) {
      ctx.beginPath();
      ctx.arc(c.p.x + ox * w, c.p.y + oy * w * 0.42, w * 0.3 * s, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(190,205,224,0.45)';
    ctx.beginPath();
    ctx.ellipse(c.p.x, c.p.y + w * 0.1, w * 0.44, w * 0.09, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawRings(ctx, flight, project, time) {
  RINGS.forEach((ring, i) => {
    const next = RINGS[i + 1] || { x: RUNWAY.x, y: 60, z: 0 };
    const prev = RINGS[i - 1] || { x: 0, y: 80, z: 0 };
    const axis = normalize([next.x - prev.x, 0, next.z - prev.z]);
    const side = [-axis[2], 0, axis[0]];
    const isNext = i === flight.ringIndex;
    const done = i < flight.ringIndex;
    const pulse = isNext ? 1 + Math.sin(time * 4) * 0.045 : 1;
    const pts = [];
    for (let k = 0; k <= 36; k++) {
      const a = (k / 36) * Math.PI * 2;
      const px = ring.x + side[0] * Math.cos(a) * ring.r * pulse;
      const py = ring.y + Math.sin(a) * ring.r * pulse;
      const pz = ring.z + side[2] * Math.cos(a) * ring.r * pulse;
      pts.push(project(px, py, pz));
    }
    if (pts.some((p) => !p)) return;
    const dist = Math.hypot(flight.x - ring.x, flight.z - ring.z);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = done ? 'rgba(110,220,150,0.4)'
      : isNext ? 'rgba(255,160,60,0.35)' : 'rgba(70,200,210,0.3)';
    ctx.lineWidth = clamp(900 / Math.max(dist, 60), 2, 15);
    ctx.beginPath();
    pts.forEach((p, k) => (k === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.stroke();
    ctx.strokeStyle = done ? 'rgba(140,240,170,0.75)'
      : isNext ? '#ffb454' : 'rgba(120,225,235,0.85)';
    ctx.lineWidth = clamp(420 / Math.max(dist, 60), 1.2, 7);
    ctx.beginPath();
    pts.forEach((p, k) => (k === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.stroke();
    if (isNext) {
      // A pillar of light so the next beacon can be found across the vale.
      const top = project(ring.x, ring.y + 260, ring.z);
      const base = project(ring.x, terrainHeight(ring.x, ring.z), ring.z);
      if (top && base) {
        const grad = ctx.createLinearGradient(base.x, base.y, top.x, top.y);
        grad.addColorStop(0, 'rgba(255,180,84,0.30)');
        grad.addColorStop(1, 'rgba(255,180,84,0)');
        ctx.strokeStyle = grad;
        ctx.lineWidth = clamp(1600 / Math.max(dist, 80), 3, 26);
        ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(top.x, top.y); ctx.stroke();
      }
    }
  });
}

function drawPlaneChase(ctx, W, H, flight, time) {
  const cx = W / 2;
  const cy = H * 0.58 + Math.sin(time * 2.1) * 3 - flight.pitch * 46;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(flight.bank * 0.62);
  const s = 1.15;
  ctx.scale(s, s);
  // Contrail wisps from the wingtips at speed.
  if (flight.speed > 55) {
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.lineWidth = 3;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 128, 6);
      ctx.quadraticCurveTo(side * 120, 44, side * 96, 96);
      ctx.stroke();
    }
  }
  // Main wing, cream with ember tips and aileron shading.
  const wing = (side) => {
    ctx.beginPath();
    ctx.moveTo(side * 12, -8);
    ctx.lineTo(side * 132, 4 + Math.abs(flight.bank) * side * -6);
    ctx.lineTo(side * 132, 16);
    ctx.lineTo(side * 14, 14);
    ctx.closePath();
  };
  ctx.fillStyle = '#f0e3c2';
  wing(-1); ctx.fill();
  wing(1); ctx.fill();
  ctx.fillStyle = '#d95f33';
  ctx.fillRect(-132, 3, 20, 13);
  ctx.fillRect(112, 3, 20, 13);
  ctx.fillStyle = 'rgba(90,70,50,0.35)';
  ctx.fillRect(-112, 11, 96, 3);
  ctx.fillRect(16, 11, 96, 3);
  // Fuselage tapering to the tail, seen from behind and above.
  const body = ctx.createLinearGradient(0, -34, 0, 62);
  body.addColorStop(0, '#f7ecd2');
  body.addColorStop(0.55, '#e8d3a8');
  body.addColorStop(1, '#c9a86f');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -38);
  ctx.quadraticCurveTo(17, -20, 15, 14);
  ctx.quadraticCurveTo(12, 44, 6, 62);
  ctx.lineTo(-6, 62);
  ctx.quadraticCurveTo(-12, 44, -15, 14);
  ctx.quadraticCurveTo(-17, -20, 0, -38);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#d95f33';
  ctx.fillRect(-13, 18, 26, 7);
  // Canopy glass with a sky glint.
  ctx.fillStyle = '#2e4a63';
  ctx.beginPath();
  ctx.ellipse(0, -12, 10.5, 17, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(190,225,250,0.75)';
  ctx.beginPath();
  ctx.ellipse(-3.5, -18, 4, 8, -0.3, 0, Math.PI * 2);
  ctx.fill();
  // Tailplane and fin with the courier stripe.
  ctx.fillStyle = '#f0e3c2';
  ctx.beginPath();
  ctx.moveTo(-46, 52); ctx.lineTo(46, 52); ctx.lineTo(40, 64); ctx.lineTo(-40, 64);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#d95f33';
  ctx.beginPath();
  ctx.moveTo(-3, 30); ctx.lineTo(3, 30); ctx.lineTo(3, 62); ctx.lineTo(-3, 62);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(0, 26); ctx.lineTo(9, 58); ctx.lineTo(-9, 58);
  ctx.closePath();
  ctx.fillStyle = '#e8d3a8'; ctx.fill();
  // Propeller blur disc ahead of the nose.
  if (flight.throttle > 0.03 || flight.speed > 8) {
    ctx.strokeStyle = 'rgba(40,36,32,0.28)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(0, -36, 27, 6.5, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Fixed gear legs and spats.
  ctx.strokeStyle = '#5a4632';
  ctx.lineWidth = 4;
  for (const side of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(side * 10, 16); ctx.lineTo(side * 24, 38); ctx.stroke();
    ctx.fillStyle = '#37414c';
    ctx.beginPath(); ctx.ellipse(side * 25, 42, 6, 9, 0, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawCockpit(ctx, W, H, flight, time) {
  // Nose and spinning prop over a lit instrument panel.
  ctx.fillStyle = 'rgba(30,32,38,0.92)';
  ctx.beginPath();
  ctx.moveTo(0, H);
  ctx.lineTo(0, H * 0.78);
  ctx.quadraticCurveTo(W * 0.5, H * 0.68, W, H * 0.78);
  ctx.lineTo(W, H);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#e8d3a8';
  ctx.beginPath();
  ctx.moveTo(W * 0.44, H * 0.76);
  ctx.quadraticCurveTo(W * 0.5, H * 0.6, W * 0.56, H * 0.76);
  ctx.closePath(); ctx.fill();
  if (flight.throttle > 0.03) {
    ctx.strokeStyle = 'rgba(30,28,26,0.22)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.ellipse(W / 2, H * 0.64, 118, 26, Math.sin(time * 40) * 0.05, Math.PI * 1.08, Math.PI * 1.92);
    ctx.stroke();
  }
  drawGauge(ctx, W * 0.3, H * 0.87, 52, flight.speed / 118, 'KT', Math.round(flight.speed * 1.94));
  drawGauge(ctx, W * 0.7, H * 0.87, 52, clamp(flight.y / 900, 0, 1), 'ALT', Math.round(flight.y * 3.28));
  drawHorizon(ctx, W * 0.5, H * 0.87, 56, flight);
}

function drawGauge(ctx, x, y, r, frac, label, value) {
  ctx.fillStyle = '#141a24';
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#c9a86f'; ctx.lineWidth = 3; ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    ctx.strokeStyle = '#e8e4d4'; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * (r - 9), y + Math.sin(a) * (r - 9));
    ctx.lineTo(x + Math.cos(a) * (r - 3), y + Math.sin(a) * (r - 3));
    ctx.stroke();
  }
  const a = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
  ctx.strokeStyle = '#ffb454'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(x, y);
  ctx.lineTo(x + Math.cos(a) * (r - 12), y + Math.sin(a) * (r - 12)); ctx.stroke();
  ctx.fillStyle = '#f4ead2';
  ctx.font = 'bold 15px Trebuchet MS, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(String(value), x, y + r * 0.52);
  ctx.font = '11px Trebuchet MS, sans-serif';
  ctx.fillText(label, x, y + r * 0.52 + 15);
}

function drawHorizon(ctx, x, y, r, flight) {
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip();
  ctx.translate(x, y);
  ctx.rotate(-flight.bank);
  const pitchPx = flight.pitch * r * 1.5;
  ctx.fillStyle = '#5d94c4';
  ctx.fillRect(-r * 1.5, -r * 1.5 + pitchPx, r * 3, r * 1.5);
  ctx.fillStyle = '#8a6b46';
  ctx.fillRect(-r * 1.5, pitchPx, r * 3, r * 1.5);
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-r * 1.5, pitchPx); ctx.lineTo(r * 1.5, pitchPx); ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = '#c9a86f'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = '#ffb454'; ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(x - 26, y); ctx.lineTo(x - 8, y); ctx.lineTo(x, y + 7); ctx.lineTo(x + 8, y); ctx.lineTo(x + 26, y);
  ctx.stroke();
}

function tape(ctx, x, y, w, h, value, step, format, label) {
  ctx.fillStyle = 'rgba(16,22,35,0.66)';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = 'rgba(244,234,210,0.4)';
  ctx.strokeRect(x, y, w, h);
  ctx.fillStyle = '#f4ead2';
  ctx.font = 'bold 13px Trebuchet MS, sans-serif';
  ctx.textAlign = 'center';
  const mid = y + h / 2;
  const base = Math.round(value / step) * step;
  for (let k = -4; k <= 4; k++) {
    const v = base + k * step;
    const yy = mid - (v - value) * (h / (step * 7));
    if (yy < y + 12 || yy > y + h - 6) continue;
    ctx.globalAlpha = k === 0 ? 1 : 0.65;
    ctx.fillText(format(v), x + w / 2, yy + 4);
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#ffb454';
  ctx.beginPath();
  ctx.moveTo(x + w, mid - 8); ctx.lineTo(x + w + 10, mid); ctx.lineTo(x + w, mid + 8);
  ctx.closePath(); ctx.fill();
  ctx.font = '11px Trebuchet MS, sans-serif';
  ctx.fillText(label, x + w / 2, y - 6);
}

function bar(ctx, x, y, w, label, frac, color) {
  ctx.fillStyle = 'rgba(16,22,35,0.66)';
  ctx.fillRect(x, y, w, 17);
  ctx.fillStyle = color;
  ctx.fillRect(x + 2, y + 2, (w - 4) * clamp(frac, 0, 1), 13);
  ctx.fillStyle = '#f4ead2';
  ctx.font = 'bold 11px Trebuchet MS, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`${label} ${Math.round(frac * 100)}%`, x + 6, y + 13);
}

export function drawHud(ctx, W, H, flight, project, time) {
  const knots = flight.speed * 1.94;
  const feet = flight.y * 3.28;
  tape(ctx, 26, H * 0.3, 64, H * 0.4, knots, 20, (v) => (v < 0 ? '' : String(Math.round(v))), 'SPEED KT');
  tape(ctx, W - 90, H * 0.3, 64, H * 0.4, feet, 200, (v) => (v < 0 ? '' : String(Math.round(v))), 'ALT FT');

  // Compass tape across the top.
  const heading = headingDegrees(flight);
  ctx.fillStyle = 'rgba(16,22,35,0.66)';
  ctx.fillRect(W / 2 - 230, 18, 460, 38);
  ctx.strokeStyle = 'rgba(244,234,210,0.4)';
  ctx.strokeRect(W / 2 - 230, 18, 460, 38);
  ctx.textAlign = 'center';
  const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  for (let d = -60; d <= 60; d += 15) {
    const bearing = ((Math.round((heading + d) / 15) * 15) % 360 + 360) % 360;
    const offset = ((bearing - heading + 540) % 360) - 180;
    const x = W / 2 + offset * 3.6;
    if (x < W / 2 - 222 || x > W / 2 + 222) continue;
    ctx.fillStyle = names[bearing] ? '#ffd98a' : '#cfd8e2';
    ctx.font = names[bearing] ? 'bold 17px Trebuchet MS, sans-serif' : '12px Trebuchet MS, sans-serif';
    ctx.fillText(names[bearing] || String(bearing).padStart(3, '0'), x, 43);
  }
  ctx.fillStyle = '#ffb454';
  ctx.beginPath();
  ctx.moveTo(W / 2 - 8, 58); ctx.lineTo(W / 2 + 8, 58); ctx.lineTo(W / 2, 68);
  ctx.closePath(); ctx.fill();
  ctx.font = 'bold 15px Trebuchet MS, sans-serif';
  ctx.fillText(`${String(Math.round(heading)).padStart(3, '0')}°`, W / 2, 86);

  // Mission card, top right.
  ctx.fillStyle = 'rgba(16,22,35,0.66)';
  ctx.fillRect(W - 252, 18, 226, 86);
  ctx.strokeStyle = 'rgba(244,234,210,0.4)';
  ctx.strokeRect(W - 252, 18, 226, 86);
  ctx.fillStyle = '#ffb454';
  ctx.font = 'bold 16px Trebuchet MS, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('EMBERWING COURIER', W - 238, 42);
  ctx.fillStyle = '#f4ead2';
  ctx.font = '15px Trebuchet MS, sans-serif';
  const mins = Math.floor(flight.time / 60);
  const secs = Math.floor(flight.time % 60).toString().padStart(2, '0');
  ctx.fillText(`Rings ${flight.ringsHit} / ${RINGS.length}    Score ${Math.round(flight.score)}`, W - 238, 66);
  ctx.fillText(`Time ${mins}:${secs}    ${flight.ringIndex >= RINGS.length ? 'Land on the strip' : 'Next ring lit amber'}`, W - 238, 88);

  // Throttle, fuel and hull, bottom left.
  bar(ctx, 26, H - 92, 190, 'THR', flight.throttle, '#ffb454');
  bar(ctx, 26, H - 68, 190, 'FUEL', flight.fuel / 100, flight.fuel < 22 ? '#e05252' : '#7fc46a');
  bar(ctx, 26, H - 44, 190, 'HULL', flight.hull / 100, flight.hull < 35 ? '#e05252' : '#6ab0c4');

  // Objective marker for the next ring, or the strip once rings are done.
  const target = RINGS[flight.ringIndex] || { x: RUNWAY.x, y: 40, z: 0 };
  const tp = project(target.x, target.y, target.z);
  const dist = Math.round(Math.hypot(flight.x - target.x, flight.y - target.y, flight.z - target.z));
  if (tp && tp.x > -60 && tp.x < W + 60 && tp.y > -60 && tp.y < H + 60) {
    const pulse = 1 + Math.sin(time * 5) * 0.15;
    ctx.strokeStyle = '#ffb454';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(tp.x, tp.y - 17 * pulse);
    ctx.lineTo(tp.x + 17 * pulse, tp.y);
    ctx.lineTo(tp.x, tp.y + 17 * pulse);
    ctx.lineTo(tp.x - 17 * pulse, tp.y);
    ctx.closePath(); ctx.stroke();
    ctx.fillStyle = '#ffe2ae';
    ctx.font = 'bold 14px Trebuchet MS, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${dist} m`, tp.x, tp.y - 26 * pulse);
  }

  if (flight.messageTime > 0 && flight.message) {
    ctx.font = 'bold 21px Trebuchet MS, sans-serif';
    const w = ctx.measureText(flight.message).width + 44;
    ctx.fillStyle = 'rgba(16,22,35,0.72)';
    ctx.fillRect(W / 2 - w / 2, H * 0.735, w, 40);
    ctx.fillStyle = '#ffe2ae';
    ctx.textAlign = 'center';
    ctx.fillText(flight.message, W / 2, H * 0.735 + 27);
  }
  if (flight.airborne && flight.speed < 27) {
    ctx.fillStyle = Math.sin(time * 9) > 0 ? '#e05252' : '#ffb0a0';
    ctx.font = 'bold 26px Trebuchet MS, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('STALL', W / 2, H * 0.3);
  }
}

export function drawScene(ctx, W, H, flight, mode, time) {
  const cam = makeCamera(flight, mode);
  const project = projector(cam, W, H);
  ctx.save();
  if (flight.shake > 0) {
    ctx.translate((Math.random() - 0.5) * flight.shake * 14, (Math.random() - 0.5) * flight.shake * 14);
  }
  drawSky(ctx, W, H, flight, cam);
  drawTerrain(ctx, W, H, flight, cam, project);
  drawRunway(ctx, flight, project);
  drawTreesAndClouds(ctx, flight, project);
  drawRings(ctx, flight, project, time);
  if (mode === 'cockpit') drawCockpit(ctx, W, H, flight, time);
  else drawPlaneChase(ctx, W, H, flight, time);
  ctx.restore();
  drawHud(ctx, W, H, flight, project, time);
  return project;
}
