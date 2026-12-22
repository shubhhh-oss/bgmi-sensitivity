import { estimateScope, sliderFor } from "./calibration.js";
import { ANCHORS, SLIDER } from "./scopes.js";
import { fitFor } from "./store.js";

const SCOPES = [
  { id: "tpp", name: "3rd person, no scope", zoom: 1, anchor: "none" },
  { id: "fpp", name: "1st person, no scope", zoom: 1, same: "tpp" },
  { id: "dot", name: "Red dot, holographic", zoom: 1.3, anchor: "dot" },
  { id: "x2", name: "2x scope", zoom: 2 },
  { id: "x3", name: "3x scope", zoom: 3, anchor: "x3" },
  { id: "x4", name: "4x scope", zoom: 4 },
  { id: "x6", name: "6x scope", zoom: 6, anchor: "x6" },
  { id: "x8", name: "8x scope", zoom: 8 },
];

function tested(state, input, drill, scope) {
  const result = state.sessions[`${input}-${drill}-${scope}`]?.result;
  const fit = fitFor(state, input, scope);
  if (!result || !fit) return null;
  const max = state.limits[input];
  const { value, capped } = sliderFor(result.best, fit, max);
  return {
    value, capped, edge: result.edge, status: "tested",
    low: sliderFor(result.low, fit, max).value, high: sliderFor(result.high, fit, max).value,
  };
}

const estimated = (value, max) =>
  value ? { value: Math.min(max, Math.max(1, Math.round(value))), status: "estimated" } : { value: null, status: "missing" };

function group(state, input, drill) {
  const max = state.limits[input];
  const found = Object.fromEntries(ANCHORS.map((a) => [a.id, tested(state, input, drill, a.id)]));
  if (drill === "recoil") {
    // Firing without a scope is not drilled: keep the same step as between Camera and ADS on red dot.
    const none = tested(state, input, "aim", "none");
    const dot = tested(state, input, "aim", "dot");
    if (none && dot && found.dot) found.none = estimated((none.value * found.dot.value) / dot.value, max);
  }
  // No scope is left out of the trend: it is a different camera from the scoped view.
  const points = ANCHORS.filter((a) => a.id !== "none" && found[a.id]).map((a) => ({ zoom: a.zoom, value: found[a.id].value }));
  const rows = {};
  return SCOPES.map((s) => {
    const row = s.same ? estimated(rows[s.same].value, max)
      : (s.anchor && found[s.anchor]) || (s.id === "tpp" ? estimated(null) : estimated(estimateScope(s.zoom, points), max));
    rows[s.id] = row;
    return { ...row, scope: s.id, name: s.name };
  });
}

// Groups in the order of the game's menu. Untested groups are left out.
export function buildTable(state) {
  const out = [];
  for (const input of ["touch", "gyro"]) {
    for (const drill of ["aim", "recoil"]) {
      if (!ANCHORS.some((a) => tested(state, input, drill, a.id))) continue;
      const rows = group(state, input, drill);
      if (input === "touch" && drill === "aim" && rows[0].value) {
        out.push({ name: "Free look", input, rows: [{ ...estimated(rows[0].value, state.limits.touch), scope: "look", name: "3rd person, 1st person" }] });
      }
      out.push({ name: SLIDER[input][drill], input, rows });
    }
  }
  for (const g of out) {
    for (const row of g.rows) {
      row.key = `${g.name}/${row.scope}`;
      if (row.value) row.value = Math.min(state.limits[g.input], Math.max(1, Math.round(row.value * 1.05 ** (state.adjust[row.key] ?? 0))));
    }
  }
  return out;
}

// feel: "fast" lowers the value by one 5% step, "slow" raises it.
export function adjust(state, key, feel) {
  state.adjust[key] = (state.adjust[key] ?? 0) + (feel === "fast" ? -1 : 1);
}
