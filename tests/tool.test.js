import { expect, test } from "bun:test";
import { combineMatches, estimateScope, fitGain, gainFromTurn, guessGain, sliderFor, turnFromCompass, turnFromGain } from "../src/calibration.js";
import { createBlock, errorTo } from "../src/drills.js";
import { camera, direction } from "../src/room.js";
import { adjust, buildTable } from "../src/results.js";
import { SESSIONS, viewWidth } from "../src/scopes.js";
import { makeBlocks, pickBest } from "../src/search.js";
import { emptyState, load, openSession, recordBlock, save, totalBlocks } from "../src/store.js";

function seeded(n) {
  return () => { n = (n * 1664525 + 1013904223) % 4294967296; return n / 4294967296; };
}
const normal = (r) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

test("compass turn passes north and counts circles", () => {
  expect(turnFromCompass(350, 80)).toBe(90);
  expect(turnFromCompass(0, 30, 1)).toBe(390);
});
test("slider maths", () => {
  const fit = fitGain([{ slider: 100, gain: 1.2 }, { slider: 200, gain: 2.4 }]);
  expect(fit.linear).toBe(true);
  expect(sliderFor(1.8, fit, 400)).toEqual({ value: 150, capped: false });
  expect(sliderFor(9, fit, 400)).toEqual({ value: 400, capped: true });
  expect(fitGain([{ slider: 100, gain: 2 }, { slider: 200, gain: 2.5 }]).linear).toBe(false);
});
test("matching by feel", () => {
  const { gain, apart } = combineMatches([2, 4.5]);
  expect(gain).toBeCloseTo(3);
  expect(apart).toBeCloseTo(1.25);
  for (const input of ["gyro", "touch"]) expect(gainFromTurn(input, turnFromGain(input, 3))).toBeCloseTo(3);
  expect(guessGain("gyro", 300, 1)).toBeCloseTo(3);
  expect(guessGain("gyro", 100, 0.5, { slider: 300, gain: 6 })).toBeCloseTo(1);
  // 300% matched at 3, best speed 10% slower: the tool says 270%
  const fit = fitGain([{ slider: 300, gain: gainFromTurn("gyro", turnFromGain("gyro", 3)) }]);
  expect(sliderFor(2.7, fit, 400).value).toBe(270);
});
test("in-between scopes stay between their neighbours", () => {
  const a = [{ zoom: 1.3, value: 300 }, { zoom: 3, value: 200 }, { zoom: 6, value: 100 }];
  expect(estimateScope(2, a)).toBeGreaterThan(200);
  expect(estimateScope(2, a)).toBeLessThan(300);
  expect(estimateScope(8, a)).toBeLessThan(100);
  expect(estimateScope(2, a.slice(0, 1))).toBeNull();
});
const AIM = SESSIONS[0];
const AIM_DRILLS = ["targets", "small", "track"];
test("each drill meets every speed once", () => {
  const b = makeBlocks(2, 1, AIM_DRILLS, seeded(1));
  expect(b.length).toBe(15);
  for (const d of AIM_DRILLS) expect(b.filter((x) => x.drill === d).map((x) => x.gain / 2).sort()).toEqual([0.6, 0.8, 1, 1.25, 1.6]);
});
test("finds a noisy simulated player's best speed, though drills differ in difficulty", () => {
  let close = 0;
  const ease = { targets: 0, small: -20, track: 15 };
  for (let n = 1; n <= 300; n++) {
    const r = seeded(n * 7919);
    const best = 3 * (0.75 + 0.6 * r());
    const plan = makeBlocks(3, 1, AIM_DRILLS, r);
    const run = { plan, first: plan.length, blocks: [], result: null };
    while (!run.result) {
      const { gain, drill } = run.plan[run.blocks.length];
      recordBlock(run, AIM, 65 + ease[drill] - 60 * Math.log(gain / best) ** 2 + 6 * normal(r), r);
    }
    expect(run.blocks.length).toBe(totalBlocks(AIM));
    if (Math.abs(run.result.best / best - 1) < 0.12) close++;
  }
  console.log(`within 12%: ${close} of 300`);
  expect(close).toBeGreaterThan(255);
});
test("looks further when the best speed is outside the first range", () => {
  const plan = makeBlocks(1, 1, AIM_DRILLS, seeded(3));
  const run = { plan, first: plan.length, blocks: [], result: null };
  while (!run.result) recordBlock(run, AIM, 80 - 60 * Math.log(run.plan[run.blocks.length].gain / 2) ** 2, seeded(4));
  expect(run.result.best).toBeCloseTo(2, 1);
});

