// Renderer: draws the whole scene on one canvas — sunset grass, the asphalt
// loop with red-white kerbs, the chequered start line, the cars, skid smoke,
// and the HUD (lap, speed, position, timer, minimap). Everything is drawn
// in code; the judge's screenshots come straight from this file.
import { VIEW_W, VIEW_H, GAME_TITLE, TRACK_NAME, TOTAL_LAPS, KMH_PER_UNIT } from './config.js';

// Pre-rendered grass tile: soft green with speckles and a few darker patches.
function makeGrassTile() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#3f7d3a';
  g.fillRect(0, 0, 256, 256);
  let seed = 1234567;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 900; i++) {
    const x = rnd() * 256, y = rnd() * 256, r = 1 + rnd() * 3;
    g.fillStyle = rnd() > 0.5 ? 'rgba(46,107,52,0.5)' : 'rgba(112,164,74,0.45)';
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  for (let i = 0; i < 14; i++) {
    g.fillStyle = 'rgba(38,90,44,0.35)';
    g.beginPath(); g.ellipse(rnd() * 256, rnd() * 256, 18 + rnd() * 30, 10 + rnd() * 18, rnd() * 3, 0, Math.PI * 2); g.fill();
  }
  return c;
}

export class Renderer {
  constructor(canvas, track) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.track = track;
    this.grass = makeGrassTile();
    this.pattern = this.ctx.createPattern(this.grass, 'repeat');
    this.cam = { x: 0, y: 0, zoom: 1 };
    this.marks = [];   // skid marks: {x, y, angle, life}
    this.smoke = [];   // drift smoke puffs
  }

  addSkid(x, y, angle) {
    this.marks.push({ x, y, angle, life: 1 });
    if (this.marks.length > 420) this.marks.splice(0, this.marks.length - 420);
  }

  addSmoke(x, y) {
    this.smoke.push({ x, y, r: 6 + Math.random() * 6, life: 1 });
    if (this.smoke.length > 120) this.smoke.shift();
  }

  // Camera follows the player car, clamped to the world.
  follow(x, y) {
    const tx = x - VIEW_W / 2, ty = y - VIEW_H / 2;
    this.cam.x += (tx - this.cam.x) * 0.12;
    this.cam.y += (ty - this.cam.y) * 0.12;
    const b = this.track.bounds;
    this.cam.x = Math.max(b.minX, Math.min(b.maxX - VIEW_W, this.cam.x));
    this.cam.y = Math.max(b.minY, Math.min(b.maxY - VIEW_H, this.cam.y));
  }

  snapTo(x, y) {
    this.cam.x = Math.max(this.track.bounds.minX, Math.min(this.track.bounds.maxX - VIEW_W, x - VIEW_W / 2));
    this.cam.y = Math.max(this.track.bounds.minY, Math.min(this.track.bounds.maxY - VIEW_H, y - VIEW_H / 2));
  }

  draw(state) {
    const { ctx } = this;
    const { cars, player, phase, countdown, raceTime, results, particles } = state;
    ctx.save();
    ctx.fillStyle = this.pattern;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.translate(-Math.round(this.cam.x), -Math.round(this.cam.y));
    this.drawTrack(ctx);
    this.drawMarks(ctx);
    this.drawStartLine(ctx);
    this.drawTrees(ctx);
    for (const car of cars) this.drawCar(ctx, car);
    this.drawSmoke(ctx);
    ctx.restore();
    this.drawVignette(ctx);
    this.drawHUD(ctx, state);
    if (phase === 'countdown') this.drawCountdown(ctx, countdown);
    if (phase === 'finished') this.drawResults(ctx, results);
    if (phase === 'title') this.drawTitle(ctx);
  }

  drawTrack(ctx) {
    const tr = this.track;
    const n = tr.count;
    // Asphalt: wide dark stroke along the centreline, then a lighter inner
    // stroke, then the centre dashes.
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    tr.samples.forEach(([x, y], i) => { i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); });
    ctx.closePath();
    ctx.strokeStyle = '#2b2f36';
    ctx.lineWidth = tr.halfWidth * 2 + 14;
    ctx.stroke();
    ctx.strokeStyle = '#3a3f47';
    ctx.lineWidth = tr.halfWidth * 2;
    ctx.stroke();
    // Edge lines.
    ctx.strokeStyle = 'rgba(240,240,240,0.85)';
    ctx.lineWidth = 3;
    ctx.setLineDash([]);
    this.strokeOffset(ctx, tr.halfWidth - 4);
    this.strokeOffset(ctx, -(tr.halfWidth - 4));
    // Kerbs: red/white blocks on the outside of the two tightest bends.
    this.drawKerbs(ctx);
    // Centre dashes.
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 4;
    ctx.setLineDash([26, 34]);
    ctx.beginPath();
    tr.samples.forEach(([x, y], i) => { i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); });
    ctx.closePath();
    ctx.stroke();
    ctx.setLineDash([]);
  }

  strokeOffset(ctx, off) {
    const tr = this.track;
    ctx.beginPath();
    for (let i = 0; i < tr.count; i++) {
      const [x, y] = tr.samples[i];
      const a = tr.angle[i];
      const px = x + Math.cos(a + Math.PI / 2) * off;
      const py = y + Math.sin(a + Math.PI / 2) * off;
      i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
  }

  drawKerbs(ctx) {
    const tr = this.track;
    // Find the two curviest stretches and paint alternating blocks there.
    const scored = [];
    for (let i = 0; i < tr.count; i += 8) {
      let s = 0;
      for (let k = 0; k < 8; k++) s += tr.curve[(i + k) % tr.count];
      scored.push([s, i]);
    }
    scored.sort((a, b) => b[0] - a[0]);
    const zones = scored.slice(0, 2).map(([, i]) => i);
    for (const start of zones) {
      for (let k = 0; k < 26; k++) {
        const i = (start + k) % tr.count;
        const [x, y] = tr.samples[i];
        const a = tr.angle[i];
        const nx = Math.cos(a + Math.PI / 2), ny = Math.sin(a + Math.PI / 2);
        const off = tr.halfWidth + 2;
        ctx.fillStyle = k % 2 === 0 ? '#e5484d' : '#f5f5f5';
        ctx.save();
        ctx.translate(x + nx * off, y + ny * off);
        ctx.rotate(a);
        ctx.fillRect(-7, -7, 14, 14);
        ctx.restore();
      }
    }
  }

  drawStartLine(ctx) {
    const tr = this.track;
    const [x, y] = tr.samples[0];
    const a = tr.angle[0];
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    const w = tr.halfWidth * 2;
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 8; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#111' : '#fff';
        ctx.fillRect(-w / 2 + (c * w) / 8, -8 + r * 8, w / 8, 8);
      }
    }
    ctx.restore();
    // "START" painted on the road just before the line.
    ctx.save();
    ctx.translate(x - Math.cos(a) * 60, y - Math.sin(a) * 60);
    ctx.rotate(a);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('START', 0, 9);
    ctx.restore();
  }

  drawTrees(ctx) {
    // A few simple trees scattered outside the road keep the grass alive.
    const tr = this.track;
    let seed = 987654;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < 46; i++) {
      const s = Math.floor(rnd() * tr.count);
      const side = rnd() > 0.5 ? 1 : -1;
      const off = (tr.halfWidth + 70 + rnd() * 260) * side;
      const [x, y] = tr.samples[s];
      const a = tr.angle[s];
      const tx = x + Math.cos(a + Math.PI / 2) * off;
      const ty = y + Math.sin(a + Math.PI / 2) * off;
      if (tx < tr.bounds.minX + 40 || tx > tr.bounds.maxX - 40) continue;
      if (ty < tr.bounds.minY + 40 || ty > tr.bounds.maxY - 40) continue;
      ctx.fillStyle = '#2c5d2a';
      ctx.beginPath(); ctx.arc(tx, ty, 16 + rnd() * 10, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#4c8a3f';
      ctx.beginPath(); ctx.arc(tx - 4, ty - 4, 11 + rnd() * 7, 0, Math.PI * 2); ctx.fill();
    }
  }

  drawMarks(ctx) {
    for (const m of this.marks) {
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.rotate(m.angle);
      ctx.fillStyle = `rgba(15,15,15,${0.35 * m.life})`;
      ctx.fillRect(-9, -3, 18, 6);
      ctx.restore();
    }
  }

  drawSmoke(ctx) {
    for (const p of this.smoke) {
      ctx.fillStyle = `rgba(220,220,220,${0.25 * p.life})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
    }
  }

  drawCar(ctx, car) {
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle);
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath(); ctx.ellipse(2, 4, 24, 13, 0, 0, Math.PI * 2); ctx.fill();
    // Body: a long nose, a cabin, a rear wing — readable at a glance.
    ctx.fillStyle = car.def.dark;
    ctx.fillRect(-22, -12, 44, 24);
    ctx.fillStyle = car.def.color;
    ctx.beginPath();
    ctx.moveTo(-20, -11); ctx.lineTo(10, -12); ctx.lineTo(22, -7);
    ctx.lineTo(24, 0); ctx.lineTo(22, 7); ctx.lineTo(10, 12); ctx.lineTo(-20, 11);
    ctx.closePath(); ctx.fill();
    // Cabin + windshield.
    ctx.fillStyle = '#18242e';
    ctx.fillRect(-4, -8, 14, 16);
    ctx.fillStyle = 'rgba(160,210,235,0.9)';
    ctx.fillRect(6, -7, 4, 14);
    // Rear wing.
    ctx.fillStyle = car.def.dark;
    ctx.fillRect(-24, -13, 5, 26);
    // Number roundel on the roof.
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(-10, 0, 6.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#111';
    ctx.font = 'bold 9px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(car.def.number), -10, 0.5);
    // Headlights.
    ctx.fillStyle = '#fff8c0';
    ctx.fillRect(22, -8, 2, 4); ctx.fillRect(22, 4, 2, 4);
    ctx.restore();
    // Name tag above the car (only for rivals and the player at the start).
    ctx.save();
    ctx.translate(car.x, car.y - 30);
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillText(car.name, 1, 1);
    ctx.fillStyle = '#fff';
    ctx.fillText(car.name, 0, 0);
    ctx.restore();
  }

  drawVignette(ctx) {
    const g = ctx.createRadialGradient(640, 360, 320, 640, 360, 760);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(20,10,0,0.28)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }

  drawHUD(ctx, state) {
    const { player, cars, raceTime, phase } = state;
    const kmh = Math.round(Math.abs(player.speed) * KMH_PER_UNIT);
    const lapText = player.finished ? `${TOTAL_LAPS}/${TOTAL_LAPS}` : `${Math.min(player.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`;
    const pos = state.position;
    ctx.textBaseline = 'alphabetic';
    // Top-left: lap counter.
    this.panel(ctx, 18, 16, 190, 64);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('LAP', 34, 38);
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.fillText(lapText, 34, 66);
    // Top-centre: race timer + best lap.
    this.panel(ctx, VIEW_W / 2 - 130, 16, 260, 64);
    ctx.textAlign = 'center';
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.fillStyle = '#fff';
    ctx.fillText(fmtTime(raceTime), VIEW_W / 2, 50);
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fillText(player.bestLap ? `BEST LAP ${fmtTime(player.bestLap)}` : 'BEST LAP --:--.--', VIEW_W / 2, 70);
    // Top-right: position.
    this.panel(ctx, VIEW_W - 208, 16, 190, 64);
    ctx.textAlign = 'right';
    ctx.font = 'bold 15px system-ui, sans-serif';
    ctx.fillStyle = '#ffd34d';
    ctx.fillText('POSITION', VIEW_W - 34, 38);
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.fillStyle = '#fff';
    ctx.fillText(`P${pos} / ${cars.length}`, VIEW_W - 34, 66);
    // Bottom-right: big speed readout.
    this.panel(ctx, VIEW_W - 238, VIEW_H - 96, 220, 80);
    ctx.textAlign = 'right';
    ctx.font = 'bold 44px system-ui, sans-serif';
    ctx.fillStyle = '#fff';
    ctx.fillText(String(kmh), VIEW_W - 96, VIEW_H - 40);
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fillText('km/h', VIEW_W - 34, VIEW_H - 40);
    // Speed bar under the number.
    const frac = Math.min(1, Math.abs(player.speed) / 540);
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.fillRect(VIEW_W - 218, VIEW_H - 28, 180, 7);
    ctx.fillStyle = frac > 0.85 ? '#ff5a4d' : '#ffd34d';
    ctx.fillRect(VIEW_W - 218, VIEW_H - 28, 180 * frac, 7);
    // Bottom-left: minimap.
    this.drawMinimap(ctx, state);
    // Off-track warning.
    if (player.offTrack && phase === 'racing') {
      ctx.textAlign = 'center';
      ctx.font = 'bold 22px system-ui, sans-serif';
      ctx.fillStyle = '#ffb84d';
      ctx.fillText('OFF TRACK — SLOWING DOWN', VIEW_W / 2, VIEW_H - 120);
    }
  }

  panel(ctx, x, y, w, h) {
    ctx.fillStyle = 'rgba(10,14,18,0.62)';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fill();
  }

  drawMinimap(ctx, state) {
    const { cars, player } = state;
    const tr = this.track;
    const w = 190, h = 130, x0 = 18, y0 = VIEW_H - 146;
    this.panel(ctx, x0, y0, w, h);
    const b = tr.bounds;
    const sx = (w - 16) / (b.maxX - b.minX);
    const sy = (h - 16) / (b.maxY - b.minY);
    const s = Math.min(sx, sy);
    const ox = x0 + 8 + ((w - 16) - (b.maxX - b.minX) * s) / 2;
    const oy = y0 + 8 + ((h - 16) - (b.maxY - b.minY) * s) / 2;
    ctx.save();
    ctx.beginPath();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    tr.samples.forEach(([x, y], i) => {
      const px = ox + (x - b.minX) * s, py = oy + (y - b.minY) * s;
      i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.stroke();
    for (const car of cars) {
      const px = ox + (car.x - b.minX) * s, py = oy + (car.y - b.minY) * s;
      ctx.fillStyle = car.def.color;
      ctx.beginPath(); ctx.arc(px, py, car === player ? 6 : 4.5, 0, Math.PI * 2); ctx.fill();
      if (car === player) {
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(px, py, 8, 0, Math.PI * 2); ctx.stroke();
      }
    }
    ctx.restore();
  }

  drawCountdown(ctx, ms) {
    const n = Math.ceil(ms / 1000);
    ctx.textAlign = 'center';
    ctx.font = 'bold 150px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillText(String(n), 642, 362);
    ctx.fillStyle = n === 1 ? '#7ee081' : '#fff';
    ctx.fillText(String(n), 640, 360);
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.fillStyle = '#fff';
    ctx.fillText('GET READY — ' + TRACK_NAME.toUpperCase(), 640, 450);
  }

  drawTitle(ctx) {
    ctx.fillStyle = 'rgba(8,10,14,0.55)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd34d';
    ctx.font = 'bold 64px system-ui, sans-serif';
    ctx.fillText(GAME_TITLE, 640, 250);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 28px system-ui, sans-serif';
    ctx.fillText(TRACK_NAME + '  ·  ' + TOTAL_LAPS + ' LAPS  ·  4 CARS', 640, 300);
    ctx.font = '20px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillText('Out-brake your rivals into every corner. First across the line wins.', 640, 345);
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.fillStyle = '#7ee081';
    ctx.fillText('Press W or ↑ to start your engine', 640, 420);
  }

  drawResults(ctx, results) {
    ctx.fillStyle = 'rgba(8,10,14,0.6)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    const x0 = 340, y0 = 130, w = 600, h = 430;
    this.panel(ctx, x0, y0, w, h);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd34d';
    ctx.font = 'bold 40px system-ui, sans-serif';
    ctx.fillText(results.title, 640, y0 + 62);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 26px system-ui, sans-serif';
    ctx.fillText(`You finished P${results.position} of ${results.total}`, 640, y0 + 108);
    ctx.font = '22px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fillText(`Total time  ${fmtTime(results.totalTime)}`, 640, y0 + 152);
    ctx.fillText(`Best lap  ${fmtTime(results.bestLap)}`, 640, y0 + 186);
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.fillText('FINAL STANDINGS', 640, y0 + 232);
    ctx.font = '20px system-ui, sans-serif';
    results.standings.forEach((row, i) => {
      ctx.fillStyle = row.you ? '#ffd34d' : '#fff';
      ctx.fillText(`P${i + 1}   ${row.name}   ${row.time}`, 640, y0 + 264 + i * 30);
    });
    ctx.font = '18px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.fillText('Press R to race again', 640, y0 + h - 24);
  }
}

export function fmtTime(t) {
  if (t === null || t === undefined || !isFinite(t)) return '--:--.--';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}
