import { createIntegrator, hasRate, toAim } from "./motion.js";

const $ = (id) => document.getElementById(id);
const canvas = $("view");
const ctx = canvas.getContext("2d");
const total = createIntegrator();
const view = createIntegrator();
const times = [];
let swipe = 0;
let drag = null;
let step = null;
let startedAt = 0;
let settling = false;
let stillSince = null;
let results = [];

function screenAngle() {
  const angle = ((window.orientation ?? screen.orientation?.angle ?? 0) + 360) % 360;
  // Some frames always report 0. A wide screen on a phone means landscape.
  return angle % 180 === 0 && innerWidth > innerHeight ? 90 : angle;
}

let safari = "not asked";
const details = () =>
  `Safari: ${safari}. Readings: ${times.length}. Screen: ${innerWidth} x ${innerHeight}, angle ${screenAngle()}.`;

const describe = ({ right, up }) =>
  `${Math.abs(right).toFixed(0)}° ${right < 0 ? "left" : "right"}, ${Math.abs(up).toFixed(0)}° ${up < 0 ? "down" : "up"}`;

const steps = [
  { title: "Hold still", text: "Keep the phone as still as you can for 3 seconds.",
    done: (age) => age > 3000,
    result: () => {
      const t = total.total();
      const drift = Math.hypot(t.right, t.up);
      const seconds = (times.at(-1) - times[0]) / 1000;
      const hz = seconds > 0 ? Math.round((times.length - 1) / seconds) : 0;
      return [
        { name: "Gyro speed", value: `${hz} readings a second`, ok: hz >= 50 },
        { name: "Movement when still", value: `${drift.toFixed(1)}°`, ok: drift < 3 },
      ];
    } },
  { title: "Turn right", text: "Turn the phone to the right, as you do to aim right in BGMI.",
    done: () => Math.abs(total.total().right) > 25 || Math.abs(total.total().up) > 25,
    result: () => {
      const t = total.total();
      return [{ name: "Aim right", value: describe(t), ok: t.right > 20 && t.right > 2 * Math.abs(t.up) }];
    } },
  { title: "Aim up", text: "Tilt the phone as you do to aim up in BGMI.",
    done: () => Math.abs(total.total().right) > 20 || Math.abs(total.total().up) > 20,
    result: () => {
      const t = total.total();
      return [{ name: "Aim up", value: describe(t), ok: t.up > 15 && t.up > 2 * Math.abs(t.right) }];
    } },
  { title: "Swipe", text: "Swipe right with your aiming thumb, on the right half of the screen.",
    done: () => !drag && Math.abs(swipe) > 60,
    result: () => [{ name: "Touch", value: `${Math.round((swipe / innerWidth) * 100)}% of the screen`, ok: swipe > 60 }] },
];

function show(title, text) {
  $("title").textContent = title;
  $("text").textContent = text;
}

// The movement back to the middle must not count towards the next step.
function settle(index) {
  step = index;
  settling = true;
  stillSince = null;
  show("Back to the middle", "Point the phone back where you started and hold it still.");
}

function begin(index) {
  step = index;
  settling = false;
  total.reset();
  times.length = 0;
  swipe = 0;
  startedAt = performance.now();
  show(steps[index].title, steps[index].text);
}

function finish() {
  step = null;
  const passed = results.every((r) => r.ok);
  show(passed ? "Your phone works" : "Something needs a fix",
    passed ? "Now turn the phone the other way round and run it once more." : "Copy the results and send them to Claude.");
  $("results").replaceChildren(...results.map((r) => {
    const li = document.createElement("li");
    const name = document.createElement("span");
    const value = document.createElement("span");
    name.textContent = r.name;
    value.textContent = `${r.value}, ${r.ok ? "good" : "problem"}`;
    li.append(name, value);
    return li;
  }));
  $("results").hidden = false;
  $("copy").hidden = false;
  $("go").textContent = "Run again";
  $("go").hidden = false;
}

function fail(title, text) {
  step = null;
  settling = false;
  show(title, text);
  $("details").textContent = details();
  $("details").hidden = false;
  $("go").textContent = "Try again";
  $("go").hidden = false;
}

