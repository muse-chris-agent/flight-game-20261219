// Aurora Vale — Ring Runner: game state, flight model, input and staging.
// Fly the eight rings in order over a sunset valley, then land on runway 36.

import { clamp, lerp, angDiff } from './rng.js';
import { RINGS, RUNWAY, buildWorld } from './world.js';
import { render } from './render.js';
import { FlightAudio } from './audio.js';

const W = 1280, H = 720;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const seed = Number.parseInt(params.get('seed') || '7', 10) || 7;
const shot = params.get('shot');
const world = buildWorld(seed);
const audio = new FlightAudio();

function fitCanvas() {
  const scale = Math.min(innerWidth / W, innerHeight / H);
  canvas.style.width = `${Math.floor(W * scale)}px`;
  canvas.style.height = `${Math.floor(H * scale)}px`;
}
addEventListener('resize', fitCanvas);
fitCanvas();

function freshState() {
  return {
    seed,
    mode: 'title', // title | flying | paused | crashed | finished
    view: 'chase',
    plane: { x: 0, z: -250, alt: 310, heading: 0, pitch: 0.02, roll: 0, speed: 68, throttle: 0.68 },
    vs: 0,
    score: 0,
    ringsCleared: 0,
    nextRing: 0,
    missedRings: new Set(),
    streak: 0,
    bestStreak: 0,
    elapsed: 0,
    fuel: 100,
    boost: 1,
    boosting: false,
    stall: false,
    message: null,
    particles: [],
    grade: null,
    endNote: '',
    muted: false,
    best: loadBest(),
    autopilot: null,
    stallBeepAt: 0,
  };
}

function loadBest() {
  try { return Number(localStorage.getItem('aurora-vale-best') || 0) || 0; } catch { return 0; }
}
function saveBest(v) {
  try { localStorage.setItem('aurora-vale-best', String(v)); } catch { /* offline/private mode */ }
}

let s = freshState();

function startFlight() {
  const best = s.best;
  s = freshState();
  s.best = best;
  s.mode = 'flying';
  s.message = { text: 'CLEAR THE GOLD RING!', sub: 'Mouse or arrow keys to steer · W/S throttle · Space boost', until: now() + 3.4, color: '#ffe2ae' };
  audio.ensure();
  audio.click();
}

function now() { return performance.now() / 1000; }

// ---- Screenshot staging: photogenic, deterministic, HUD live -----------------
function stageShot(name) {
  s.mode = 'flying';
  const P = s.plane;
  if (name === 'chase') {
    // Banking toward ring 3 with the village and river in frame.
    Object.assign(P, { x: 70, z: 2090, alt: 256, heading: 0.4, pitch: 0.03, roll: 0.26, speed: 74, throttle: 0.74 }); // ring 3 above the nose
    Object.assign(s, { nextRing: 2, ringsCleared: 2, score: 2650, streak: 2, bestStreak: 2, elapsed: 74, fuel: 84 });
    s.autopilot = { heading: 0.4, pitch: 0.03, roll: 0.26, throttle: 0.74 }; // hold the pose
  } else if (name === 'cockpit') {
    // On final for runway 36, approach lights sequenced ahead.
    Object.assign(P, { x: 6, z: 7080, alt: 128, heading: 0.01, pitch: -0.055, roll: 0.03, speed: 47, throttle: 0.4 });
    Object.assign(s, { nextRing: 8, ringsCleared: 8, score: 10250, streak: 4, bestStreak: 5, elapsed: 186, fuel: 46 });
    s.view = 'cockpit';
    s.autopilot = { heading: 0.01, pitch: -0.055, roll: 0.03, throttle: 0.4 };
  } else if (name === 'bank') {
    // Hard bank into the sunset, balloon ahead, boost lit.
    Object.assign(P, { x: -150, z: 4020, alt: 540, heading: -0.6, pitch: 0.07, roll: -0.8, speed: 88, throttle: 0.92 }); // into the sun
    Object.assign(s, { nextRing: 5, ringsCleared: 5, score: 6450, streak: 3, bestStreak: 3, elapsed: 121, fuel: 63, boost: 0.72 });
    s.boosting = true;
    s.autopilot = { heading: -0.6, pitch: 0.07, roll: -0.8, throttle: 0.92, boost: true };
  } else if (name === 'landing') {
    // Low over the approach lights, threshold and tower ahead.
    Object.assign(P, { x: -4, z: 7360, alt: 84, heading: 0.015, pitch: -0.04, roll: -0.05, speed: 45, throttle: 0.34 }); // short final
    Object.assign(s, { nextRing: 8, ringsCleared: 8, score: 10800, streak: 5, bestStreak: 5, elapsed: 198, fuel: 39 });
    s.autopilot = { heading: 0.015, pitch: -0.04, roll: -0.05, throttle: 0.34 }; // hold final
  } else {
    return false;
  }
  // Pre-fill a contrail so the first frames already read as motion.
  for (let i = 0; i < 42; i++) spawnParticle(i * 0.045);
  return true;
}

