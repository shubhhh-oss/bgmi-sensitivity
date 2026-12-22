import { sliderFor, turnFromCompass } from "./calibration.js";
import { runRange, startGyro } from "./range.js";
import { adjust, buildTable } from "./results.js";
import { ANCHORS, SESSIONS, SLIDER, anchor, viewWidth } from "./scopes.js";
import { fitFor, load, openSession, recordBlock, save, startGain, TOTAL_BLOCKS } from "./store.js";

const page = document.getElementById("page");
const state = load();
state.draft ??= {};
const keep = () => save(state);

// Small helper: el("p", {class: "x"}, "text", child). Text is never read as markup.
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (key in node && key !== "list") node[key] = value;
    else node.setAttribute(key, value);
  }
  if (props.class) node.className = props.class;
  node.append(...children.filter((c) => c != null && c !== false));
  return node;
}
function show(...nodes) {
  page.replaceChildren(...nodes.filter(Boolean));
  page.hidden = false;
  page.scrollTop = 0;
}
const back = () => el("button", { class: "plain", onclick: home }, "Back");
const top = (title) => el("div", { class: "top" }, el("h1", {}, title), back());

const inputName = { gyro: "Gyro", touch: "Touch" };
const drillName = { aim: "aim", recoil: "recoil" };
const sessionName = (s) => `${anchor(s.scope).name}, ${drillName[s.drill]}`;

function steps() {
  return ["gyro", "touch"].flatMap((input) => [
    ...ANCHORS.map((a) => ({
      input, title: `Measure ${a.name.toLowerCase()}`, ready: true, done: !!state.measure[input][a.id],
      status: state.measure[input][a.id] ? "Done" : "", open: () => measure(input, a.id),
    })),
    ...SESSIONS.filter((s) => s.input === input).map((s) => {
      const run = state.sessions[s.id];
      return {
        input, title: sessionName(s), ready: !!state.measure[input][s.scope], done: !!run?.result,
        status: run?.result ? "Done" : run ? `${run.blocks.length} of ${TOTAL_BLOCKS}` : state.measure[input][s.scope] ? "" : "Measure first",
        open: () => intro(s),
      };
    }),
  ]);
}

function home() {
  const all = steps();
  const next = all.find((s) => !s.done);
  const list = (input) => el("div", { class: "steps" }, ...all.filter((s) => s.input === input).map((s) =>
    el("button", { disabled: !s.ready, onclick: s.open }, el("span", {}, s.title), el("span", {}, s.status))));
  const started = all.some((s) => s.done);
  show(
    el("h1", {}, "Find your BGMI sensitivity"),
    el("p", {}, started ? "Your progress is saved on this phone. Stop and continue whenever you like."
      : "First measure how your game turns, then do short drills. Gyro comes first, touch after. Your progress is saved on this phone."),
    el("div", { class: "actions" },
      next && el("button", { onclick: next.open }, `${started ? "Continue" : "Start"}: ${inputName[next.input].toLowerCase()}, ${next.title.toLowerCase()}`),
      buildTable(state).length ? el("button", { class: next ? "plain" : "", onclick: results }, "Results") : null),
    el("h2", {}, "Gyro"), list("gyro"),
    el("h2", {}, "Touch"), list("touch"),
  );
}

