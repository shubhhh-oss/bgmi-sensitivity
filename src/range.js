import { createBlock, project } from "./drills.js";
import { createIntegrator, hasRate } from "./motion.js";

const $ = (id) => document.getElementById(id);
const phone = createIntegrator();
let readings = 0;
let listening = false;

export function screenAngle() {
  const angle = ((window.orientation ?? screen.orientation?.angle ?? 0) + 360) % 360;
  return angle % 180 === 0 && innerWidth > innerHeight ? 90 : angle;
}

// Call directly from a tap. Returns null when gyro is ready, else what to tell him.
export async function startGyro() {
  if (typeof DeviceMotionEvent === "undefined") return "This device has no gyro. Open the page on your phone.";
  try {
    if (DeviceMotionEvent.requestPermission && (await DeviceMotionEvent.requestPermission()) !== "granted") {
      return "Motion is not allowed. Close this page, open it again and choose Allow.";
    }
  } catch (error) {
    return `Motion is not allowed. ${error.message}`;
  }
  if (!listening) {
    listening = true;
    addEventListener("devicemotion", (e) => {
      if (!hasRate(e.rotationRate)) return;
      readings++;
      phone.add(e.rotationRate, screenAngle(), e.timeStamp);
    });
  }
  return null;
}

function drawRange(ctx, w, h, cam, view, block) {
  ctx.fillStyle = "#0b0b0b";
  ctx.fillRect(0, 0, w, h);
  const step = view > 40 ? 10 : view > 20 ? 5 : 2;
  const at = (yaw, pitch) => project(yaw, pitch, cam, view, w, h);
  const line = (points) => {
    let pen = false;
    for (const p of points) {
      if (!p) { pen = false; continue; }
      if (pen) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y);
      pen = true;
    }
  };
  const around = (centre, reach) => {
    const out = [];
    for (let v = Math.floor((centre - reach) / step) * step; v <= centre + reach; v += step) out.push(v);
    return out;
  };
  const yaws = around(cam.yaw, view * 0.8);
  const pitches = around(cam.pitch, view * 0.6).filter((p) => Math.abs(p) <= 80);
  ctx.lineWidth = 1;
  ctx.strokeStyle = "#2c2c2c";
  ctx.beginPath();
  for (const y of yaws) line(pitches.map((p) => at(y, p)));
  for (const p of pitches) if (p !== 0) line(yaws.map((y) => at(y, p)));
  ctx.stroke();
  ctx.strokeStyle = "#7a7a7a"; // the horizon
  ctx.beginPath();
  line(yaws.map((y) => at(y, 0)));
  ctx.stroke();

  if (block) {
    const spot = at(block.target.yaw, block.target.pitch);
    const radius = (block.size / view) * w;
    if (spot && spot.x > -radius && spot.x < w + radius && spot.y > -radius && spot.y < h + radius) {
      ctx.fillStyle = "#f4f4f4";
      ctx.beginPath();
      ctx.arc(spot.x, spot.y, radius, 0, 7);
      ctx.fill();
    } else {
      const right = spot ? spot.x > w / 2 : block.target.yaw > cam.yaw;
      const dir = right ? 1 : -1;
      const x = right ? w - 70 : 70;
      const y = spot ? Math.min(h - 40, Math.max(40, spot.y)) : h / 2;
      ctx.strokeStyle = "#f4f4f4";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x - 8 * dir, y - 14); ctx.lineTo(x + 8 * dir, y); ctx.lineTo(x - 8 * dir, y + 14);
      ctx.stroke();
    }
  }
  ctx.save(); // difference keeps the crosshair visible on the white target
  ctx.globalCompositeOperation = "difference";
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 2;
  ctx.beginPath();
  const g = block?.firing ? 7 : 4;
  for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    ctx.moveTo(w / 2 + x * g, h / 2 + y * g);
    ctx.lineTo(w / 2 + x * (g + 9), h / 2 + y * (g + 9));
  }
  ctx.stroke();
  ctx.restore();
}