function onMotion(event) {
  if (!hasRate(event.rotationRate)) return;
  const now = event.timeStamp;
  times.push(now);
  if (times.length > 600) times.shift();
  total.add(event.rotationRate, screenAngle(), now);
  view.add(event.rotationRate, screenAngle(), now);
  if (settling) {
    const speed = toAim(event.rotationRate, screenAngle());
    const place = view.total();
    const ready = Math.hypot(speed.right, speed.up) < 10 && Math.hypot(place.right, place.up) < 12;
    if (!ready) stillSince = null;
    else if (stillSince === null) stillSince = now;
    else if (now - stillSince > 500) begin(step);
  }
}

$("go").addEventListener("click", async () => {
  $("go").hidden = true;
  $("copy").hidden = true;
  $("copy").textContent = "Copy results";
  $("results").hidden = true;
  $("details").hidden = true;
  results = [];
  if (!window.isSecureContext) {
    return fail("Secure page needed", "Gyro works only on an https address.");
  }
  if (typeof DeviceMotionEvent === "undefined") {
    return fail("No gyro here", "Open this page in Safari on your iPhone.");
  }
  // Safari must be asked first, directly from the tap, or it refuses to ask.
  let answer = "granted";
  try {
    if (DeviceMotionEvent.requestPermission) answer = await DeviceMotionEvent.requestPermission();
  } catch (error) {
    answer = `${error.name}: ${error.message}`;
  }
  safari = answer;
  if (answer !== "granted") {
    return fail("Safari did not allow motion", "Close this tab, open the link again, tap Start and choose Allow.");
  }
  window.addEventListener("devicemotion", onMotion);
  view.reset();
  $("live").hidden = false;
  begin(0);
});

$("copy").addEventListener("click", async () => {
  const lines = results.map((r) => `${r.name}: ${r.value} (${r.ok ? "good" : "problem"})`);
  lines.push(details());
  try {
    await navigator.clipboard.writeText(lines.join("\n"));
    $("copy").textContent = "Copied";
  } catch {
    $("copy").textContent = "Take a screenshot instead";
  }
});

addEventListener("pointerdown", (e) => {
  if (e.target.closest("button") || drag) return;
  drag = { id: e.pointerId, x: e.clientX };
  swipe = 0;
});
addEventListener("pointermove", (e) => {
  if (drag?.id === e.pointerId) swipe = e.clientX - drag.x;
});
const release = (e) => { if (drag?.id === e.pointerId) drag = null; };
addEventListener("pointerup", release);
addEventListener("pointercancel", release);

function resize() {
  const d = devicePixelRatio || 1;
  canvas.width = innerWidth * d;
  canvas.height = innerHeight * d;
  ctx.setTransform(d, 0, 0, d, 0, 0);
}
addEventListener("resize", resize);
resize();

function draw() {
  const w = innerWidth;
  const h = innerHeight;
  const { right, up } = view.total();
  const scale = w / 80; // the screen shows 80 degrees
  ctx.clearRect(0, 0, w, h);
  ctx.strokeStyle = "#2a2a2a";
  ctx.lineWidth = 1;
  ctx.beginPath();
  const gap = 10 * scale;
  const ox = (((w / 2 - right * scale) % gap) + gap) % gap;
  const oy = (((h / 2 + up * scale) % gap) + gap) % gap;
  for (let x = ox; x < w; x += gap) { ctx.moveTo(x, 0); ctx.lineTo(x, h); }
  for (let y = oy; y < h; y += gap) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
  ctx.stroke();
  ctx.strokeStyle = "#f4f4f4";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(w / 2 - 10, h / 2); ctx.lineTo(w / 2 + 10, h / 2);
  ctx.moveTo(w / 2, h / 2 - 10); ctx.lineTo(w / 2, h / 2 + 10);
  ctx.stroke();
  $("live").textContent = describe({ right, up });

  if (step !== null && !settling) {
    const age = performance.now() - startedAt;
    if (step < 3 && age > 2500 && times.length === 0) {
      fail("No gyro readings", "Motion was allowed but nothing arrived.");
    } else if (age > 600 && steps[step].done(age)) {
      results.push(...steps[step].result());
      if (step === 1 || step === 2) settle(step + 1);
      else if (step + 1 < steps.length) begin(step + 1);
      else finish();
    }
  }
  requestAnimationFrame(draw);
}
draw();