function measure(input, scope) {
  const id = `${input}-${scope}`;
  const name = anchor(scope).name;
  const saved = state.measure[input][scope];
  const draft = (state.draft[id] ??= saved?.form ? { ...saved.form } : {});
  const max = state.limits[input];
  const plain = scope === "none";
  const error = el("p", { class: "error", role: "alert" });

  // Every key press is saved, because Safari may reload the page while he is in the game.
  const field = (key, label, hint = "") => el("label", {}, label,
    el("input", { type: "text", inputMode: "decimal", autocomplete: "off", value: draft[key] ?? "", placeholder: hint,
      oninput: (e) => { draft[key] = e.target.value; keep(); update(); } }));
  const circles = (key) => el("label", {}, "Extra full circles",
    el("select", { onchange: (e) => { draft[key] = e.target.value; keep(); update(); } },
      ...[0, 1, 2, 3].map((n) => el("option", { value: String(n), selected: String(n) === (draft[key] ?? "0") }, n === 0 ? "None" : String(n)))));
  const number = (key) => {
    const v = Number.parseFloat(String(draft[key] ?? "").replace(",", "."));
    return Number.isFinite(v) ? v : null;
  };
  const turn = (n) => {
    const [a, b] = [number(`before${n}`), number(`after${n}`)];
    return a === null || b === null ? null : turnFromCompass(a, b, Number(draft[`circles${n}`] ?? 0));
  };
  function update() {
    const t = turn("");
    error.textContent = t ? `The game turned ${Math.round(t)}°.` : "";
  }
  function done() {
    const slider = number("slider");
    const ads = number("ads");
    const t = turn("");
    const wrong = (v) => v === null || v < 1 || v > number("limit");
    draft.limit ??= String(max);
    if (number("limit") === null || number("limit") < 50) return void (error.textContent = "Enter the highest value the slider allows.");
    if (wrong(slider)) return void (error.textContent = `Enter your ${SLIDER[input].aim} value, from 1 to ${draft.limit}.`);
    if (!plain && wrong(ads)) return void (error.textContent = `Enter your ${SLIDER[input].recoil} value, from 1 to ${draft.limit}.`);
    if (!t || t < 2) return void (error.textContent = "Enter the compass number before and after the turn.");
    const entry = { slider, ads: ads ?? slider, turn: t, form: { ...draft } };
    const t2 = turn("2");
    if (plain && number("slider2") && t2 && number("slider2") !== slider) Object.assign(entry, { slider2: number("slider2"), turn2: t2 });
    state.limits[input] = number("limit");
    state.measure[input][scope] = entry;
    keep();
    const fit = fitFor(state, input, scope);
    if (!(fit.b > 0)) {
      delete state.measure[input][scope];
      keep();
      error.textContent = "The higher slider value should turn further. Check both measurements.";
      return;
    }
    home();
  }

  const open = plain ? "Stand still without a scope." : `Open the ${name.toLowerCase()} and keep it open.`;
  const how = input === "gyro" ? [
    `In BGMI, go to Training Ground. ${open} Gyro must be on.`,
    "Put a book flat on the table. Stand your phone on its long edge with its back against the near side of the book, screen facing you.",
    "Read the compass number at the top of the game. N is 0, E is 90, S is 180, W is 270.",
    "Slowly turn the phone right, as you do to aim right, until its back is against the left side of the book. That is a quarter turn.",
    "Read the compass number again.",
  ] : [
    `In BGMI, go to Training Ground. ${open} Turn gyro off for this.`,
    "Read the compass number at the top of the game. N is 0, E is 90, S is 180, W is 270.",
    "Put your thumb in the middle of the screen and drag once, slowly, to the right edge.",
    "Read the compass number again.",
  ];
  draft.limit ??= String(max);
  show(
    top(`${inputName[input]}: measure ${name.toLowerCase()}`),
    el("ol", {}, ...how.map((t) => el("li", {}, t))),
    el("div", { class: "fields" },
      field("slider", `${SLIDER[input].aim}, ${name.toLowerCase()} (%)`),
      plain ? null : field("ads", `${SLIDER[input].recoil}, ${name.toLowerCase()} (%)`),
      field("before", "Compass before"), field("after", "Compass after"), circles("circles"),
      plain ? field("limit", "Highest slider value (%)") : null),
    plain ? el("details", {}, el("summary", {}, "Check a second value (optional)"),
      el("p", {}, "Set the same slider to about half, repeat the turn, then put it back. This checks that the slider is even."),
      el("div", { class: "fields" }, field("slider2", "Second slider value (%)"), field("before2", "Compass before"), field("after2", "Compass after"), circles("circles2"))) : null,
    error,
    el("div", { class: "actions" }, el("button", { onclick: done }, "Save")),
  );
  update();
}

const hints = {
  gyro: { aim: "Tilt your phone to put the crosshair on each target, then follow it.", recoil: "Tilt your phone to keep the crosshair on the target while it fires." },
  touch: { aim: "Drag to put the crosshair on each target, then follow it.", recoil: "Drag to keep the crosshair on the target while it fires." },
};

