// Ember Vale: the deterministic valley the courier flies over.
// Everything here is a pure function of world coordinates (metres, x east, z north),
// so the terrain, trees and clouds are identical on every load and in every screenshot.

export const RUNWAY = {
  // A grass strip running north from the origin, flattened into the valley floor.
  x: 0, z0: -420, z1: 420, halfWidth: 26, elevation: 6,
};

export const RINGS = [
  { x: 0,    y: 150, z: 900,  r: 34 },
  { x: 420,  y: 210, z: 1500, r: 32 },
  { x: 980,  y: 300, z: 1750, r: 30 },
  { x: 1350, y: 380, z: 1150, r: 30 },
  { x: 1250, y: 300, z: 350,  r: 28 },
  { x: 700,  y: 220, z: -250, r: 28 },
  { x: 60,   y: 170, z: -750, r: 30 },
  { x: -520, y: 240, z: -350, r: 30 },
  { x: -760, y: 320, z: 450,  r: 30 },
  { x: -430, y: 210, z: 1150, r: 32 },
];

function ridge(x, z) {
  // Long mountain spine along the west and east rims of the valley.
  const west = Math.max(0, (-x - 1150) / 1000);
  const east = Math.max(0, (x - 1850) / 1000);
  const rim = Math.max(west, east);
  return rim * rim * 540;
}

export function terrainHeight(x, z) {
  let h = 26
    + 34 * Math.sin(x * 0.0016 + 1.7) * Math.cos(z * 0.0013 - 0.6)
    + 18 * Math.sin(x * 0.0042 - z * 0.0028)
    + 7 * Math.sin(x * 0.013 + z * 0.009)
    + ridge(x, z)
    + 90 * Math.max(0, Math.sin(z * 0.00055 + 2.2)) ** 3;
  // Carve the river channel that winds down the middle of the vale.
  const riverX = 260 * Math.sin(z * 0.0009) - 240;
  const riverDist = Math.abs(x - riverX);
  if (riverDist < 130) h = Math.min(h, 2 + riverDist * 0.09);
  // Flatten the airfield around the strip so landings are fair.
  const padX = Math.abs(x - RUNWAY.x);
  const padZ = Math.max(RUNWAY.z0 - 180 - z, z - (RUNWAY.z1 + 180), 0);
  const padDist = Math.hypot(Math.max(0, padX - 120), padZ);
  if (padDist < 260) {
    const t = padDist / 260;
    h = RUNWAY.elevation * (1 - t) + h * t;
  }
  // Keep the southern approach corridor low and forgiving.
  if (z < RUNWAY.z0 && z > -1800 && Math.abs(x) < 300) {
    const t = Math.min(1, Math.abs(x) / 300);
    h = Math.min(h, 12 + t * 60);
  }
  return h;
}

export function riverCenterX(z) {
  return 260 * Math.sin(z * 0.0009) - 240;
}

const PALETTE = [
  // [maxHeight, rgb] lowland to snowcap, late-afternoon vale colours.
  [4,   [64, 116, 140]],   // river shallows
  [16,  [96, 140, 84]],    // wet meadow
  [44,  [112, 158, 82]],   // pasture
  [90,  [86, 132, 74]],    // pine slopes
  [170, [104, 116, 78]],   // dry hillside
  [300, [128, 112, 92]],   // rock
  [520, [150, 142, 138]],  // high rock
  [1e9, [238, 240, 244]],  // snow
];

export function terrainColor(x, z, h, slope) {
  let rgb = PALETTE[PALETTE.length - 1][1];
  for (const [limit, c] of PALETTE) {
    if (h <= limit) { rgb = c; break; }
  }
  // Checkerboard fields near the strip, like farmland seen from altitude.
  if (h > 4 && h < 60 && Math.abs(x) < 900 && Math.abs(z) < 1400) {
    const cell = Math.floor(x / 180) + Math.floor(z / 180);
    if (cell % 2 === 0) rgb = [rgb[0] + 16, rgb[1] + 14, rgb[2] - 6];
  }
  if (slope > 0.85 && h > 60) rgb = [132, 118, 104];
  return rgb;
}

// Deterministic scatter: a hash of the cell decides trees and farmsteads.
export function cellHash(cx, cz) {
  let n = (cx * 374761393 + cz * 668265263) | 0;
  n = (n ^ (n >> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >> 16)) >>> 0) / 4294967295;
}

export function treesNear(x, z, radius) {
  const cell = 90;
  const out = [];
  const cx0 = Math.floor((x - radius) / cell), cx1 = Math.floor((x + radius) / cell);
  const cz0 = Math.floor((z - radius) / cell), cz1 = Math.floor((z + radius) / cell);
  for (let cx = cx0; cx <= cx1; cx++) {
    for (let cz = cz0; cz <= cz1; cz++) {
      const h1 = cellHash(cx, cz);
      if (h1 < 0.45) continue;
      const tx = cx * cell + cellHash(cx + 91, cz) * cell;
      const tz = cz * cell + cellHash(cx, cz + 57) * cell;
      const th = terrainHeight(tx, tz);
      if (th < 8 || th > 210) continue;
      if (Math.abs(tx) < 170 && tz > RUNWAY.z0 - 260 && tz < RUNWAY.z1 + 260) continue;
      out.push({ x: tx, z: tz, y: th, s: 0.8 + h1 * 0.9 });
    }
  }
  return out;
}

export function cloudsNear(x, z) {
  const cell = 700;
  const out = [];
  for (let cx = Math.floor(x / cell) - 3; cx <= Math.floor(x / cell) + 3; cx++) {
    for (let cz = Math.floor(z / cell) - 3; cz <= Math.floor(z / cell) + 3; cz++) {
      const h = cellHash(cx * 3 + 11, cz * 5 - 7);
      if (h < 0.35) continue;
      out.push({
        x: cx * cell + h * 420,
        z: cz * cell + cellHash(cz, cx) * 420,
        y: 520 + h * 260,
        s: 130 + h * 170,
      });
    }
  }
  return out;
}