// ---- Input -------------------------------------------------------------------
const keys = new Set();
const mouse = { x: 0, y: 0, active: false, lastMove: 0 };

addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  keys.add(k);
  audio.ensure();
  if (k === 'enter' && s.mode === 'title') startFlight();
  else if (k === 'r' && s.mode !== 'title') startFlight();
  else if ((k === 'p' || k === 'escape')) {
    if (s.mode === 'flying') s.mode = 'paused';
    else if (s.mode === 'paused') s.mode = 'flying';
  } else if (k === 'v' && (s.mode === 'flying' || s.mode === 'paused')) {
    s.view = s.view === 'chase' ? 'cockpit' : 'chase';
    audio.click();
  } else if (k === 'm') {
    s.muted = audio.toggleMute();
  }
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

canvas.addEventListener('pointermove', (e) => {
  const rect = canvas.getBoundingClientRect();
  mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  mouse.y = ((e.clientY - rect.top) / rect.height) * 2 - 1;
  mouse.active = true;
  mouse.lastMove = now();
});
canvas.addEventListener('pointerdown', () => {
  audio.ensure();
  if (s.mode === 'title' || s.mode === 'crashed' || s.mode === 'finished') startFlight();
});

// ---- Particles ---------------------------------------------------------------
function spawnParticle(age = 0) {
  const p = s.plane;
  const side = Math.random() < 0.5 ? -1 : 1;
  const px = p.x + Math.cos(p.heading) * side * 11 - Math.sin(p.heading) * age * p.speed;
  const pz = p.z - Math.sin(p.heading) * side * 11 - Math.cos(p.heading) * age * p.speed;
  s.particles.push({
    x: px, z: pz, alt: p.alt - age * 2.2,
    size: 1.1 + age * 5.5,
    life: 1 - age * 0.85,
    color: s.boosting ? 'rgba(255,170,90,A)' : 'rgba(255,244,230,A)',
  });
  if (s.particles.length > 260) s.particles.splice(0, s.particles.length - 260);
}

