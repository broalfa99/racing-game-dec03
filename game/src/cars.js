// Cars: arcade physics for the player, racing-line AI for the rivals.
// Every car tracks its centreline progress so laps and positions are exact.
import {
  PLAYER_ACCEL, PLAYER_BRAKE, PLAYER_REVERSE, TOP_SPEED,
  STEER_RATE, GRIP, OFFTRACK_DRAG, TOTAL_LAPS,
} from './config.js';

export class Car {
  constructor(def, track, gridSlot) {
    this.def = def;
    this.track = track;
    this.name = def.name;
    this.isPlayer = !!def.player;
    // Grid: two columns behind the start line (sample 0), staggered.
    const row = Math.floor(gridSlot / 2);
    const col = gridSlot % 2;
    const spot = track.pointAt(0, -24 - row * 22, col === 0 ? -28 : 28);
    this.x = spot.x; this.y = spot.y;
    this.angle = spot.angle;
    this.speed = 0;              // signed forward speed (units/s)
    this.vx = 0; this.vy = 0;    // velocity vector, for drift feel
    this.sample = spot.index;    // nearest centreline sample
    this.totalProgress = 0;      // laps * N + sample, monotonic while racing
    this.lap = 1;
    this.finished = false;
    this.finishTime = null;
    this.bestLap = null;
    this.lapStart = 0;
    this.offTrack = false;
    this.drifting = false;
    this.skid = 0;               // 0..1, how hard the tyres are sliding
    this.aiTargetSpeed = TOP_SPEED;
    this.aiLane = (gridSlot % 3 - 1) * 18;   // preferred lateral offset
    this.aiWobble = Math.random() * Math.PI * 2;
  }

  // Place the car exactly on the racing line at a given race progress
  // (used by the staged screenshots): `lapFrac` 0..1 along the lap.
  placeAt(lapFrac, lateral = 0, speed = 0) {
    const idx = Math.floor(lapFrac * this.track.count) % this.track.count;
    const spot = this.track.pointAt(idx, 0, lateral);
    this.x = spot.x; this.y = spot.y;
    this.angle = spot.angle;
    this.speed = speed;
    this.vx = Math.cos(spot.angle) * speed;
    this.vy = Math.sin(spot.angle) * speed;
    this.sample = idx;
    this.totalProgress = idx;
  }

  updatePlayer(dt, input, raceTime) {
    const t = this.track.nearest(this.x, this.y, this.sample);
    this.sample = t.index;
    this.offTrack = t.dist > this.track.halfWidth;
    const steerInput = (input.left ? -1 : 0) + (input.right ? 1 : 0);
    const speedFactor = 0.35 + 0.65 * Math.min(1, Math.abs(this.speed) / 320);
    const steer = steerInput * STEER_RATE * speedFactor * (this.speed >= 0 ? 1 : -1);
    this.angle += steer * dt * (1 - Math.min(0.45, Math.abs(this.speed) / TOP_SPEED * 0.45));

    let accel = 0;
    if (input.up) accel += PLAYER_ACCEL;
    if (input.down) accel -= this.speed > 30 ? PLAYER_BRAKE : PLAYER_REVERSE;
    if (!input.up && !input.down) accel -= Math.sign(this.speed) * 140; // coast drag
    if (this.offTrack) accel -= Math.sign(this.speed) * 260 * OFFTRACK_DRAG * 0.4;
    this.speed += accel * dt;
    if (this.speed > TOP_SPEED) this.speed = TOP_SPEED;
    if (this.speed < -PLAYER_REVERSE) this.speed = -PLAYER_REVERSE;
    if (!input.up && !input.down && Math.abs(this.speed) < 12) this.speed = 0;

    // Velocity chases the heading: tight grip on tarmac, looser when the
    // car is sliding, which reads as a drift.
    const hardTurn = Math.abs(steerInput) === 1 && Math.abs(this.speed) > 300;
    this.drifting = hardTurn;
    this.skid = hardTurn ? Math.min(1, this.skid + dt * 4) : Math.max(0, this.skid - dt * 3);
    const grip = hardTurn ? GRIP * 0.45 : GRIP;
    const hx = Math.cos(this.angle), hy = Math.sin(this.angle);
    this.vx += (hx * this.speed - this.vx) * Math.min(1, grip * dt);
    this.vy += (hy * this.speed - this.vy) * Math.min(1, grip * dt);
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.keepOnRoad();
    this.advanceProgress(raceTime);
  }

