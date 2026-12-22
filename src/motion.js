// Turns phone rotation into aim movement for any screen direction.
// rate: rotationRate from devicemotion, degrees per second. WebKit reports
// alpha, beta, gamma as rotation about the device x, y and z axes.
// angle: 0, 90, 180 or 270, how far the screen is turned from portrait.
export function toAim(rate, angle) {
  const t = (angle * Math.PI) / 180;
  const s = Math.round(Math.sin(t));
  const c = Math.round(Math.cos(t));
  const aboutUp = rate.alpha * s + rate.beta * c;
  const aboutRight = rate.alpha * c - rate.beta * s;
  return { right: 0 - aboutUp, up: aboutRight + 0 }; // + 0 avoids -0
}

export function hasRate(rate) {
  return !!rate && Number.isFinite(rate.alpha) && Number.isFinite(rate.beta);
}

const MAX_GAP_MS = 100;

export function createIntegrator() {
  let last = null;
  let right = 0;
  let up = 0;
  return {
    add(rate, angle, timeMs) {
      if (!hasRate(rate)) return;
      const gap = last === null ? 0 : timeMs - last;
      last = timeMs;
      // A long gap means the page was paused, so that movement is unknown.
      if (gap <= 0 || gap > MAX_GAP_MS) return;
      const aim = toAim(rate, angle);
      right += (aim.right * gap) / 1000;
      up += (aim.up * gap) / 1000;
    },
    total: () => ({ right, up }),
    reset() { last = null; right = 0; up = 0; },
  };
}
