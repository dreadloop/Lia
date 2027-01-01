// Runs one task or the whole tour: shows the text, outlines where to look, and
// moves on when the visitor has done it. It only watches Lia. It never blocks
// a click or a key, so a visitor can ignore it and play.
import { TOUR } from "./tasks.js";

const CHECK_EVERY_MS = 120;
const ADVANCE_AFTER_MS = 1600;
const ADVANCE_RETRY_MS = 400;
const POINTER_REST_MS = 5000;
// A 2px line with a 2px gap, like Lia's focus ring.
const RING_OUTSET = 4;
const ICONS = {
  dots: ["More", '<circle cx="12" cy="5" r="1.500" fill="currentColor"/><circle cx="12" cy="12" r="1.500" fill="currentColor"/><circle cx="12" cy="19" r="1.500" fill="currentColor"/>'],
  plus: ["Add shortcut", '<path d="M12 5v14M5 12h14"/>'],
  search: ["Search the web", '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.600-3.600"/>'],
  chat: ["Chat with AI", '<path d="m12 3 1.200 4.100a5.200 5.200 0 0 0 3.600 3.600L21 12l-4.200 1.300a5.200 5.200 0 0 0-3.600 3.600L12 21l-1.200-4.100a5.200 5.200 0 0 0-3.600-3.600L3 12l4.200-1.300a5.200 5.200 0 0 0 3.600-3.600L12 3Z"/>']
};
const byId = (id) => document.getElementById(id);

function svg(paths, size = 18) {
  const element = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  element.setAttribute("viewBox", "0 0 24 24");
  element.setAttribute("width", size);
  element.setAttribute("height", size);
  element.setAttribute("aria-hidden", "true");
  element.innerHTML = paths;
  return element;
}

const spoken = (text) => Object.assign(document.createElement("span"), { className: "visually-hidden", textContent: text });

