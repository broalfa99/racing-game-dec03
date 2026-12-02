// Ridge Circuit: a closed loop sampled from control points with Catmull-Rom.
// Provides the centreline, tangents, curvature, and the nearest-sample lookup
// that drives laps, positions and the AI racing line.
import { TRACK_POINTS, SAMPLES_PER_SEGMENT, ROAD_HALF } from './config.js';

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return [
    0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

export class Track {
  constructor() {
    const pts = TRACK_POINTS;
    const n = pts.length;
    this.samples = [];
    for (let i = 0; i < n; i++) {
      const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
      for (let k = 0; k < SAMPLES_PER_SEGMENT; k++) {
        this.samples.push(catmullRom(p0, p1, p2, p3, k / SAMPLES_PER_SEGMENT));
      }
    }
    this.count = this.samples.length;
    // Tangent angle and curvature at every sample.
    this.angle = new Float32Array(this.count);
    this.curve = new Float32Array(this.count);
    for (let i = 0; i < this.count; i++) {
      const a = this.samples[(i - 1 + this.count) % this.count];
      const b = this.samples[(i + 1) % this.count];
      this.angle[i] = Math.atan2(b[1] - a[1], b[0] - a[0]);
      let d = this.angle[(i + 1) % this.count] - this.angle[(i - 1 + this.count) % this.count];
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      this.curve[i] = Math.abs(d);
    }
    // World bounds for the camera and the minimap.
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const [x, y] of this.samples) {
      if (x < minX) minX = x; if (y < minY) minY = y;
      if (x > maxX) maxX = x; if (y > maxY) maxY = y;
    }
    this.bounds = { minX: minX - 160, minY: minY - 160, maxX: maxX + 160, maxY: maxY + 160 };
    this.halfWidth = ROAD_HALF;
  }

  // Nearest centreline sample to (x, y), searching a window around `hint`
  // so the result is stable frame to frame. Returns { index, dist }.
  nearest(x, y, hint) {
    const n = this.count;
    let best = hint, bestD = Infinity;
    const W = 60;
    for (let k = -W; k <= W; k++) {
      const i = (((hint + k) % n) + n) % n;
      const dx = this.samples[i][0] - x, dy = this.samples[i][1] - y;
      const d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = i; }
    }
    return { index: best, dist: Math.sqrt(bestD) };
  }

  // Point on the centreline `ahead` samples past index i, optionally offset
  // sideways (positive = left of the driving direction).
  pointAt(i, ahead, lateral = 0) {
    const idx = (((i + ahead) % this.count) + this.count) % this.count;
    const [x, y] = this.samples[idx];
    const a = this.angle[idx];
    return { x: x + Math.cos(a + Math.PI / 2) * lateral, y: y + Math.sin(a + Math.PI / 2) * lateral, angle: a, index: idx };
  }

  // Total length of the loop in world units.
  length() {
    let total = 0;
    for (let i = 0; i < this.count; i++) {
      const a = this.samples[i], b = this.samples[(i + 1) % this.count];
      total += Math.hypot(b[0] - a[0], b[1] - a[1]);
    }
    return total;
  }
}
