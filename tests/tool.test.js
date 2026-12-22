import { expect, test } from "bun:test";
import { estimateScope, fitGain, sliderFor, turnFromCompass } from "../src/calibration.js";
import { createBlock, project } from "../src/drills.js";
import { adjust, buildTable } from "../src/results.js";
import { SESSIONS, viewWidth } from "../src/scopes.js";
import { makeBlocks, pickBest } from "../src/search.js";
import { emptyState, load, openSession, recordBlock, save, TOTAL_BLOCKS } from "../src/store.js";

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
test("in-between scopes stay between their neighbours", () => {
  const a = [{ zoom: 1.3, value: 300 }, { zoom: 3, value: 200 }, { zoom: 6, value: 100 }];
  expect(estimateScope(2, a)).toBeGreaterThan(200);
  expect(estimateScope(2, a)).toBeLessThan(300);
  expect(estimateScope(8, a)).toBeLessThan(100);
  expect(estimateScope(2, a.slice(0, 1))).toBeNull();
});
test("each speed appears once in each half", () => {
  const b = makeBlocks(2, 1, seeded(1));
  expect(b.length).toBe(10);
  expect(b.slice(0, 5).sort()).toEqual(b.slice(5).sort());
});
test("finds a noisy simulated player's best speed", () => {
  let close = 0;
  for (let n = 1; n <= 300; n++) {
    const r = seeded(n * 7919);
    const best = 3 * (0.75 + 0.6 * r());
    const run = { plan: makeBlocks(3, 1, r), blocks: [], result: null };
    while (!run.result) {
      const gain = run.plan[run.blocks.length];
      recordBlock(run, 80 - 90 * Math.log(gain / best) ** 2 + 4 * normal(r), r);
    }
    expect(run.blocks.length).toBe(TOTAL_BLOCKS);
    if (Math.abs(run.result.best / best - 1) < 0.12) close++;
  }
  console.log(`within 12%: ${close} of 300`);
  expect(close).toBeGreaterThan(255);
});
test("looks further when the best speed is outside the first range", () => {
  const run = { plan: makeBlocks(1, 1, seeded(3)), blocks: [], result: null };
  while (!run.result) recordBlock(run, 80 - 60 * Math.log(run.plan[run.blocks.length] / 2) ** 2, seeded(4));
  expect(run.result.best).toBeCloseTo(2, 1);
});

// A simple player: aims at the target with a short delay and a limited hand speed.
function play(options, gain) {
  const block = createBlock({ ...options, random: seeded(5) });
  const cam = { yaw: 0, pitch: 0 };
  const late = [];
  let time = 0;
  while (!block.done && time < 40) {
    late.push({ x: block.target.yaw - cam.yaw, y: block.target.pitch - cam.pitch });
    const e = late.length > 9 ? late.shift() : { x: 0, y: 0 };
    const k = Math.min(1, 40 / Math.hypot(e.x * 1.6, e.y * 1.6));
    cam.yaw += e.x * 1.6 * k * gain / 60;
    cam.pitch += e.y * 1.6 * k * gain / 60;
    block.update(1 / 60, cam);
    time += 1 / 60;
  }
  return { block, time };
}
test("blocks end, and very slow or very fast speeds score worse", () => {
  for (const drill of ["aim", "recoil"]) {
    const options = { drill, view: viewWidth(1.3) };
    const [slow, mid, fast] = [0.2, 2.5, 12].map((g) => play(options, g));
    for (const p of [slow, mid, fast]) expect(p.block.done).toBe(true);
    console.log(drill, [slow, mid, fast].map((p) => `${p.block.score.toFixed(0)} in ${p.time.toFixed(1)}s`).join(", "));
    expect(mid.block.score).toBeGreaterThan(slow.block.score);
    expect(mid.block.score).toBeGreaterThan(fast.block.score);
  }
});
test("view directions", () => {
  const cam = { yaw: 0, pitch: 0 };
  expect(project(0, 0, cam, 80, 800, 300)).toEqual({ x: 400, y: 150 });
  expect(project(40, 0, cam, 80, 800, 300).x).toBeCloseTo(800);
  expect(project(0, 10, cam, 80, 800, 300).y).toBeLessThan(150);
  expect(project(170, 0, cam, 80, 800, 300)).toBeNull();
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
  expect(run.plan[0] / 3).toBeGreaterThan(0.59);
  recordBlock(run, 50);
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