// Runs tries until next() returns null. next() gives {gain, label, warmup}.
// onScore gets each finished, scored try. onEnd gets "done", "stopped" or "nogyro".
export function runRange({ input, drill, view, bigTurn, hint, next, onScore, onEnd }) {
  const canvas = $("view");
  const ctx = canvas.getContext("2d");
  const range = $("range");
  const [title, text] = $("message").children;
  let block = null;
  let current = null;
  let cam = { yaw: 0, pitch: 0 };
  let wait = 0;
  let last = null;
  let frame = 0;
  let seen = phone.total();
  let finger = null;
  let moved = { x: 0, y: 0 };
  let quiet = 0;
  let count = readings;

  const say = (a, b = "") => { title.textContent = a; text.textContent = b; };
  function prepare() {
    current = next();
    if (!current) return end("done");
    block = null;
    wait = current.warmup ? 3.5 : 1.3;
    $("count").textContent = current.label;
    say(current.warmup ? "Warm-up" : "Ready", current.warmup ? hint : "");
  }
  function end(why) {
    cancelAnimationFrame(frame);
    range.removeEventListener("pointerdown", down);
    range.removeEventListener("pointermove", move);
    range.removeEventListener("pointerup", up);
    range.removeEventListener("pointercancel", up);
    document.removeEventListener("visibilitychange", hidden);
    $("stop").onclick = null;
    range.hidden = true;
    onEnd(why);
  }
  const down = (e) => {
    if (finger || e.target.closest("button")) return;
    finger = { id: e.pointerId, x: e.clientX, y: e.clientY };
  };
  const move = (e) => {
    if (finger?.id !== e.pointerId) return;
    moved.x += e.clientX - finger.x;
    moved.y += e.clientY - finger.y;
    finger.x = e.clientX;
    finger.y = e.clientY;
  };
  const up = (e) => { if (finger?.id === e.pointerId) finger = null; };
  const hidden = () => { if (document.hidden) end("stopped"); };

  function tick(now) {
    frame = requestAnimationFrame(tick);
    const w = innerWidth;
    const h = innerHeight;
    const d = devicePixelRatio || 1;
    if (canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)) {
      canvas.width = Math.round(w * d);
      canvas.height = Math.round(h * d);
    }
    ctx.setTransform(d, 0, 0, d, 0, 0);
    const dt = last === null ? 0 : Math.min(0.05, (now - last) / 1000);
    last = now;

    const place = phone.total();
    const turn = input === "gyro"
      ? { right: place.right - seen.right, up: place.up - seen.up }
      : { right: moved.x / w, up: -moved.y / w };
    seen = place;
    moved = { x: 0, y: 0 };
    if (input === "gyro") {
      quiet = readings === count ? quiet + dt : 0;
      count = readings;
      if (quiet > 2.5) return end("nogyro");
    }

    if (w < h) {
      block = null;
      wait = Math.max(wait, 1.3);
      say("Turn your phone sideways");
    } else if (!block) {
      if (title.textContent === "Turn your phone sideways") say("Ready");
      wait -= dt;
      cam = { yaw: 0, pitch: 0 };
      if (wait <= 0) {
        block = createBlock({ drill, view, bigTurn });
        say("");
      }
    } else {
      cam.yaw += turn.right * current.gain;
      cam.pitch = Math.min(85, Math.max(-85, cam.pitch + turn.up * current.gain));
      block.update(dt, cam);
      if (block.done) {
        if (!current.warmup) onScore(block.score);
        prepare();
        if (range.hidden) return;
      }
    }
    drawRange(ctx, w, h, cam, view, block);
  }

  range.hidden = false;
  range.addEventListener("pointerdown", down);
  range.addEventListener("pointermove", move);
  range.addEventListener("pointerup", up);
  range.addEventListener("pointercancel", up);
  document.addEventListener("visibilitychange", hidden);
  $("stop").onclick = () => end("stopped");
  prepare();
  frame = requestAnimationFrame(tick);
}
