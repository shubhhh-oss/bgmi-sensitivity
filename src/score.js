const clamp = (v) => Math.min(100, Math.max(0, v));

// rate: hits a second that would score 100. Time since the last hit counts as part
// of the next one, so the score is smoother than a whole number of hits.
export function scoreShots({ hits, shots, lastHit, time, rate }) {
  if (!hits) return 0;
  const part = Math.min(0.9, (time - lastHit) / (lastHit / hits));
  return clamp((100 * (hits + part)) / time / rate) * Math.sqrt(hits / shots);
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
