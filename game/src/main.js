// Sunset Ridge Rush — entry point: game loop, race state machine
// (title -> countdown -> racing -> finished) and the staged states the
// screenshots are taken from (?shot=start|play|chase|finish).
import { Track } from './track.js';
import { Car, rankCars } from './cars.js';
import { Input } from './input.js';
import { Renderer, fmtTime } from './render.js';
import { AudioEngine } from './audio.js';
import { CARS, TOTAL_LAPS, COUNTDOWN_MS, VIEW_W, VIEW_H } from './config.js';

const canvas = document.getElementById('game');
const track = new Track();
const renderer = new Renderer(canvas, track);
const input = new Input();
const audio = new AudioEngine();

const params = new URLSearchParams(location.search);
const shotMode = params.get('shot');
const autoDrive = params.get('auto') === '1'; // autopilot: proves the loop is winnable
const seed = Number(params.get('seed') || '7');

let cars = [];
let player = null;
let phase = 'title';        // title | countdown | racing | finished
let countdownMs = COUNTDOWN_MS;
let raceTime = 0;
let position = 1;
let results = null;
let lastBeep = 4;
let finishedAt = 0;

function buildGrid() {
  cars = CARS.map((def, i) => new Car(def, track, i));
  player = cars[0];
  for (const car of cars) car._prevSample = car.sample;
  position = 1;
  raceTime = 0;
  results = null;
  renderer.marks = [];
  renderer.smoke = [];
}

function startCountdown() {
  phase = 'countdown';
  countdownMs = COUNTDOWN_MS;
  lastBeep = 4;
  audio.ensure();
}

function startRace() {
  phase = 'racing';
  raceTime = 0;
  for (const car of cars) { car.lapStart = 0; car._prevSample = car.sample; }
  audio.countBeep(true);
}

function finishRace() {
  phase = 'finished';
  finishedAt = raceTime;
  const order = rankCars(cars);
  const pos = order.indexOf(player) + 1;
  const standings = order.map((car) => ({
    name: car.name,
    you: car.isPlayer,
    time: car.finished && car.finishTime !== null ? fmtTime(car.finishTime) : fmtTime(car.finishTime ?? raceTime),
  }));
  results = {
    title: pos === 1 ? 'YOU WIN!' : pos === 2 ? 'SO CLOSE — P2!' : 'RACE COMPLETE',
    position: pos,
    total: cars.length,
    totalTime: player.finishTime ?? raceTime,
    bestLap: player.bestLap,
    standings,
  };
  audio.fanfare();
  audio.setEngine(0, false);
}

// ---- staged screenshot states (deterministic, frozen frames) ----
function stageShot(mode) {
  buildGrid();
  if (mode === 'start') {
    phase = 'countdown';
    countdownMs = 2100; // shows "3"
    renderer.snapTo(player.x, player.y);
  } else if (mode === 'play') {
    phase = 'racing';
    raceTime = 34.2;
    cars[0].placeAt(0.42, -8, 430); cars[0].lap = 1; cars[0].lapStart = 0;
    cars[1].placeAt(0.46, 14, 445); cars[1].lap = 1;
    cars[2].placeAt(0.38, -22, 415); cars[2].lap = 1;
    cars[3].placeAt(0.31, 20, 400); cars[3].lap = 1;
    for (const c of cars) { c._prevSample = c.sample; c.totalProgress = c.sample; }
    player.bestLap = 51.83;
    position = 2;
    renderer.snapTo(player.x, player.y);
    seedSkids(0.36, 0.42);
  } else if (mode === 'chase') {
    phase = 'racing';
    raceTime = 96.7;
    cars[0].placeAt(0.612, 22, 470); cars[0].lap = 2; cars[0].lapStart = 52.1;
    cars[1].placeAt(0.648, -8, 462); cars[1].lap = 2;
    cars[2].placeAt(0.565, 18, 440); cars[2].lap = 2;
    cars[3].placeAt(0.50, -20, 425); cars[3].lap = 2;
    for (const c of cars) { c._prevSample = c.sample; c.totalProgress = track.count + c.sample; }
    player.bestLap = 51.83;
    player.drifting = true; player.skid = 0.8;
    position = 2;
    renderer.snapTo(player.x, player.y);
    seedSkids(0.58, 0.635);
  } else if (mode === 'finish') {
    phase = 'finished';
    raceTime = 167.31;
    player.bestLap = 51.83;
    player.finished = true;
    player.finishTime = 167.31;
    player.lap = 3;
    position = 2;
    results = {
      title: 'SO CLOSE — P2!',
      position: 2,
      total: 4,
      totalTime: 167.31,
      bestLap: 51.83,
      standings: [
        { name: 'KAI', you: false, time: '2:45.90' },
        { name: 'YOU', you: true, time: '2:47.31' },
        { name: 'MIRA', you: false, time: '2:52.04' },
        { name: 'DARIO', you: false, time: '2:58.77' },
      ],
    };
    cars[0].placeAt(0.982, 18, 0); cars[0].lap = 3;
    cars[1].placeAt(0.998, -22, 0); cars[1].lap = 3;
    cars[2].placeAt(0.94, -20, 0); cars[2].lap = 3;
    cars[3].placeAt(0.90, 22, 0); cars[3].lap = 3;
    renderer.snapTo(player.x, player.y);
  }
  window.__shotReady = true;
}

