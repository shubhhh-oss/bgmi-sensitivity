const COARSE = [0.6, 0.8, 1, 1.25, 1.6];
const FINE = [0.88, 1, 1.12];

function shuffle(list, random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// One set of speeds for each drill, each in its own order, so getting better or tired hits all speeds alike.
// edge: -1 or 1 when the best speed was at the slow or fast end, so look further there.
export function makeBlocks(centre, round, drills, random = Math.random, edge = 0) {
  const factors = round === 1 ? COARSE : edge ? [1, 1.25, 1.55].map((f) => f ** edge) : FINE;
  return drills.flatMap((drill) => shuffle(factors, random).map((f) => ({ drill, gain: centre * f })));
}

// Some drills give higher scores than others. In the first round every drill meets the
// same speeds, so its average there shows how easy that drill is.
export function level(blocks, first) {
  const mean = (list) => list.reduce((t, b) => t + b.score, 0) / list.length;
  const start = blocks.slice(0, first);
  const all = mean(start);
  return blocks.map((b) => ({ gain: b.gain, score: b.score - mean(start.filter((s) => s.drill === b.drill)) + all }));
}

// Least squares for y = a + b x + c x^2, with x = ln(gain) around its mean.
function parabola(points) {
  const mean = points.reduce((t, p) => t + Math.log(p.gain), 0) / points.length;
  const m = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
  for (const p of points) {
    const x = Math.log(p.gain) - mean;
    const row = [1, x, x * x];
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) m[i][j] += row[i] * row[j];
      m[i][3] += row[i] * p.score;
    }
  }
  for (let i = 0; i < 3; i++) {
    let top = i;
    for (let k = i + 1; k < 3; k++) if (Math.abs(m[k][i]) > Math.abs(m[top][i])) top = k;
    [m[i], m[top]] = [m[top], m[i]];
    if (Math.abs(m[i][i]) < 1e-12) return null;
    for (let k = 0; k < 3; k++) {
      if (k === i) continue;
      const f = m[k][i] / m[i][i];
      for (let j = i; j < 4; j++) m[k][j] -= f * m[i][j];
    }
  }
  const [a, b, c] = m.map((r, i) => r[3] / r[i]);
  return { mean, a, b, c, at: (g) => { const x = Math.log(g) - mean; return a + b * x + c * x * x; } };
}

export function pickBest(points) {
  const gains = points.map((p) => p.gain);
  const min = Math.min(...gains);
  const max = Math.max(...gains);
  const fit = parabola(points);
  if (!fit) return { best: gains[0], low: min, high: max, edge: 0 };
  const peak = fit.c < 0 ? Math.exp(fit.mean - fit.b / (2 * fit.c)) : fit.at(max) > fit.at(min) ? Infinity : 0;
  const best = Math.min(max, Math.max(min, peak));
  const edge = peak <= min ? -1 : peak >= max ? 1 : 0;
  // Good range: speeds that score within 5% of the best one.
  const floor = fit.at(best) - 0.05 * Math.abs(fit.at(best));
  let low = best;
  let high = best;
  while (low > min && fit.at(low / 1.01) >= floor) low /= 1.01;
  while (high < max && fit.at(high * 1.01) >= floor) high *= 1.01;
  return { best, low: Math.max(min, low), high: Math.min(max, high), edge };
}
