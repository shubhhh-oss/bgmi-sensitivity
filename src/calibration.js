// gain = how far the game turns for one unit of input:
// gyro: game degrees per phone degree. touch: game degrees per screen width.
const PHONE_TURN = 90; // the phone is turned along two sides of a book
const SWIPE_PART = 0.5; // the thumb goes from the middle to the edge

export function turnFromCompass(before, after, circles = 0) {
  return ((((after - before) % 360) + 360) % 360) + 360 * circles;
}

export const gainFromTurn = (input, turn) => turn / (input === "gyro" ? PHONE_TURN : SWIPE_PART);

export const turnFromGain = (input, gain) => gain * (input === "gyro" ? PHONE_TURN : SWIPE_PART);

// Match by feel: he sets the speed twice, once coming from slow and once from fast.
// The middle of the two cancels the pull of the starting point.
export function combineMatches([a, b]) {
  return { gain: Math.sqrt(a * b), apart: Math.max(a, b) / Math.min(a, b) - 1 };
}

// Only where the dial starts, never a result: an earlier match if there is one.
export function guessGain(input, slider, narrow, known = null) {
  const perPercent = known ? known.gain / known.slider : input === "gyro" ? 0.01 : 1.2;
  return slider * perPercent * narrow;
}

// One point assumes the slider is proportional. Two points check that.
export function fitGain(points) {
  const sorted = [...points].sort((p, q) => p.slider - q.slider);
  const low = sorted[0];
  const high = sorted.at(-1);
  if (low.slider === high.slider) return { a: 0, b: high.gain / high.slider, linear: true };
  const b = (high.gain - low.gain) / (high.slider - low.slider);
  const a = high.gain - b * high.slider;
  return { a, b, linear: b > 0 && Math.abs(a) <= 0.15 * high.gain };
}

export function sliderFor(gain, fit, max) {
  const raw = Math.round((gain - fit.a) / fit.b);
  return { value: Math.min(max, Math.max(1, raw)), capped: raw > max };
}

// anchors: [{zoom, value}] for tested scopes. Needs two, else the trend is unknown.
export function estimateScope(zoom, anchors) {
  if (anchors.length < 2) return null;
  const s = [...anchors].sort((p, q) => p.zoom - q.zoom);
  let i = s.findIndex((p) => p.zoom >= zoom);
  if (i === -1) i = s.length - 1;
  i = Math.max(1, i);
  const [p, q] = [s[i - 1], s[i]];
  const slope = Math.log(q.value / p.value) / Math.log(q.zoom / p.zoom);
  const value = q.value * (zoom / q.zoom) ** slope;
  if (zoom > q.zoom) return Math.min(q.value, Math.max(0.6 * q.value, value));
  if (zoom < p.zoom) return Math.min(1.5 * p.value, Math.max(p.value, value));
  return value;
}