  updateAI(dt, raceTime, playerProgress) {
    const t = this.track.nearest(this.x, this.y, this.sample);
    this.sample = t.index;
    this.offTrack = t.dist > this.track.halfWidth;
    // Look ahead further the faster we go; slow down for the bend ahead.
    const look = 26 + Math.floor(Math.abs(this.speed) / 14);
    let maxCurve = 0;
    for (let k = 8; k < look; k += 4) {
      const c = this.track.curve[(this.sample + k) % this.track.count];
      if (c > maxCurve) maxCurve = c;
    }
    const cornerSpeed = Math.max(210, TOP_SPEED * (1 - Math.min(0.62, maxCurve * 26)));
    // Rubber-banding: rivals stay in the fight the whole race.
    const gap = playerProgress - this.totalProgress;
    const band = gap > 0 ? 1.06 : 0.97;
    this.aiTargetSpeed = cornerSpeed * this.def.skill * band;

    const wobble = Math.sin(raceTime * 0.7 + this.aiWobble) * 10;
    const target = this.track.pointAt(this.sample, look, this.aiLane + wobble);
    const want = Math.atan2(target.y - this.y, target.x - this.x);
    let diff = want - this.angle;
    while (diff > Math.PI) diff -= 2 * Math.PI;
    while (diff < -Math.PI) diff += 2 * Math.PI;
    this.angle += Math.max(-STEER_RATE * dt, Math.min(STEER_RATE * dt, diff * 2.2 * dt * 2));

    const accel = this.speed < this.aiTargetSpeed ? PLAYER_ACCEL * 0.92 : -PLAYER_BRAKE * 0.5;
    this.speed += accel * dt;
    if (this.speed > TOP_SPEED) this.speed = TOP_SPEED;
    if (this.speed < 0) this.speed = 0;
    const hx = Math.cos(this.angle), hy = Math.sin(this.angle);
    this.vx += (hx * this.speed - this.vx) * Math.min(1, GRIP * dt);
    this.vy += (hy * this.speed - this.vy) * Math.min(1, GRIP * dt);
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.keepOnRoad();
    this.advanceProgress(raceTime);
  }

  keepOnRoad() {
    const t = this.track.nearest(this.x, this.y, this.sample);
    const limit = this.track.halfWidth + 30;
    if (t.dist > limit) {
      const [cx, cy] = this.track.samples[t.index];
      let dx = this.x - cx, dy = this.y - cy;
      const len = Math.hypot(dx, dy) || 1;
      dx /= len; dy /= len;
      // Slide along the wall: strip the outward velocity component instead
      // of killing all speed, so a car pushed into the barrier can recover
      // by steering back instead of getting pinned.
      const outward = this.vx * dx + this.vy * dy;
      if (outward > 0) {
        this.vx -= dx * outward;
        this.vy -= dy * outward;
        this.speed *= 0.98;
      }
      this.x = cx + dx * limit;
      this.y = cy + dy * limit;
    }
  }

  advanceProgress(raceTime) {
    const n = this.track.count;
    let delta = this.sample - this._prevSample;
    if (delta < -n / 2) delta += n;
    if (delta > n / 2) delta -= n;
    if (this._prevSample === undefined) { this._prevSample = this.sample; return; }
    this.totalProgress += delta;
    this._prevSample = this.sample;
    const lap = Math.floor(this.totalProgress / n) + 1;
    if (lap > this.lap && lap <= TOTAL_LAPS + 1) {
      const lapTime = raceTime - this.lapStart;
      if (this.lap >= 1 && (this.bestLap === null || lapTime < this.bestLap)) this.bestLap = lapTime;
      this.lap = lap;
      this.lapStart = raceTime;
    }
    if (this.lap > TOTAL_LAPS && !this.finished) {
      this.finished = true;
      this.finishTime = raceTime;
    }
  }
}

// Rank cars by total progress (descending). Returns a new ordered array.
export function rankCars(cars) {
  return [...cars].sort((a, b) => b.totalProgress - a.totalProgress);
}
