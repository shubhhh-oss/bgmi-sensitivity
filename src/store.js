import { fitGain, gainFromTurn } from "./calibration.js";
import { makeBlocks, pickBest } from "./search.js";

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

export function openSession(state, session, random = Math.random) {
  if (!state.sessions[session.id] || state.sessions[session.id].result) {
    state.sessions[session.id] = { plan: makeBlocks(startGain(state, session), 1, random), blocks: [], result: null };
  }
  return state.sessions[session.id];
}

export const TOTAL_BLOCKS = 16;

export function recordBlock(run, score, random = Math.random) {
  run.blocks.push({ gain: run.plan[run.blocks.length], score });
  if (run.blocks.length < run.plan.length) return;
  const pick = pickBest(run.blocks);
  if (run.plan.length < TOTAL_BLOCKS) run.plan.push(...makeBlocks(pick.best, 2, random, pick.edge));
  else run.result = pick;
}
