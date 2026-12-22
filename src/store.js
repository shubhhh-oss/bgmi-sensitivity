import { fitGain, gainFromTurn } from "./calibration.js";
import { level, makeBlocks, pickBest } from "./search.js";

const KEY = "bgmi-sensitivity";
export const emptyState = () => ({
  version: 1, limits: { gyro: 400, touch: 200 }, measure: { gyro: {}, touch: {} }, sessions: {}, adjust: {},
});

export function load(storage = globalThis.localStorage) {
  try {
    const saved = JSON.parse(storage.getItem(KEY));
    if (saved?.version === 1) return { ...emptyState(), ...saved };
  } catch { /* unreadable or blocked storage: start fresh */ }
  return emptyState();
}

export function save(state, storage = globalThis.localStorage) {
  try { storage.setItem(KEY, JSON.stringify(state)); return true; } catch { return false; }
}

export function fitFor(state, input, scope) {
  const m = state.measure[input][scope];
  if (!m) return null;
  const points = [{ slider: m.slider, gain: gainFromTurn(input, m.turn) }];
  if (m.slider2 && m.turn2) points.push({ slider: m.slider2, gain: gainFromTurn(input, m.turn2) });
  return fitGain(points);
}

// The first speed tested is what he plays on now.
export function startGain(state, { input, drill, scope }) {
  const fit = fitFor(state, input, scope);
  const m = state.measure[input][scope];
  return fit.a + fit.b * (drill === "recoil" ? m.ads : m.slider);
}

const DRILLS = { aim: ["targets", "small", "track"], recoil: ["spray", "spray"] };
// Five speeds a drill, then three finer ones.
export const totalBlocks = (session) => DRILLS[session.drill].length * 8;

export function openSession(state, session, random = Math.random) {
  if (!state.sessions[session.id] || state.sessions[session.id].result) {
    const plan = makeBlocks(startGain(state, session), 1, DRILLS[session.drill], random);
    state.sessions[session.id] = { plan, first: plan.length, blocks: [], result: null };
  }
  return state.sessions[session.id];
}

export function recordBlock(run, session, score, random = Math.random) {
  run.blocks.push({ ...run.plan[run.blocks.length], score });
  if (run.blocks.length < run.plan.length) return;
  const pick = pickBest(level(run.blocks, run.first));
  if (run.plan.length === run.first) run.plan.push(...makeBlocks(pick.best, 2, DRILLS[session.drill], random, pick.edge));
  else run.result = pick;
}