// ---- Flight model ------------------------------------------------------------
function step(dt, t) {
  const p = s.plane;
  if (s.mode === 'title') {
    // Gentle demo circuit behind the title card.
    p.heading = Math.sin(t * 0.07) * 0.34;
    p.roll = Math.cos(t * 0.07) * 0.3;
    p.pitch = Math.sin(t * 0.11) * 0.05;
    p.x += Math.sin(p.heading) * p.speed * dt;
    p.z += Math.cos(p.heading) * p.speed * dt;
    if (p.z > 5200) { p.z = -250; p.x = 0; }
    p.alt = 310 + Math.sin(t * 0.13) * 26;
    s.vs = Math.cos(t * 0.13) * 3.4;
    updateParticles(dt);
    return;
  }
  if (s.mode !== 'flying') { updateParticles(dt); return; }

  s.elapsed += dt;
  let rollTarget = 0, pitchTarget = 0;
  if (s.autopilot) {
    rollTarget = s.autopilot.roll;
    pitchTarget = s.autopilot.pitch;
    p.throttle = s.autopilot.throttle;
    p.heading += angDiff(s.autopilot.heading, p.heading) * Math.min(1, dt * 1.6);
    s.boosting = !!s.autopilot.boost;
  } else {
    if (keys.has('arrowleft') || keys.has('a')) rollTarget -= 0.95;
    if (keys.has('arrowright') || keys.has('d')) rollTarget += 0.95;
    if (keys.has('arrowup')) pitchTarget += 0.4;
    if (keys.has('arrowdown')) pitchTarget -= 0.42;
    const mouseFresh = mouse.active && now() - mouse.lastMove < 4;
    if (mouseFresh && rollTarget === 0 && pitchTarget === 0) {
      rollTarget = clamp(mouse.x * 1.25, -1.05, 1.05);
      pitchTarget = clamp(-mouse.y * 0.55, -0.45, 0.42);
    }
    if (keys.has('w') || keys.has('shift')) p.throttle = clamp(p.throttle + dt * 0.55, 0, 1);
    if (keys.has('s') || keys.has('control')) p.throttle = clamp(p.throttle - dt * 0.55, 0, 1);
    s.boosting = keys.has(' ') && s.boost > 0.01;
  }

  p.roll += clamp(rollTarget - p.roll, -dt * 2.4, dt * 2.4);
  p.pitch += clamp(pitchTarget - p.pitch, -dt * 1.7, dt * 1.7);

  // Stall: too slow and the nose drops, lift fades.
  s.stall = p.speed < 35 && p.alt > 12;
  if (s.stall) {
    p.pitch = Math.max(-0.5, p.pitch - dt * 0.85);
    if (t > s.stallBeepAt) { audio.stallBeep(); s.stallBeepAt = t + 0.55; }
  }

  if (!s.autopilot) {
    const turnRate = clamp(Math.tan(p.roll) * 9.81 / Math.max(30, p.speed), -0.85, 0.85);
    p.heading += turnRate * dt;
  }

  // Airspeed chases a throttle/pitch equilibrium; boost adds a surge.
  const targetSpeed = 24 + p.throttle * 80 + (s.boosting ? 27 : 0) - p.pitch * 58;
  p.speed += clamp(targetSpeed - p.speed, -dt * 16, dt * 11);
  p.speed = clamp(p.speed, 16, 145);

  if (s.boosting) s.boost = clamp(s.boost - dt * 0.3, 0, 1);
  else s.boost = clamp(s.boost + dt * 0.075, 0, 1);

  s.fuel = clamp(s.fuel - dt * (0.32 + p.throttle * 0.62), 0, 100);
  if (s.fuel <= 0) p.throttle = Math.min(p.throttle, 0.1);

  const sink = s.stall ? (35 - p.speed) * 0.55 : 0;
  s.vs = Math.sin(p.pitch) * p.speed - sink;
  p.alt += s.vs * dt;
  if (p.alt > 980) { p.alt = 980; p.pitch = Math.min(p.pitch, 0); }
  const groundSpeed = Math.cos(p.pitch) * p.speed;
  p.x += Math.sin(p.heading) * groundSpeed * dt;
  p.z += Math.cos(p.heading) * groundSpeed * dt;

  spawnParticle();
  if (s.boosting) spawnParticle();
  updateParticles(dt);
  checkRings(t);
  checkGround(t);
  audio.update(p.throttle, p.speed, true);
}

function updateParticles(dt) {
  for (const pt of s.particles) {
    pt.life -= dt * 0.8;
    pt.size += dt * 4.6;
    pt.alt -= dt * 1.6;
  }
  s.particles = s.particles.filter((pt) => pt.life > 0);
}

