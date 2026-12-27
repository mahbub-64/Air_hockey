// Table physics and drawing. The bottom player is the "host" side.
export const W = 600, H = 1000, PUCK = 26, PAD = 44, GOAL = 230, WIN = 7;
const MAX = 1700;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export const newState = () => ({
  puck: { x: W / 2, y: H / 2, vx: 0, vy: 0 },
  host: { x: W / 2, y: H - 120 }, guest: { x: W / 2, y: 120 },
  score: { host: 0, guest: 0 }, winner: ""
});

// keep a paddle on its own half
export const limit = (x, y, side) => ({
  x: clamp(x, PAD, W - PAD),
  y: side === "host" ? clamp(y, H / 2 + PAD, H - PAD) : clamp(y, PAD, H / 2 - PAD)
});

export function step(s, targets, dt) {
  const n = 8, h = dt / n, p = s.puck;
  const vel = {}, from = {};
  for (const k of ["host", "guest"]) {
    from[k] = { ...s[k] };
    vel[k] = { x: (targets[k].x - s[k].x) / dt, y: (targets[k].y - s[k].y) / dt };
  }
  for (let i = 1; i <= n; i++) {
    for (const k of ["host", "guest"]) {
      s[k] = { x: from[k].x + vel[k].x * h * i, y: from[k].y + vel[k].y * h * i };
    }
    if (s.winner) continue;
    p.x += p.vx * h; p.y += p.vy * h;
    for (const k of ["host", "guest"]) {
      const dx = p.x - s[k].x, dy = p.y - s[k].y, d = Math.hypot(dx, dy) || 0.01;
      if (d >= PUCK + PAD) continue;
      const nx = dx / d, ny = dy / d;
      p.x = s[k].x + nx * (PUCK + PAD); p.y = s[k].y + ny * (PUCK + PAD);
      const into = (p.vx - vel[k].x) * nx + (p.vy - vel[k].y) * ny;
      if (into < 0) { p.vx -= 1.9 * into * nx; p.vy -= 1.9 * into * ny; }
    }
    if (p.x < PUCK) { p.x = PUCK; p.vx = Math.abs(p.vx) * 0.92; }
    if (p.x > W - PUCK) { p.x = W - PUCK; p.vx = -Math.abs(p.vx) * 0.92; }
    const inMouth = Math.abs(p.x - W / 2) < GOAL / 2 - PUCK / 2;
    if (!inMouth && p.y < PUCK) { p.y = PUCK; p.vy = Math.abs(p.vy) * 0.92; }
    if (!inMouth && p.y > H - PUCK) { p.y = H - PUCK; p.vy = -Math.abs(p.vy) * 0.92; }
    if (p.y < -PUCK || p.y > H + PUCK) {
      const scorer = p.y < 0 ? "host" : "guest";
      s.score[scorer]++;
      if (s.score[scorer] >= WIN) s.winner = scorer;
      Object.assign(p, { x: W / 2, y: scorer === "host" ? H / 2 - 140 : H / 2 + 140, vx: 0, vy: 0 });
    }
    const sp = Math.hypot(p.vx, p.vy);
    if (sp > MAX) { p.vx *= MAX / sp; p.vy *= MAX / sp; }
  }
  p.vx *= Math.pow(0.82, dt); p.vy *= Math.pow(0.82, dt);
}

export function draw(ctx, s, side) {
  ctx.save();
  if (side === "guest") { ctx.translate(W, H); ctx.rotate(Math.PI); }
  ctx.fillStyle = "#e8f4f8"; ctx.fillRect(0, 0, W, H);
  ctx.lineWidth = 5; ctx.strokeStyle = "#8fc3d8";
  ctx.beginPath(); ctx.moveTo(0, H / 2); ctx.lineTo(W, H / 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(W / 2, H / 2, 90, 0, 7); ctx.stroke();
  ctx.fillStyle = "#0f1b24";
  ctx.fillRect((W - GOAL) / 2, 0, GOAL, 14); ctx.fillRect((W - GOAL) / 2, H - 14, GOAL, 14);
  const disc = (o, r, c) => {
    ctx.fillStyle = c; ctx.beginPath(); ctx.arc(o.x, o.y, r, 0, 7); ctx.fill();
  };
  for (const k of ["host", "guest"]) {
    disc(s[k], PAD, k === side ? "#ff6b4a" : "#35b6e8");
    disc(s[k], PAD * 0.42, "#ffffff99");
  }
  disc(s.puck, PUCK, "#17252f");
  ctx.restore();
}
