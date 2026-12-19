// The Aurora Vale course: a golden-hour valley running north (+z), eight glowing
// rings to thread in order, then a lit runway at the far end to land on.
// Coordinates are metres; altitude is metres above the valley floor.

import { makeRng, hash2 } from './rng.js';

export const RINGS = [
  { x: 0,    z: 900,  alt: 300, r: 46 },
  { x: -260, z: 1750, alt: 370, r: 44 },
  { x: 280,  z: 2600, alt: 290, r: 44 },
  { x: -200, z: 3500, alt: 430, r: 42 },
  { x: 320,  z: 4400, alt: 330, r: 42 },
  { x: 0,    z: 5300, alt: 470, r: 40 },
  { x: -320, z: 6150, alt: 350, r: 40 },
  { x: 140,  z: 6950, alt: 280, r: 38 },
];

export const RUNWAY = {
  x: 0, zNear: 7750, zFar: 8700, width: 64, heading: 0, // heading 0 = north
};

export const VILLAGE = { x: 520, z: 2050 };
export const SUN_AZIMUTH = -0.62; // radians from north: low sun ahead-left at spawn

// The river winds down the west side of the valley.
export function riverX(z) {
  return -620 + 260 * Math.sin(z / 950) + 90 * Math.sin(z / 317 + 1.7);
}

export function buildWorld(seed) {
  const rng = makeRng(seed * 7919 + 13);

  // Hot-air balloons drifting over the valley.
  const balloons = [];
  const balloonSpots = [
    [-430, 1250, 540], [560, 2900, 620], [-380, 4700, 580],
    [640, 5600, 660], [-520, 6600, 520], [420, 7600, 600],
  ];
  const balloonHues = [8, 210, 275, 35, 160, 330];
  balloonSpots.forEach(([x, z, alt], i) => {
    balloons.push({ x, z, alt, hue: balloonHues[i % balloonHues.length], phase: rng() * 6.28, drift: 2 + rng() * 3 });
  });

  // Village houses around VILLAGE, each with a roof colour and lit windows.
  const houses = [];
  for (let i = 0; i < 42; i++) {
    const ang = rng() * Math.PI * 2;
    const dist = 40 + Math.pow(rng(), 0.6) * 330;
    houses.push({
      x: VILLAGE.x + Math.cos(ang) * dist,
      z: VILLAGE.z + Math.sin(ang) * dist * 0.8,
      w: 26 + rng() * 30,
      d: 24 + rng() * 26,
      h: 16 + rng() * 26,
      roof: [0, 1, 2][Math.floor(rng() * 3)],
      lit: 0.45 + rng() * 0.55,
      seed: Math.floor(rng() * 1e6),
    });
  }
  // A church tower as the village landmark.
  houses.push({ x: VILLAGE.x - 30, z: VILLAGE.z + 60, w: 30, d: 30, h: 95, roof: 3, lit: 0.9, seed: 777 });

  // Clouds: screen-parallax puffs, regenerated per seed.
  const clouds = [];
  for (let i = 0; i < 46; i++) {
    clouds.push({
      az: rng() * Math.PI * 2,
      el: 0.05 + Math.pow(rng(), 1.6) * 0.62,
      scale: 0.6 + rng() * 1.7,
      warm: rng(),
      puffs: 4 + Math.floor(rng() * 4),
      seed: Math.floor(rng() * 1e6),
    });
  }

  // Distant ridge silhouettes: three parallax layers of peaks around the compass.
  const ridges = [];
  const ridgeSpecs = [
    { peaks: 90, base: 0.055, amp: 0.16, snow: 0.62 },
    { peaks: 70, base: 0.03, amp: 0.115, snow: 0.7 },
    { peaks: 54, base: 0.012, amp: 0.075, snow: 0.85 },
  ];
  for (const spec of ridgeSpecs) {
    const heights = [];
    let h = 0.5;
    for (let i = 0; i < spec.peaks; i++) {
      h += (rng() - 0.5) * 0.55;
      h = Math.max(0.12, Math.min(1, h));
      heights.push(h);
    }
    ridges.push({ ...spec, heights });
  }

  return { balloons, houses, clouds, ridges, seed };
}

// Pine trees live on a hashed grid so the forest is endless and stable:
// each 90 m cell may hold a tree unless it is in the river, village or runway.
export function treesNear(px, pz, seed) {
  const trees = [];
  const cell = 90;
  const cx = Math.floor(px / cell), cz = Math.floor(pz / cell);
  const R = 17;
  for (let gx = cx - R; gx <= cx + R; gx++) {
    for (let gz = cz - R; gz <= cz + R; gz++) {
      const h = hash2(gx, gz, seed + 41);
      if (h > 0.42) continue;
      const x = gx * cell + hash2(gx, gz, seed + 42) * cell;
      const z = gz * cell + hash2(gx, gz, seed + 43) * cell;
      if (Math.abs(x - riverX(z)) < 85) continue;
      if (Math.hypot(x - VILLAGE.x, z - VILLAGE.z) < 400) continue;
      if (Math.abs(x - RUNWAY.x) < 170 && z > RUNWAY.zNear - 700 && z < RUNWAY.zFar + 250) continue;
      trees.push({ x, z, s: 0.75 + hash2(gx, gz, seed + 44) * 0.9, tone: hash2(gx, gz, seed + 45) });
    }
  }
  return trees;
}

// Patchwork field colour for a world cell: greens, wheat golds, ploughed browns,
// all warmed by the low sun.
const FIELD_PALETTE = [
  '#5d8f3e', '#6fa34a', '#7fae4e', '#4e7f38', '#8fae4a',
  '#c9a44e', '#d9b45e', '#b98d42', '#7a5c34', '#679a52',
];
export function fieldColor(cx, cz, seed) {
  const h = hash2(cx, cz, seed + 7);
  return FIELD_PALETTE[Math.floor(h * FIELD_PALETTE.length) % FIELD_PALETTE.length];
}
