import { expect, test } from "bun:test";
import { createIntegrator, toAim } from "../src/motion.js";

test("landscape, phone top on the left", () => {
  expect(toAim({ alpha: -10, beta: 0, gamma: 0 }, 90)).toEqual({ right: 10, up: 0 });
  expect(toAim({ alpha: 0, beta: -10, gamma: 0 }, 90)).toEqual({ right: 0, up: 10 });
});
test("landscape, phone top on the right", () => {
  expect(toAim({ alpha: 10, beta: 0, gamma: 0 }, 270)).toEqual({ right: 10, up: 0 });
  expect(toAim({ alpha: 0, beta: 10, gamma: 0 }, 270)).toEqual({ right: 0, up: 10 });
});
test("adds up a 45 degree turn", () => {
  const i = createIntegrator();
  for (let t = 0; t <= 1000; t += 20) i.add({ alpha: -45, beta: 0 }, 90, t);
  expect(i.total().right).toBeCloseTo(45, 5);
});
test("ignores missing readings and long pauses", () => {
  const i = createIntegrator();
  i.add({ alpha: null, beta: null }, 90, 0);
  i.add(null, 90, 10);
  i.add({ alpha: -45, beta: 0 }, 90, 20);
  i.add({ alpha: -45, beta: 0 }, 90, 5000);
  expect(i.total().right).toBe(0);
});
