import { scoreHold, scoreShots } from "./score.js";

const TIME = 7; // seconds for one try
const RATE = { targets: 4, small: 3.5 }; // hits a second that would score 100

// How far the crosshair is from a target, in target sizes. 1 is the edge.
export function errorTo(target, cam) {
  const x = cam.yaw - target.yaw;
  const y = Math.max(0, Math.abs(cam.pitch - target.pitch) - (target.tall ?? 0));
  return Math.hypot(x, y) / target.size;
}

// A block is one short try at one speed. Call update(dt, cam) every frame and
// shoot(cam) for every shot. cam is {yaw, pitch} in degrees; recoil moves it.
export function createBlock({ drill, view, random = Math.random }) {
  const block = { drill, targets: [], pops: [], firing: false, done: false, left: TIME, score: 0, shoot: () => false };
  const samples = [];
  let t = 0;

  if (drill === "targets" || drill === "small") {
    const size = (drill === "small" ? 0.011 : 0.028) * view;
    const far = (a, b) => Math.hypot(a.yaw - b.yaw, a.pitch - b.pitch);
    const spot = () => {
      for (let i = 0; ; i++) {
        const next = drill === "targets"
          ? { yaw: (Math.floor(random() * 5) - 2) * 0.1 * view, pitch: (Math.floor(random() * 3) - 1) * 0.08 * view, size }
          : { yaw: (random() - 0.5) * 0.24 * view, pitch: (random() - 0.5) * 0.12 * view, size };
        const others = [...block.targets, ...(block.last ? [block.last] : [])];
        if (i > 40 || others.every((o) => far(o, next) > (drill === "small" ? 0.05 : 0.07) * view)) return next;
      }
    };
    while (block.targets.length < (drill === "small" ? 1 : 3)) block.targets.push(spot());
    let hits = 0;
    let shots = 0;
    let lastHit = 0;
    block.shoot = (cam) => {
      if (block.done) return false;
      shots++;
      const i = block.targets.findIndex((o) => errorTo(o, cam) <= 1.1);
      if (i === -1) return false;
      hits++;
      lastHit = t;
      block.last = block.targets[i];
      block.pops.push({ ...block.targets[i], age: 0 });
      block.targets.splice(i, 1);
      block.targets.push(spot());
      return true;
    };
    block.update = (dt) => {
      if (block.done) return;
      t += dt;
      block.left = Math.max(0, TIME - t);
      for (const p of block.pops) p.age += dt;
      block.pops = block.pops.filter((p) => p.age < 0.18);
      if (t < TIME) return;
      block.score = scoreShots({ hits, shots, lastHit, time: TIME, rate: RATE[drill] });
      block.done = true;
    };
    return block;
  }

  const size = 0.02 * view;
  const target = { yaw: 0, pitch: 0, size, tall: size };
  block.targets.push(target);

  if (drill === "track") {
    let speed = 0;
    let goal = (random() < 0.5 ? -1 : 1) * 0.16 * view;
    let turnAt = 0.9;
    block.update = (dt, cam) => {
      if (block.done) return;
      t += dt;
      block.left = Math.max(0, TIME - t);
      if (t >= turnAt || Math.abs(target.yaw) > 0.24 * view) {
        const away = Math.abs(target.yaw) > 0.24 * view ? -Math.sign(target.yaw) : -Math.sign(goal);
        goal = away * (0.1 + 0.14 * random()) * view;
        turnAt = t + 0.6 + 0.9 * random();
      }
      speed += (goal - speed) * Math.min(1, 7 * dt);
      target.yaw += speed * dt;
      target.pitch = 0.02 * view * Math.sin(1.3 * t);
      if (t > 0.5) samples.push({ error: errorTo(target, cam), dt });
      if (t < TIME) return;
      block.score = scoreHold(samples);
      block.done = true;
    };
    return block;
  }

  // spray: two bursts of recoil that push the view up and to the sides
  const side = random() < 0.5 ? -1 : 1;
  let burst = 0;
  let shot = 0;
  let drift = 0;
  let clock = 0;
  t = -0.6;
  block.update = (dt, cam) => {
    if (block.done) return;
    t += dt;
    clock += dt;
    block.left = Math.max(0, TIME - clock);
    block.firing = t >= 0;
    if (!block.firing) return;
    if (t >= shot * 0.09) {
      shot++;
      drift = (random() - 0.5) * 0.16 + 0.05 * Math.sin(shot / 5) * side;
    }
    const start = Math.min(1, t / 0.3);
    cam.pitch += (t < 0.6 ? 0.2 : 0.15) * view * start * dt;
    cam.yaw += drift * view * start * dt;
    samples.push({ error: errorTo(target, cam), dt });
    if (t < 2.8) return;
    burst++;
    t = -0.8;
    shot = 0;
    block.firing = false;
    if (burst === 2) {
      block.score = scoreHold(samples);
      block.done = true;
    } else {
      target.yaw = cam.yaw;
      target.pitch = cam.pitch;
    }
  };
  return block;
}