function intro(session, problem = "") {
  const run = state.sessions[session.id];
  const again = !!run?.result;
  const go = async () => {
    if (session.input === "gyro") {
      const trouble = await startGyro();
      if (trouble) return intro(session, trouble);
    }
    drill(session);
  };
  show(
    top(`${inputName[session.input]}: ${sessionName(session).toLowerCase()}`),
    el("p", {}, hints[session.input][session.drill]),
    el("p", {}, `${TOTAL_BLOCKS} short tries, about 3 minutes. The speed changes each time and stays hidden, so play naturally. Hold the phone as you do in a match.`),
    problem && el("p", { class: "error", role: "alert" }, problem),
    again && el("p", {}, `Your last result: ${resultText(session)} Starting again replaces it.`),
    el("div", { class: "actions" }, el("button", { onclick: go }, run && !again ? "Continue" : again ? "Test again" : "Start")),
  );
}

function resultText(session) {
  const { result } = state.sessions[session.id];
  const fit = fitFor(state, session.input, session.scope);
  const of = (gain) => sliderFor(gain, fit, state.limits[session.input]);
  const best = of(result.best);
  return `${SLIDER[session.input][session.drill]} ${best.value}%, good from ${of(result.low).value} to ${of(result.high).value}.` +
    (best.capped ? " You aim better faster than the slider allows, so this is its limit." : "") +
    (!best.capped && result.edge ? " Your best may be further out. Set this value, measure again and repeat the drill." : "");
}

function drill(session) {
  const run = openSession(state, session);
  keep();
  let warm = 0;
  page.hidden = true;
  runRange({
    input: session.input, drill: session.drill, view: viewWidth(anchor(session.scope).zoom),
    bigTurn: session.input === "touch" && session.scope === "none", hint: hints[session.input][session.drill],
    next() {
      if (run.result) return null;
      if (warm < 1) { warm++; return { gain: startGain(state, session), label: "Not scored", warmup: true }; }
      return { gain: run.plan[run.blocks.length], label: `${run.blocks.length + 1} of ${TOTAL_BLOCKS}` };
    },
    onScore(score) { recordBlock(run, score); keep(); },
    onEnd(why) {
      if (why === "nogyro") return intro(session, "No gyro readings arrived. Close this page, open it again and choose Allow.");
      if (why === "stopped") return home();
      const next = steps().find((s) => !s.done);
      show(
        el("h1", {}, sessionName(session)),
        el("p", {}, resultText(session)),
        el("div", { class: "actions" },
          next && el("button", { onclick: next.open }, `Next: ${inputName[next.input].toLowerCase()}, ${next.title.toLowerCase()}`),
          el("button", { class: "plain", onclick: home }, "All steps")),
      );
    },
  });
}

function results() {
  const table = buildTable(state);
  const uneven = ["gyro", "touch"].some((i) => fitFor(state, i, "none")?.linear === false);
  const change = (key, feel) => {
    adjust(state, key, feel);
    keep();
    const at = page.scrollTop;
    results();
    page.scrollTop = at;
  };
  const note = (r) => r.status === "missing" ? "Needs more drills"
    : r.status === "estimated" ? "Estimated" : `Tested, good from ${r.low} to ${r.high}${r.capped ? ", slider limit" : ""}`;
  const copy = el("button", { class: "plain", onclick: async () => {
    const text = table.map((g) => `${g.name}\n${g.rows.filter((r) => r.value).map((r) => `${r.name}: ${r.value}% (${r.status})`).join("\n")}`).join("\n\n");
    try { await navigator.clipboard.writeText(text); copy.textContent = "Copied"; } catch { copy.textContent = "Take a screenshot instead"; }
  } }, "Copy all");
  show(
    top("Your sensitivity"),
    el("p", {}, "Set these in BGMI and play a match. If one feels too fast, tap minus. If it feels too slow, tap plus."),
    uneven && el("p", {}, "Your sliders are not perfectly even. If a value is far from your old one, set it, measure again and repeat that drill."),
    ...table.flatMap((g) => [el("h2", {}, g.name), el("div", {}, ...g.rows.map((r) => el("div", { class: "row" },
      el("div", {}, r.name, el("small", {}, note(r))),
      el("strong", {}, r.value ? `${r.value}%` : "–"),
      r.value ? el("button", { class: "plain", "aria-label": `${g.name}, ${r.name}: too fast`, onclick: () => change(r.key, "fast") }, "−") : null,
      r.value ? el("button", { class: "plain", "aria-label": `${g.name}, ${r.name}: too slow`, onclick: () => change(r.key, "slow") }, "+") : null)))]),
    el("div", { class: "actions" }, copy),
  );
}

home();
