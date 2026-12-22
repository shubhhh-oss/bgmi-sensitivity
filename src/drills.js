import { scoreFlick, scoreHold } from "./score.js";

const HOLD = 0.2; // seconds on the target before it counts as a hit
const angle = (a) => (a * Math.PI) / 180;

// A block is one short try at one speed. Call update(dt, cam) every frame.
// cam is {yaw, pitch} in degrees; recoil moves it, as firing does in the game.
export function createBlock({ drill, view, bigTurn = false, random = Math.random }) {
  const size = 0.022 * view;
  const side = random() < 0.5 ? -1 : 1;
  const block = { target: { yaw: 0, pitch: 0 }, size, done: false, firing: false, score: 0 };
  const distance = (cam) => Math.hypot(cam.yaw - block.target.yaw, cam.pitch - block.target.pitch);

  if (drill === "aim") {
    const spots = [[0.28, 0.04], [-0.2, -0.04], [bigTurn ? 1.9 : 0.12, 0.02]]
      .map(([x, y]) => ({ yaw: side * x * view, pitch: y * view }));
    const flicks = [];
    const samples = [];
    let stage = 0;
    let from = { yaw: 0, pitch: 0 };
    let t = 0;
    let on = 0;
    let past = 0;
    block.target = spots[0];
    block.update = (dt, cam) => {
      if (block.done) return;
      t += dt;
      if (stage < spots.length) {
        const goal = spots[stage];
        const way = Math.hypot(goal.yaw - from.yaw, goal.pitch - from.pitch) || 1;
        const along = ((cam.yaw - from.yaw) * (goal.yaw - from.yaw) + (cam.pitch - from.pitch) * (goal.pitch - from.pitch)) / way;
        past = Math.max(past, along - way - size);
        on = distance(cam) <= 1.3 * size ? on + dt : 0;
        const limit = way > view ? 5 : 3;
        if (on < HOLD && t < limit) return;
        flicks.push(scoreFlick({ time: on >= HOLD ? t : null, limit, overshoot: past / way }));
        stage++;
        t = on = past = 0;
        if (stage < spots.length) {
          from = { ...cam };
          block.target = spots[stage];
        }
        return;
      }
      const base = spots.at(-1);
      const reach = 0.1 * view * side;
      block.target = {
        yaw: base.yaw + reach * (Math.sin(1.7 * t) + 0.5 * Math.sin(3.1 * t)),
        pitch: base.pitch + 0.03 * view * Math.sin(2.3 * t),
      };
      if (t > 0.5) samples.push({ error: distance(cam) / size, dt });
      if (t > 4.5) {
        const flick = flicks.reduce((x, y) => x + y, 0) / flicks.length;
        block.score = (flick + scoreHold(samples)) / 2;
        block.done = true;
      }
    };
    return block;
  }

  const samples = [];
  let spray = 0;
  let t = -0.7;
  let shot = 0;
  let drift = 0;
  block.update = (dt, cam) => {
    if (block.done) return;
    t += dt;
    block.firing = t >= 0;
    if (!block.firing) return;
    if (t >= shot * 0.09) {
      shot++;
      drift = (random() - 0.5) * 0.16 + 0.05 * Math.sin(shot / 5) * side;
    }
    const start = Math.min(1, t / 0.3);
    cam.pitch += (t < 0.6 ? 0.2 : 0.15) * view * start * dt;
    cam.yaw += drift * view * start * dt;
    samples.push({ error: distance(cam) / size, dt });
    if (t < 3) return;
    spray++;
    t = -0.9;
    shot = 0;
    block.firing = false;
    if (spray === 2) {
      block.score = scoreHold(samples);
      block.done = true;
    } else {
      block.target = { yaw: cam.yaw, pitch: cam.pitch };
    }
  };
  return block;
}

// Perspective view of a world direction. Returns pixels, or null behind the camera.
export function project(yaw, pitch, cam, view, width, height) {
  const y = angle(yaw - cam.yaw);
  const p = angle(pitch);
  const c = angle(cam.pitch);
  const x = Math.cos(p) * Math.sin(y);
  const ahead = Math.cos(p) * Math.cos(y);
  const up = Math.sin(p) * Math.cos(c) - ahead * Math.sin(c);
  const depth = Math.sin(p) * Math.sin(c) + ahead * Math.cos(c);
  if (depth <= 0.02) return null;
  const k = width / 2 / Math.tan(angle(view / 2));
  return { x: width / 2 + (x / depth) * k, y: height / 2 - (up / depth) * k };
}
