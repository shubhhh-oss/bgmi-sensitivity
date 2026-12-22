import { createBlock } from "./drills.js";
import { createIntegrator, hasRate } from "./motion.js";
import { drawRoom } from "./room.js";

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

// Runs tries until next() returns null. next() gives {drill, gain, name, hint, intro, warmup, after}.
// after: seconds left in this drill after the try, for the timer.
// onScore gets each finished, scored try. onEnd gets "done", "stopped" or "nogyro".
export function runRange({ input, view, next, onScore, onEnd }) {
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
    wait = current.intro ? 3.5 : 0.9;
    $("fire").hidden = !(current.drill === "targets" || current.drill === "small");
    say(current.intro ? current.name : "New speed", current.intro ? current.hint : "");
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
    if (e.target.closest("#stop")) return;
    if (input === "gyro" || e.target.closest("#fire")) {
      block?.shoot(cam);
      return;
    }
    if (finger) return;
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
      if (title.textContent === "Turn your phone sideways") say(current.name, current.hint);
      wait -= dt;
      cam = { yaw: 0, pitch: 0 };
      if (wait <= 0) {
        block = createBlock({ drill: current.drill, view });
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
    const left = current.after + (block ? block.left : 7);
    $("count").textContent = `${current.warmup ? "Warm-up" : "Time"} ${Math.ceil(left)}`;
    drawRoom(ctx, w, h, cam, view, block);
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
