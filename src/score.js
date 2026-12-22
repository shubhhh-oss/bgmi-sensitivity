const clamp = (v) => Math.min(100, Math.max(0, v));

// time: seconds to settle on the target, or null if it was missed.
// overshoot: how far past the target, as a part of the distance to it.
export function scoreFlick({ time, limit, overshoot }) {
  if (time === null) return 0;
  return clamp(100 * (1 - (time - 0.2) / (limit - 0.2)) - 25 * Math.min(1, overshoot / 0.25));
}

// samples: [{error, dt}], with error measured in target sizes. Used for tracking and recoil.
export function scoreHold(samples) {
  let sum = 0;
  let time = 0;
  for (const { error, dt } of samples) {
    sum += dt / (1 + (error / 2) ** 2);
    time += dt;
  }
  return time ? clamp((100 * sum) / time) : 0;
}