// A simple player: sees the nearest target late, has a limited hand speed, shoots when on it.
function play(options, gain) {
  const block = createBlock({ ...options, random: seeded(5) });
  const cam = { yaw: 0, pitch: 0 };
  const late = [];
  let time = 0;
  let rest = 0;
  while (!block.done && time < 40) {
    const near = [...block.targets].sort((a, b) => errorTo(a, cam) - errorTo(b, cam))[0];
    late.push({ x: near.yaw - cam.yaw, y: near.pitch - cam.pitch });
    const e = late.length > 9 ? late.shift() : { x: 0, y: 0 };
    const k = Math.min(1, 40 / Math.hypot(e.x * 1.6, e.y * 1.6));
    cam.yaw += e.x * 1.6 * k * gain / 60;
    cam.pitch += e.y * 1.6 * k * gain / 60;
    rest -= 1 / 60;
    if (rest <= 0 && errorTo(near, cam) < 0.8) { block.shoot(cam); rest = 0.25; }
    block.update(1 / 60, cam);
    time += 1 / 60;
  }
  return { block, time };
}
test("every drill ends, and very slow or very fast speeds score worse", () => {
  for (const drill of ["targets", "small", "track", "spray"]) {
    const [slow, mid, fast] = [0.2, 2.5, 12].map((g) => play({ drill, view: viewWidth(1.3) }, g));
    for (const p of [slow, mid, fast]) expect(p.block.done).toBe(true);
    console.log(drill, [slow, mid, fast].map((p) => `${p.block.score.toFixed(0)} in ${p.time.toFixed(1)}s`).join(", "));
    expect(mid.block.score).toBeGreaterThan(slow.block.score);
    expect(mid.block.score).toBeGreaterThan(fast.block.score);
  }
});
test("shots hit only what is under the crosshair", () => {
  const block = createBlock({ drill: "targets", view: 80, random: seeded(2) });
  expect(block.targets.length).toBe(3);
  expect(block.shoot({ yaw: 60, pitch: 60 })).toBe(false);
  const { yaw, pitch } = block.targets[1];
  expect(block.shoot({ yaw, pitch })).toBe(true);
  expect(block.targets.length).toBe(3);
  expect(block.targets.some((t) => t.yaw === yaw && t.pitch === pitch)).toBe(false);
});
test("view directions", () => {
  const eye = camera({ yaw: 0, pitch: 0 }, 80, 800, 300);
  const at = (yaw, pitch) => eye.flat(eye.see(direction(yaw, pitch)));
  expect(at(0, 0)).toEqual({ x: 400, y: 150 });
  expect(at(40, 0).x).toBeCloseTo(800);
  expect(at(0, 10).y).toBeLessThan(150);
  const turned = camera({ yaw: 30, pitch: 10 }, 80, 800, 300);
  const mid = turned.flat(turned.see(direction(30, 10)));
  expect(mid.x).toBeCloseTo(400);
  expect(mid.y).toBeCloseTo(150);
});

function memory() {
  const m = {};
  return { getItem: (k) => m[k] ?? null, setItem: (k, v) => { m[k] = v; } };
}
test("keeps finished tries when the page closes, and survives bad data", () => {
  const box = memory();
  const s = emptyState();
  s.measure.gyro.none = { slider: 300, ads: 300, turn: 270 };
  const run = openSession(s, SESSIONS[0], seeded(1));
  expect(run.plan[0].gain / 3).toBeGreaterThan(0.59);
  recordBlock(run, AIM, 50);
  save(s, box);
  const back = load(box);
  expect(openSession(back, SESSIONS[0]).blocks.length).toBe(1);
  box.setItem("bgmi-sensitivity", "{broken");
  expect(load(box)).toEqual(emptyState());
  expect(load({ getItem() { throw new Error("blocked"); } })).toEqual(emptyState());
});
test("results table: tested, estimated, limits and fine-tuning", () => {
  const s = emptyState();
  const values = { none: 300, dot: 280, x3: 200, x6: 90 };
  for (const [id, slider] of Object.entries(values)) {
    s.measure.gyro[id] = { slider, ads: slider, turn: slider * 0.9 };
    s.sessions[`gyro-aim-${id}`] = { result: { best: slider / 100, low: slider / 110, high: slider / 90, edge: 0 } };
  }
  s.sessions["gyro-recoil-dot"] = { result: { best: 9, low: 8, high: 10, edge: 0 } };
  const [gyro, ads] = buildTable(s);
  expect(gyro.name).toBe("Gyroscope");
  expect(gyro.rows.map((r) => r.status)).toEqual(["tested", "estimated", "tested", "estimated", "tested", "estimated", "tested", "estimated"]);
  expect(gyro.rows[0].value).toBe(300);
  expect(ads.rows[2]).toMatchObject({ value: 400, capped: true });
  expect(ads.rows[4].status).toBe("missing");
  adjust(s, "Gyroscope/tpp", "fast");
  expect(buildTable(s)[0].rows[0].value).toBe(286);
});