function checkRings(t) {
  if (s.nextRing >= RINGS.length || s.autopilot) return;
  const ring = RINGS[s.nextRing];
  const p = s.plane;
  const dist = Math.hypot(ring.x - p.x, ring.z - p.z, ring.alt - p.alt);
  if (dist < ring.r * 0.95) {
    const centreBonus = Math.round((1 - dist / ring.r) * 500);
    s.streak += 1;
    s.bestStreak = Math.max(s.bestStreak, s.streak);
    const gained = 1000 + (s.streak - 1) * 150 + centreBonus;
    s.score += gained;
    s.ringsCleared += 1;
    s.nextRing += 1;
    audio.ringChime(s.streak);
    s.message = s.nextRing >= RINGS.length
      ? { text: 'ALL RINGS CLEAR!', sub: `+${gained.toLocaleString('en-US')} · now land on runway 36`, until: t + 3, color: '#9dffc8' }
      : { text: `RING ${s.nextRing} CLEAR  +${gained.toLocaleString('en-US')}`, sub: centreBonus > 320 ? 'Dead centre — beautiful flying!' : `Streak ×${s.streak}`, until: t + 2.4, color: '#ffe2ae' };
    return;
  }
  // Missed: well past the ring plane without threading it.
  if (p.z > ring.z + 170 && Math.cos(p.heading) > -0.2) {
    s.missedRings.add(s.nextRing);
    s.streak = 0;
    s.nextRing += 1;
    audio.miss();
    s.message = {
      text: 'RING MISSED',
      sub: s.nextRing >= RINGS.length ? 'Head for runway 36 and land it' : 'Streak lost — next ring is gold',
      until: t + 2.4, color: '#ff9a80',
    };
  }
}

function checkGround(t) {
  const p = s.plane;
  if (p.alt > 2.5 || s.autopilot) return;
  const onRunway = Math.abs(p.x - RUNWAY.x) < RUNWAY.width / 2
    && p.z > RUNWAY.zNear && p.z < RUNWAY.zFar;
  const aligned = Math.abs(angDiff(p.heading, RUNWAY.heading)) < 0.38;
  if (onRunway && aligned && p.speed < 60 && s.vs > -10) {
    const centre = 1 - Math.abs(p.x - RUNWAY.x) / (RUNWAY.width / 2);
    const softness = clamp(1 - Math.abs(s.vs) / 10, 0, 1);
    const landingBonus = Math.round(600 + centre * 500 + softness * 500);
    const timeBonus = Math.max(0, Math.round((260 - s.elapsed) * 8));
    s.score += landingBonus + timeBonus;
    s.endNote = s.vs > -2.2 ? `Greased it (+${landingBonus})` : s.vs > -5.5 ? `Firm arrival (+${landingBonus})` : `Heavy landing (+${landingBonus})`;
    s.grade = s.score >= 13000 ? 'S' : s.score >= 11000 ? 'A' : s.score >= 9000 ? 'B' : s.score >= 6500 ? 'C' : 'D';
    s.mode = 'finished';
    audio.fanfare();
    if (s.score > s.best) { s.best = s.score; saveBest(s.best); }
  } else {
    s.endNote = onRunway
      ? (p.speed >= 60 ? 'Too fast on touchdown' : !aligned ? 'Crosswind ground-loop' : 'Slammed into the runway')
      : 'Terrain — the valley wins';
    s.mode = 'crashed';
    audio.crash();
    if (s.score > s.best) { s.best = s.score; saveBest(s.best); }
  }
  audio.update(0, 0, false);
  void t;
}

// ---- Main loop ---------------------------------------------------------------
if (shot) stageShot(shot);
let last = performance.now();
function frame(nowMs) {
  const dt = clamp((nowMs - last) / 1000, 0, 0.05);
  last = nowMs;
  step(dt, nowMs / 1000);
  render(ctx, W, H, s, world, nowMs / 1000);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
