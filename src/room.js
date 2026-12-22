// The practice room: a grey box around the player with red targets, drawn on a canvas.
const RED = ["#ff6a5c", "#e5281f", "#8f0f0b"];
const W = 11; // half width in metres
const TOP = 5;
const FLOOR = -2.2;
const D = 13; // half depth
const NEAR = 0.05;
const rad = (a) => (a * Math.PI) / 180;

export function camera(cam, view, w, h) {
  const [sy, cy, sp, cp] = [Math.sin(rad(cam.yaw)), Math.cos(rad(cam.yaw)), Math.sin(rad(cam.pitch)), Math.cos(rad(cam.pitch))];
  const k = w / 2 / Math.tan(rad(view / 2));
  return {
    k,
    // world point to view space: x right, y up, z ahead
    see([x, y, z]) {
      const ahead = x * sy + z * cy;
      return [x * cy - z * sy, y * cp - ahead * sp, y * sp + ahead * cp];
    },
    flat: ([x, y, z]) => ({ x: w / 2 + (x / z) * k, y: h / 2 - (y / z) * k }),
  };
}

export const direction = (yaw, pitch) =>
  [Math.cos(rad(pitch)) * Math.sin(rad(yaw)), Math.sin(rad(pitch)), Math.cos(rad(pitch)) * Math.cos(rad(yaw))];

function clip(points, closed) {
  const out = [];
  points.forEach((p, i) => {
    const q = i ? points[i - 1] : closed ? points.at(-1) : null;
    if (q && p[2] > NEAR !== q[2] > NEAR) {
      const f = (NEAR - q[2]) / (p[2] - q[2]);
      out.push([q[0] + f * (p[0] - q[0]), q[1] + f * (p[1] - q[1]), NEAR]);
    }
    if (p[2] > NEAR) out.push(p);
  });
  return out;
}

const box = [
  { fill: "#3b3b3b", corner: [-W, FLOOR, D], a: [2 * W, 0, 0], b: [0, TOP - FLOOR, 0] },
  { fill: "#353535", corner: [W, FLOOR, D], a: [0, 0, -2 * D], b: [0, TOP - FLOOR, 0] },
  { fill: "#353535", corner: [-W, FLOOR, -D], a: [0, 0, 2 * D], b: [0, TOP - FLOOR, 0] },
  { fill: "#303030", corner: [W, FLOOR, -D], a: [-2 * W, 0, 0], b: [0, TOP - FLOOR, 0] },
  { fill: "#515151", corner: [-W, FLOOR, -D], a: [2 * W, 0, 0], b: [0, 0, 2 * D] },
  { fill: "#2a2a2a", corner: [-W, TOP, -D], a: [2 * W, 0, 0], b: [0, 0, 2 * D] },
];
const along = (c, a, f, b, g) => [0, 1, 2].map((i) => c[i] + a[i] * f + b[i] * g);

export function drawRoom(ctx, w, h, cam, view, block) {
  const eye = camera(cam, view, w, h);
  const path = (points, closed) => {
    const seen = clip(points.map(eye.see), closed).map(eye.flat);
    seen.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  };
  ctx.fillStyle = "#3b3b3b";
  ctx.fillRect(0, 0, w, h);
  const tile = view > 40 ? 2 : view > 20 ? 1 : 0.5;
  for (const { fill, corner, a, b } of box) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    path([along(corner, a, 0, b, 0), along(corner, a, 1, b, 0), along(corner, a, 1, b, 1), along(corner, a, 0, b, 1)], true);
    ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,.2)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    const [la, lb] = [Math.hypot(...a), Math.hypot(...b)];
    for (let i = 0; i <= la; i += tile) path([along(corner, a, i / la, b, 0), along(corner, a, i / la, b, 1)]);
    for (let i = 0; i <= lb; i += tile) path([along(corner, a, 0, b, i / lb), along(corner, a, 1, b, i / lb)]);
    ctx.stroke();
  }

  const onScreen = (t) => {
    const p = eye.see(direction(t.yaw, t.pitch));
    if (p[2] <= NEAR) return null;
    const s = eye.flat(p);
    const r = Math.tan(rad(t.size)) * eye.k;
    const tall = Math.tan(rad(t.tall ?? 0)) * eye.k;
    return s.x < -r || s.x > w + r || s.y < -r - tall || s.y > h + r + tall ? null : { ...s, r };
  };
  for (const t of block?.targets ?? []) {
    const s = onScreen(t);
    if (!s) {
      if (block.free) continue;
      // an arrow at the edge shows the way
      const [dx, dy] = [t.yaw - cam.yaw, cam.pitch - t.pitch];
      const turn = Math.atan2(dy, dx);
      const far = Math.min((w / 2 - 60) / Math.abs(Math.cos(turn)), (h / 2 - 34) / Math.abs(Math.sin(turn)));
      const at = (f, sideways) => [
        w / 2 + Math.cos(turn) * (far + f) - Math.sin(turn) * sideways,
        h / 2 + Math.sin(turn) * (far + f) + Math.cos(turn) * sideways,
      ];
      ctx.strokeStyle = RED[0];
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(...at(-12, -14)); ctx.lineTo(...at(4, 0)); ctx.lineTo(...at(-12, 14));
      ctx.stroke();
      continue;
    }
    ctx.beginPath();
    if (t.tall) {
      const tall = Math.tan(rad(t.tall)) * eye.k;
      const g = ctx.createLinearGradient(s.x - s.r, 0, s.x + s.r, 0);
      g.addColorStop(0, RED[1]); g.addColorStop(0.35, RED[0]); g.addColorStop(0.7, RED[1]); g.addColorStop(1, RED[2]);
      ctx.fillStyle = g;
      ctx.roundRect(s.x - s.r, s.y - tall - s.r, 2 * s.r, 2 * (tall + s.r), s.r);
    } else {
      const g = ctx.createRadialGradient(s.x - s.r * 0.3, s.y - s.r * 0.4, s.r * 0.1, s.x, s.y, s.r);
      g.addColorStop(0, RED[0]); g.addColorStop(0.6, RED[1]); g.addColorStop(1, RED[2]);
      ctx.fillStyle = g;
      ctx.arc(s.x, s.y, s.r, 0, 7);
    }
    ctx.fill();
  }
  for (const p of block?.pops ?? []) {
    const s = onScreen(p);
    if (!s) continue;
    const f = p.age / 0.18;
    ctx.strokeStyle = `rgba(255,106,92,${1 - f})`;
    ctx.lineWidth = 3 * (1 - f) + 0.5;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r * (1 + 0.5 * f), 0, 7);
    ctx.stroke();
  }

  const gap = block?.firing ? 5 : 3;
  const cross = () => {
    ctx.beginPath();
    for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      ctx.moveTo(w / 2 + x * gap, h / 2 + y * gap);
      ctx.lineTo(w / 2 + x * (gap + 6), h / 2 + y * (gap + 6));
    }
    ctx.stroke();
  };
  ctx.strokeStyle = "rgba(0,0,0,.6)";
  ctx.lineWidth = 4;
  cross();
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 2;
  cross();
}