export function createCoach({ lia, tasks, onChange, onTried, onMore, onInstall, onNeedSample, onAddLink }) {
  const panel = byId("coach");
  const step = byId("coachStep");
  const guides = byId("guides");
  const pointer = byId("hintPointer");
  const next = byId("coachNext");
  const back = byId("coachBack");
  const action = byId("coachAction");
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const heldKeys = new Set();
  let run = null;
  let rings = [];
  let pointerAnimation = null;
  let pointerPath = "";
  let pointerRestUntil = 0;
  let advanceTimer = 0;
  let lastCheck = 0;
  // Someone working from the keyboard gets each new step focused, because the
  // guide comes after everything in Lia. The page passes Lia's keys along.
  let usesKeyboard = false;

  const taskById = (id) => tasks().find((task) => task.id === id);

  // --- Text ----------------------------------------------------------------

  function keycap(tokens) {
    const [key] = lia.win.LiaKeyboardHelpPolicy.keyParts({ keys: [tokens] }, lia.app.platform);
    const element = document.createElement("kbd");
    element.dataset.keys = tokens.join("+");
    const visual = Object.assign(document.createElement("span"), { textContent: key.visual });
    visual.setAttribute("aria-hidden", "true");
    element.append(visual, spoken(key.spoken));
    return element;
  }

  function richText(text) {
    return text.split(/(\{[^}]+\})/).filter(Boolean).flatMap((part) => {
      if (!/^\{.+\}$/.test(part)) return [part];
      const name = part.slice(1, -1);
      return ICONS[name] ? [svg(ICONS[name][1]), spoken(ICONS[name][0])] : [keycap(name.split("+"))];
    });
  }

  // --- Marks over the demo -------------------------------------------------

  function drawRings(elements) {
    while (rings.length > elements.length) rings.pop().remove();
    while (rings.length < elements.length) {
      const ring = Object.assign(document.createElement("div"), { className: "ring" });
      guides.prepend(ring);
      rings.push(ring);
    }
    if (!elements.length) return;
    // Lia's own accent, so the outline matches its focus ring in either theme.
    const color = lia.win.getComputedStyle(lia.find("body")).getPropertyValue("--accent");
    elements.forEach((element, index) => {
      const box = element.getBoundingClientRect();
      const round = parseFloat(lia.win.getComputedStyle(element).borderTopLeftRadius) || 8;
      Object.assign(rings[index].style, {
        width: `${box.width + 2 * RING_OUTSET}px`,
        height: `${box.height + 2 * RING_OUTSET}px`,
        borderColor: color,
        borderRadius: `${Math.min(round, box.height / 2) + RING_OUTSET}px`,
        transform: `translate(${box.left - RING_OUTSET}px, ${box.top - RING_OUTSET}px)`
      });
    });
  }

  function movePointer(points) {
    const path = points?.every(Boolean) && !reducedMotion.matches && Date.now() > pointerRestUntil
      ? points.flat().map(Math.round).join() : "";
    if (path === pointerPath) return;
    pointerPath = path;
    pointerAnimation?.cancel();
    pointerAnimation = null;
    if (!path) return;
    const [x1, y1, x2, y2] = path.split(",").map(Number);
    const at = (x, y, scale = 1) => `translate(${x - 3}px, ${y - 2}px) scale(${scale})`;
    pointerAnimation = pointer.animate([
      { offset: 0, opacity: 0, transform: at(x1 + 26, y1 + 34) },
      { offset: 0.16, opacity: 1, transform: at(x1, y1), easing: "ease-out" },
      { offset: 0.24, opacity: 1, transform: at(x1, y1, 0.84), easing: "ease-in-out" },
      { offset: 0.66, opacity: 1, transform: at(x2, y2, 0.84) },
      { offset: 0.72, opacity: 1, transform: at(x2, y2) },
      { offset: 0.84, opacity: 0, transform: at(x2, y2) },
      { offset: 1, opacity: 0, transform: at(x2, y2) }
    ], { duration: 2800, iterations: Infinity });
  }

  function clearMarks() {
    drawRings([]);
    movePointer(null);
  }

  // --- Progress ------------------------------------------------------------

  const part = () => run.task.parts[run.partIndex];

  function show() {
    const finished = run.done;
    const isTour = run.tourIndex !== null;
    const current = part();
    panel.hidden = false;
    panel.setAttribute("aria-label", isTour ? "Tour" : "Guide");
    step.classList.toggle("is-done", finished);
    step.replaceChildren(...(finished
      ? [svg('<path d="m5 12.500 4.500 4.500L19 7.500"/>', 26), spoken("Done")]
      : [isTour ? `${run.tourIndex + 1} of ${TOUR.length}` : "Try it"]));
    byId("coachTitle").textContent = run.task.title;
    byId("coachText").replaceChildren(...richText(run.text));
    byId("coachLink").hidden = !current.link || finished;
    action.hidden = !current.action || finished;
    action.classList.toggle("primary", Boolean(current.action?.main));
    if (current.action) action.textContent = current.action.label;
    back.hidden = !isTour || run.tourIndex === 0;
    next.textContent = isTour ? (finished ? "Next" : "Skip step") : "Things to try";
    next.classList.toggle("primary", finished);
    const end = isTour ? "End the tour" : "Close";
    byId("coachEnd").setAttribute("aria-label", end);
    byId("coachEnd").title = end;
  }

  function beginPart(index) {
    run.partIndex = index;
    const { begin, text } = part();
    run.before = begin?.();
    // Fixed for the part, so it still describes what the visitor just did.
    run.text = typeof text === "function" ? text(run.tourIndex !== null) : text;
    run.done = false;
    show();
  }

  function finishPart() {
    if (run.partIndex < run.task.parts.length - 1) {
      beginPart(run.partIndex + 1);
      return;
    }
    run.done = true;
    clearMarks();
    onTried(run.task.id);
    show();
    if (run.tourIndex !== null && !part().linger) advanceTimer = setTimeout(advance, ADVANCE_AFTER_MS);
  }

  // The next step tidies up Lia first, so it waits while the visitor is in the
  // middle of something else.
  function advance() {
    if (lia.isBusy()) advanceTimer = setTimeout(advance, ADVANCE_RETRY_MS);
    else goNext();
  }

  function showEnd() {
    clearTimeout(advanceTimer);
    run = { ended: true };
    clearMarks();
    panel.hidden = false;
    step.classList.add("is-done");
    step.replaceChildren(svg('<path d="m5 12.500 4.500 4.500L19 7.500"/>', 26));
    byId("coachTitle").textContent = "Tour complete";
    byId("coachText").textContent = `${lia.isTemporary ? "" : "Your changes are saved in this browser. "}Things to try covers the rest of the features.`;
    byId("coachLink").hidden = back.hidden = true;
    action.hidden = false;
    action.textContent = "Install Lia";
    next.textContent = "Things to try";
    action.classList.add("primary");
    next.classList.remove("primary");
    byId("coachEnd").setAttribute("aria-label", "Close");
    byId("coachEnd").title = "Close";
    onChange(null);
    if (usesKeyboard) panel.focus();
  }

  async function start(task, tourIndex, direction = 1) {
    clearTimeout(advanceTimer);
    clearMarks();
    // A step can have nothing left to do, such as when its links are already
    // on the page. The tour passes over it.
    if (tourIndex !== null && task.available?.() === false) {
      startTour(tourIndex + direction, direction);
      return;
    }
    const mine = { task, tourIndex, partIndex: 0, done: false, before: null, preparing: true };
    run = mine;
    onChange(tourIndex);
    await task.prepare?.();
    // The visitor may have skipped ahead while the profile switched.
    if (run !== mine) return;
    // Home's shortcuts are known only once it is open.
    if (task.sample && !lia.hasSample()) {
      stop();
      onNeedSample(tourIndex === null ? { task: task.id } : { tour: true });
      return;
    }
    mine.preparing = false;
    pointerRestUntil = 0;
    beginPart(0);
    if (usesKeyboard) panel.focus();
  }

  function startTour(index = 0, direction = 1) {
    if (index >= TOUR.length) {
      showEnd();
      return;
    }
    const task = taskById(TOUR[Math.max(0, index)]);
    if (!lia.hasSample()) onNeedSample({ tour: true });
    else void start(task, Math.max(0, index), direction);
  }

  async function startTask(id) {
    const task = taskById(id);
    const isSettingUp = lia.find("#onboardingDialog").open;
    if (isSettingUp || (task.sample && !lia.hasSample()) || task.available?.() === false) onNeedSample({ task: id });
    else await start(task, null);
  }

  function stop() {
    clearTimeout(advanceTimer);
    clearMarks();
    run = null;
    panel.hidden = true;
    onChange(null);
  }

  function goNext() {
    if (run?.tourIndex >= 0 && run.tourIndex !== null && !run.ended) startTour(run.tourIndex + 1);
    else onMore();
  }

  const isWatching = () => Boolean(run && !run.ended && !run.preparing && !run.done && lia.ready);

  function checkProgress() {
    if (!isWatching()) return;
    const current = part();
    if (run.partIndex > 0 && current.lost?.(run.before)) beginPart(run.partIndex - 1);
    else if (current.done(run.before)) finishPart();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    if (now - lastCheck > CHECK_EVERY_MS) {
      lastCheck = now;
      checkProgress();
    }
    if (!isWatching()) return;
    drawRings((part().ring?.(run.before) || []).filter((element) => element?.getClientRects().length));
    movePointer(lia.find("dialog[open]") ? null : part().path?.(run.before));
  }
  requestAnimationFrame(frame);

  // --- Input ---------------------------------------------------------------

  next.addEventListener("click", (event) => {
    usesKeyboard = event.detail === 0;
    goNext();
    // A mouse click here would leave the keyboard outside Lia. Someone using
    // the keyboard keeps their place, and the page passes Lia's keys along.
    if (event.detail > 0) lia.focus();
  });
  back.addEventListener("click", (event) => {
    usesKeyboard = event.detail === 0;
    startTour(run.tourIndex - 1, -1);
    if (event.detail > 0) lia.focus();
  });
  byId("coachEnd").addEventListener("click", () => {
    stop();
    lia.focus();
  });
  action.addEventListener("click", async () => {
    if (run.ended) {
      stop();
      onInstall();
      return;
    }
    const { label, run: act } = part().action;
    try {
      await act();
      action.textContent = "Copied";
      setTimeout(() => { if (action.textContent === "Copied") action.textContent = label; }, 1500);
      lia.focus();
    } catch {
      action.textContent = "Copy failed";
    }
  });
  // A click or Enter adds the link too, for anyone who can't drag it.
  byId("coachLink").addEventListener("click", (event) => {
    event.preventDefault();
    onAddLink(event.currentTarget.href);
  });

  function showHeldKeys(event) {
    const modifiers = lia.app?.platform === "mac"
      ? { Mod: event.metaKey, Alt: event.altKey }
      : { Mod: event.ctrlKey, Alt: event.altKey };
    for (const [name, held] of Object.entries(modifiers)) heldKeys[held ? "add" : "delete"](name);
    for (const cap of panel.querySelectorAll("kbd")) {
      const modifiersNeeded = cap.dataset.keys.split("+").filter((key) => key in modifiers);
      cap.classList.toggle("is-held", modifiersNeeded.length > 0 && modifiersNeeded.every((key) => heldKeys.has(key)));
    }
  }

  function watch(target) {
    // Someone quick can start the next part before the timed check has seen
    // them finish this one, so each press checks first.
    for (const type of ["keydown", "pointerdown"]) target.addEventListener(type, checkProgress, true);
    for (const type of ["keydown", "keyup", "pointermove"]) target.addEventListener(type, showHeldKeys, true);
    for (const type of ["pointerdown", "pointerup"]) {
      target.addEventListener(type, () => {
        usesKeyboard = false;
        pointerRestUntil = Date.now() + (type === "pointerdown" ? 60_000 : POINTER_REST_MS);
      }, true);
    }
  }

  return {
    startTour, startTask, stop, watch,
    isActive: () => Boolean(run),
    followKeyboard() { usesKeyboard = true; }
  };
}