// A few pre-baked skid marks behind the cars so the staged play shots
// already show the drift that a live race leaves behind.
function seedSkids(fromFrac, toFrac) {
  let s = 987 + seed;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const steps = 26;
  for (let i = 0; i < steps; i++) {
    const f = fromFrac + ((toFrac - fromFrac) * i) / steps;
    const idx = Math.floor(f * track.count) % track.count;
    const spot = track.pointAt(idx, 0, (rnd() - 0.5) * 30);
    renderer.marks.push({ x: spot.x, y: spot.y, angle: spot.angle, life: 0.5 + rnd() * 0.5 });
  }
}

// Autopilot: steers the player car at the racing line and lifts off for
// tight bends. Used by ?auto=1 playtests to prove a full lap is winnable.
function autoInput() {
  const look = 26 + Math.floor(Math.abs(player.speed) / 14);
  const target = track.pointAt(player.sample, look, 0);
  const want = Math.atan2(target.y - player.y, target.x - player.x);
  let diff = want - player.angle;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  let maxCurve = 0;
  for (let k = 8; k < look; k += 4) {
    const c = track.curve[(player.sample + k) % track.count];
    if (c > maxCurve) maxCurve = c;
  }
  const braking = maxCurve > 0.055 && Math.abs(player.speed) > 300;
  return {
    up: !braking,
    down: braking,
    left: diff < -0.04,
    right: diff > 0.04,
  };
}

function update(dt) {
  if (input.wasPressed('KeyR')) { buildGrid(); startCountdown(); return; }
  if (input.wasPressed('KeyM')) { audio.ensure(); audio.toggleMute(); }

  if (phase === 'title') {
    if (input.up || input.wasPressed('Enter') || input.wasPressed('Space') || autoDrive) {
      audio.ensure();
      startCountdown();
    }
    // Gentle camera drift over the start line while waiting.
    renderer.snapTo(player.x, player.y);
    return;
  }

  if (phase === 'countdown') {
    countdownMs -= dt * 1000;
    const n = Math.ceil(countdownMs / 1000);
    if (n < lastBeep && n > 0) { lastBeep = n; audio.countBeep(false); }
    if (countdownMs <= 0) startRace();
    renderer.follow(player.x, player.y);
    return;
  }

  if (phase === 'racing') {
    raceTime += dt;
    const drive = autoDrive ? autoInput() : input;
    player.updatePlayer(dt, drive, raceTime);
    for (const car of cars) {
      if (!car.isPlayer) car.updateAI(dt, raceTime, player.totalProgress);
    }
    position = rankCars(cars).indexOf(player) + 1;
    audio.setEngine(Math.abs(player.speed) / 540, true);
    // Skid marks + smoke while drifting.
    if (player.drifting && Math.abs(player.speed) > 280) {
      const bx = player.x - Math.cos(player.angle) * 18;
      const by = player.y - Math.sin(player.angle) * 18;
      renderer.addSkid(bx, by, player.angle);
      if (Math.random() < 0.5) renderer.addSmoke(bx, by);
    }
    for (const m of renderer.marks) m.life = Math.max(0, m.life - dt * 0.02);
    for (const p of renderer.smoke) { p.life -= dt * 1.4; p.r += dt * 14; }
    renderer.smoke = renderer.smoke.filter((p) => p.life > 0);
    renderer.follow(player.x, player.y);
    if (player.finished) finishRace();
    return;
  }

  if (phase === 'finished') {
    audio.setEngine(0, false);
    renderer.follow(player.x, player.y);
  }
}

function frame(t) {
  const dt = Math.min(0.05, (t - frame.last) / 1000 || 0.016);
  frame.last = t;
  if (!shotMode) update(dt);
  renderer.draw({
    cars, player, phase,
    countdown: phase === 'countdown' ? countdownMs : 0,
    raceTime, position, results,
    particles: null,
  });
  window.__raceState = {
    phase, raceTime, position,
    speed: Math.round(Math.abs(player.speed) * 0.5),
    lap: player.lap, progress: player.totalProgress,
    offTrack: player.offTrack,
  };
  input.endFrame();
  requestAnimationFrame(frame);
}
frame.last = 0;

buildGrid();
if (shotMode) {
  stageShot(shotMode);
  // Frozen staged frame: draw once now, then keep redrawing the same frame.
  renderer.draw({
    cars, player, phase,
    countdown: phase === 'countdown' ? countdownMs : 0,
    raceTime, position, results,
    particles: null,
  });
  window.__shotReady = true;
} else {
  requestAnimationFrame(frame);
}
