
const CONFIG = {
  MODEL_URL: "./",
  MIRROR_CAMERA: true,     
  MIN_CONFIDENCE: 0.60,    
  SMOOTHING_FRAMES: 8,      
  HOLD_MS: 600,           
  AWAY_HOLD_MS: 1500,      
  POSTURE_ALERT_AFTER_MS: 3000,   
  ALERT_COOLDOWN_MS: 30000,       
  DRINK_HOLD_MS: 2500,            
  DRINK_MIN_CONFIDENCE: 0.9,   
  DRINK_COOLDOWN_MS: 60000,       
  WATER_GOAL: 4,
  SOUND: true,               
  PREDICT_EVERY_MS: 100,   

  
  BREAK_EVERY_SEC: 45 * 60,   
  BREAK_LENGTH_SEC: 5 * 60,   
  BREAK_SNOOZE_SEC: 5 * 60,   
  STRETCH_STEP_SEC: 30        
};


if (new URLSearchParams(location.search).has("fast")) {
  Object.assign(CONFIG, { BREAK_EVERY_SEC: 20, BREAK_LENGTH_SEC: 20, BREAK_SNOOZE_SEC: 10, STRETCH_STEP_SEC: 6 });
}


/* ---- Student-adjustable settings (saved in this browser) ---- */
const SETTINGS_KEY = "cogniflow-settings";
const DEFAULT_SETTINGS = { studyMin: 45, breakMin: 5, waterGoal: 4 };
const SETTING_LIMITS = { studyMin: [1, 180], breakMin: [1, 60], waterGoal: [1, 12] };
function applySettings(s) {
  CONFIG.BREAK_EVERY_SEC = s.studyMin * 60;
  CONFIG.BREAK_LENGTH_SEC = s.breakMin * 60;
  CONFIG.WATER_GOAL = s.waterGoal;
}
function currentSettings() {
  return {
    studyMin: Math.round(CONFIG.BREAK_EVERY_SEC / 60),
    breakMin: Math.round(CONFIG.BREAK_LENGTH_SEC / 60),
    waterGoal: CONFIG.WATER_GOAL
  };
}
(function loadSavedSettings() {
  if (new URLSearchParams(location.search).has("fast")) return;  // keep demo timers
  try {
    const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "null");
    if (!s) return;
    for (const k in SETTING_LIMITS) {
      if (!Number.isInteger(s[k]) || s[k] < SETTING_LIMITS[k][0] || s[k] > SETTING_LIMITS[k][1]) return;
    }
    applySettings(s);
  } catch (e) { /* storage unavailable: use defaults */ }
})();

const STRETCHES = [
  { title: "Neck side stretch",
    image: "images/neck-stretch-exercise-illustration.jpg", alt: "Illustration of a neck side stretch, tilting the head toward one shoulder",
    how: "Sit tall. Slowly tilt your right ear toward your right shoulder. Keep your shoulders relaxed and don't pull.",
    half: "Now switch to the left side" },
  { title: "Shoulder rolls",
    image: "images/shoulder-rolls-exercise-illustration.jpg", alt: "Illustration of shoulder rolls, rotating the shoulders up, back and down",
    how: "Roll your shoulders up, back and down in slow, big circles. Let your arms hang loose.",
    half: "Now roll them the other way" },
  { title: "Chest opener",
    image: "images/chest_opener.jpg", alt: "Illustration of a chest opener stretch with hands clasped behind the back",
    how: "Clasp your hands behind your back, or hold the sides of your chair. Straighten your arms and gently lift your chest.",
    half: "" },
  { title: "Seated spine twist",
    image: "images/seated-spine-twist.jpg", alt: "Illustration of a seated spine twist",
    how: "Keep both feet flat. Place your right hand on your left knee and slowly turn to look over your left shoulder.",
    half: "Now twist to the other side" },
  { title: "Wrist and finger stretch",
    image: "images/wrist-finger_stretch.jpg", alt: "Photo of a wrist and finger stretch, pulling the fingers back gently",
    how: "Hold your right arm out, palm up. With your left hand, gently pull the fingers down and back toward you.",
    half: "Now switch arms" },
  { title: "Stand and reach",
    image: "images/stand-reach.jpg", alt: "Illustration of standing with arms overhead and leaning to the side",
    how: "Stand up, interlace your fingers and reach both arms overhead. Take slow, deep breaths.",
    half: "" },
  { title: "Eye rest",
    how: "Look at something far away, about 6 meters (20 feet) or more. Let your eyes relax and blink slowly.",
    half: "" }
];


const CLASS_KEYS = {
  good:     ["good"],
  slouch:   ["slouch"],
  close:    ["close", "too close", "lean"],
  drink:    ["drink", "water"],
  away:     ["away", "subject", "empty", "standby", "no one", "nobody"]
};
function keyFor(className) {
  const n = String(className).toLowerCase();
  for (const key of ["slouch", "close", "drink", "away", "good"]) {   
    if (CLASS_KEYS[key].some(w => n.includes(w))) return key;
  }
  return null;
}


const VIEW = {
  good:   { pill: "Detected: Good posture",              dot: "green", status: "GOOD",                                   tone: "good" },
  slouch: { pill: "Detected: Slouching",                 dot: "red",   status: "SLOUCHING \u2013 sit up straight",        tone: "bad",
            alert: "Posture alert: straighten your back and lift your head" },
  close:  { pill: "Detected: Too close to the screen",   dot: "red",   status: "TOO CLOSE \u2013 lean back from the screen", tone: "bad",
            alert: "Posture alert: you are too close, lean back to arm's length" },
  drink:  { pill: "Detected: Drinking water",            dot: "blue",  status: "GOOD",                                   tone: "good" },
  away:   { pill: "No one detected",                     dot: "grey",  status: "STANDBY",                                tone: "idle" }
};


const $ = (id) => document.getElementById(id);
const SCREENS = ["front", "intro", "permission", "denied", "dashboard"];
const DROP_SVG = '<svg viewBox="0 0 24 24"><path d="M12 3.5c3 4 6 7 6 10.500a6 6 0 0 1-12 0C6 10.500 9 7.500 12 3.500z"/></svg>';

function show(name) {
  SCREENS.forEach(s => { $("screen-" + s).hidden = s !== name; });
  state.screen = name;
  window.scrollTo(0, 0);
}
function toast(msg, ms = 2600) {
  const t = $("toast");
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { t.hidden = true; }, ms);
}
function pad(n) { return String(n).padStart(2, "0"); }
function fmt(sec) { return pad(Math.floor(sec / 3600)) + ":" + pad(Math.floor(sec % 3600 / 60)) + ":" + pad(sec % 60); }


const state = {
  screen: "front",
  name: "",
  // camera + model
  stream: null, video: null, model: null, labels: [], modelOk: false,
  running: false, raf: 0, busy: false, lastPredict: 0, lastPose: null,
  // detection
  history: [],            // recent probability arrays
  current: "good",        // class currently shown on the dashboard
  candidate: null, candidateSince: 0, currentSince: 0,
  forced: null,           // demo key override
  // session
  paused: false, seconds: 0, timerId: 0,
  water: 0, lastDrinkLog: 0,
  alertShown: false, alertDismissedAt: -Infinity,
  // breaks
  breakMode: null,        // null | "prompt" | "rest" | "stretch"
  nextBreakIn: 0, sinceBreak: 0, awaySec: 0, awayCounted: false,
  breakLeft: 0, breakTimerId: 0,
  stretchIdx: 0, stepLeft: 0, stretchHold: false, stretchTimerId: 0
};


function openOverlay(id, focusId) {
  $(id).hidden = false;
  if (focusId) setTimeout(() => $(focusId).focus(), 30);
}
function closeOverlay(id) { $(id).hidden = true; }

$("btn-get-started").addEventListener("click", () => {
  $("name-error").hidden = true;
  openOverlay("modal-name", "input-name");
});
$("modal-name").addEventListener("click", (e) => { if (e.target.id === "modal-name") closeOverlay("modal-name"); });

function submitName() {
  const v = $("input-name").value.trim();
  if (!v) { $("name-error").hidden = false; $("input-name").focus(); return; }
  state.name = v;
  document.querySelectorAll("[data-name]").forEach(el => { el.textContent = v; });
  closeOverlay("modal-name");
  show("intro");
}
$("btn-name-continue").addEventListener("click", submitName);
$("input-name").addEventListener("keydown", (e) => { if (e.key === "Enter") submitName(); });

$("btn-intro-back").addEventListener("click", () => show("front"));
$("btn-start-studying").addEventListener("click", () => show("permission"));
$("btn-not-now").addEventListener("click", () => {
  $("denied-text").textContent = "Allow camera access to start posture monitoring and automatic water logging.";
  show("denied");
});
$("btn-denied-home").addEventListener("click", () => show("front"));
$("btn-try-again").addEventListener("click", () => show("permission"));
$("btn-allow-camera").addEventListener("click", startCameraAndSession);
$("logo-home").addEventListener("click", (e) => { e.preventDefault(); requestEnd(); });


function requestEnd() {
  const inSession = state.screen === "dashboard";
  $("end-title").textContent = inSession ? "End your session?" : "Leave CogniFlow?";
  $("end-body").textContent = inSession
    ? "Your camera will be turned off and you will go back to the home page."
    : "You will go back to the home page.";
  $("btn-end-confirm").textContent = inSession ? "Yes, end session" : "Yes, leave";
  openOverlay("modal-end", "btn-end-cancel");
}
$("btn-end").addEventListener("click", requestEnd);
$("btn-end-cancel").addEventListener("click", () => closeOverlay("modal-end"));
$("modal-end").addEventListener("click", (e) => { if (e.target.id === "modal-end") closeOverlay("modal-end"); });
$("btn-end-confirm").addEventListener("click", () => {
  closeOverlay("modal-end");
  endSession();
  show("front");
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    ["modal-name", "modal-end"].forEach(closeOverlay);
  }
});


async function startCameraAndSession() {
  const btn = $("btn-allow-camera");
  btn.disabled = true; btn.textContent = "Starting camera\u2026";
  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw Object.assign(new Error("no-mediadevices"), { name: "NotSupportedError" });
    }
    state.stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" }, audio: false
    });
  } catch (err) {
    btn.disabled = false; btn.textContent = "Allow Camera";
    $("denied-text").textContent =
      err && err.name === "NotFoundError" ? "No camera was found on this device. Plug one in, then try again."
      : err && err.name === "NotSupportedError" ? "This page must be opened from http://localhost or https:// for the camera to work."
      : "Allow camera access to start posture monitoring and automatic water logging.";
    show("denied");
    return;
  }

 
  state.video = document.createElement("video");
  state.video.playsInline = true; state.video.muted = true;
  state.video.srcObject = state.stream;
  await state.video.play();

  btn.textContent = "Loading model\u2026";
  await loadModel();

  btn.disabled = false; btn.textContent = "Allow Camera";
  beginSession();
}

async function loadModel() {
  state.model = null; state.modelOk = false; state.loadError = "";
  try {
    if (!window.tmPose) throw new Error("Teachable Machine library did not load (check your internet connection).");
    let base = String(CONFIG.MODEL_URL || "");
    if (!base) throw new Error("MODEL_URL is empty in app.js.");
    if (!base.endsWith("/")) base += "/";
    state.model = await tmPose.load(base + "model.json", base + "metadata.json");
    state.labels = state.model.getClassLabels ? state.model.getClassLabels() : [];
    state.modelOk = true;
  } catch (err) {
    console.warn("[CogniFlow] Model not loaded:", err);
    state.loadError = err && err.message ? err.message : String(err);
  }
}


function beginSession() {
  Object.assign(state, {
    running: true, paused: false, seconds: 0, water: 0, lastDrinkLog: 0,
    history: [], current: "good", candidate: null, candidateSince: 0,
    currentSince: performance.now(), forced: null, lastPose: null,
    alertShown: false, alertDismissedAt: -Infinity,
    breakMode: null, nextBreakIn: CONFIG.BREAK_EVERY_SEC, sinceBreak: 0, awaySec: 0, awayCounted: false
  });
  stopBreakTimers();
  renderBreakCountdown();
  renderWater(); renderBreakCountdown();
  renderDetection();
  hideAlert();
  $("timer-value").textContent = fmt(0);
  $("debug").hidden = true;

  const note = $("cam-note");
  if (state.modelOk) {
    note.hidden = true;
  } else {
    note.hidden = false;
    note.textContent = "Model not found, so detection is in demo mode. Press keys 1\u20135 to try each state. See README.";
  }
  buildDebugBars();
  show("dashboard");

  clearInterval(state.timerId);
  state.timerId = setInterval(() => {
    if (state.paused) return;
    if (state.current === "away") { onAwaySecond(); return; }
    state.awaySec = 0;
    if (state.awayCounted) { state.awayCounted = false; toast("Welcome back! Your time away counted as a break."); }
    state.seconds++;
    state.sinceBreak++;
    state.nextBreakIn--;
    $("timer-value").textContent = fmt(state.seconds);
    renderBreakCountdown();
    if (state.nextBreakIn <= 0) showBreakPrompt();
  }, 1000);

  cancelAnimationFrame(state.raf);
  state.raf = requestAnimationFrame(loop);
}

function endSession() {
  state.running = false;
  cancelAnimationFrame(state.raf);
  clearInterval(state.timerId);
  if (state.stream) state.stream.getTracks().forEach(t => t.stop());
  Object.assign(state, { stream: null, video: null, model: null, modelOk: false, paused: false, lastPose: null });
  stopBreakTimers();
  state.breakMode = null;
  ["modal-pause", "modal-break", "modal-rest", "modal-stretch"].forEach(closeOverlay);
  document.title = PAGE_TITLE;
  $("btn-pause").textContent = "PAUSE SESSION";
  $("toast").hidden = true;
}

const canvas = $("canvas");
const ctx = canvas.getContext("2d");

function drawFrame() {
  const v = state.video;
  if (!v || !v.videoWidth) return;
  const s = Math.min(v.videoWidth, v.videoHeight);         
  const sx = (v.videoWidth - s) / 2, sy = (v.videoHeight - s) / 2;
  ctx.save();
  if (CONFIG.MIRROR_CAMERA) { ctx.translate(canvas.width, 0); ctx.scale(-1, 1); }
  ctx.drawImage(v, sx, sy, s, s, 0, 0, canvas.width, canvas.height);
  ctx.restore();
  if (state.lastPose && window.tmPose && state.current !== "away") {
    try {
      tmPose.drawKeypoints(state.lastPose.keypoints, 0.5, ctx);
      tmPose.drawSkeleton(state.lastPose.keypoints, 0.5, ctx);
    } catch (_) { /* drawing is optional */ }
  }
}

async function loop(now) {
  if (!state.running) return;
  drawFrame();
  if (state.modelOk && !state.busy && now - state.lastPredict >= CONFIG.PREDICT_EVERY_MS) {
    state.busy = true; state.lastPredict = now;
    try { await predict(); } catch (err) { console.warn("[CogniFlow] predict error", err); }
    state.busy = false;
  }
  tick(performance.now());
  state.raf = requestAnimationFrame(loop);
}

async function predict() {
  const { pose, posenetOutput } = await state.model.estimatePose(canvas);
  state.lastPose = pose;
  const prediction = await state.model.predict(posenetOutput);   
  state.labels = prediction.map(p => p.className);

  state.history.push(prediction.map(p => p.probability));
  if (state.history.length > CONFIG.SMOOTHING_FRAMES) state.history.shift();

 
  const avg = prediction.map((_, i) => state.history.reduce((a, h) => a + h[i], 0) / state.history.length);
  let best = 0;
  avg.forEach((p, i) => { if (p > avg[best]) best = i; });

  updateDebug(avg, best);

  const key = keyFor(prediction[best].className);
  const need = key === "drink" ? CONFIG.DRINK_MIN_CONFIDENCE : CONFIG.MIN_CONFIDENCE;
  if (key && avg[best] >= need) proposeClass(key);
}


function proposeClass(key) {
  const t = performance.now();
  if (state.forced) return;
  if (key === state.current) { state.candidate = null; return; }
  if (key !== state.candidate) { state.candidate = key; state.candidateSince = t; return; }
  const need = key === "away" ? CONFIG.AWAY_HOLD_MS : CONFIG.HOLD_MS;
  if (t - state.candidateSince >= need) setCurrent(key);
}

function setCurrent(key) {
  const prev = state.current;
  state.current = key;
  state.currentSince = performance.now();
  state.candidate = null;
  renderDetection();
  if (key === "away") chime("away");
  else if (key === "good" && (prev === "slouch" || prev === "close")) chime("good");
}


function tick(t) {
  const held = t - state.currentSince;
  const cur = state.current;
  if (state.paused) return;

  // Posture alert
  if (cur === "slouch" || cur === "close") {
    if (!state.alertShown && held >= CONFIG.POSTURE_ALERT_AFTER_MS &&
        t - state.alertDismissedAt >= CONFIG.ALERT_COOLDOWN_MS) showAlert(VIEW[cur].alert);
  } else if (cur === "good" || cur === "drink") {
    if (state.alertShown) hideAlert();
  }

  // Automatic water log
  if (cur === "drink" && held >= CONFIG.DRINK_HOLD_MS &&
      (state.lastDrinkLog === 0 || t - state.lastDrinkLog >= CONFIG.DRINK_COOLDOWN_MS)) {
    state.lastDrinkLog = t;
    logWater(true);
  }
}

function renderDetection() {
  const v = VIEW[state.current];
  const away = state.current === "away";

  $("cam").classList.toggle("is-standby", away);
  $("standby").hidden = !away;
  $("timer-label").textContent = away ? "Study Duration \u00b7 Paused" : (state.paused ? "Study Duration \u00b7 On break" : "Study Duration");

  $("detected-text").textContent = v.pill;
  $("detected-dot").className = "dot dot-" + v.dot;

  const box = $("posture-status");
  box.className = "status status-" + v.tone;
  $("status-text").textContent = v.status;
  $("status-dot").className = "dot dot-" + (v.tone === "good" ? "green" : v.tone === "bad" ? "red" : "grey");

  if (away) hideAlert();
}

function showAlert(text) {
  chime("bad");
  state.alertShown = true;
  $("alert-text").textContent = text;
  $("alert-banner").hidden = false;
  $("cam").classList.add("has-alert");
}
function hideAlert() {
  state.alertShown = false;
  $("alert-banner").hidden = true;
  $("cam").classList.remove("has-alert");
}
$("btn-dismiss-alert").addEventListener("click", () => {
  state.alertDismissedAt = performance.now();
  hideAlert();
});

function renderWater() {
  $("water-count").textContent = state.water;
  $("water-goal").textContent = CONFIG.WATER_GOAL;
  let html = "";
  for (let i = 0; i < CONFIG.WATER_GOAL; i++) {
    html += DROP_SVG.replace("<svg", i < state.water ? '<svg class="on"' : "<svg");
  }
  $("drops").innerHTML = html;
}
function logWater(auto) {
  chime("water");
  state.water++;
  renderWater();
  const t = $("water-toast");
  t.textContent = auto ? "Stay hydrated! Water logged \u2713" : "Water logged \u2713";
  t.hidden = false;
  clearTimeout(logWater._t);
  logWater._t = setTimeout(() => { t.hidden = true; }, 3000);
}
$("btn-log-water").addEventListener("click", () => logWater(false));

/* ---- Session settings modal ---- */
let settingsWasPaused = false;
function openSettings() {
  const s = currentSettings();
  $("set-study").value = s.studyMin;
  $("set-break").value = s.breakMin;
  $("set-water").value = s.waterGoal;
  $("settings-error").hidden = true;
  settingsWasPaused = state.paused;
  state.paused = true;                       // pause the study timer while editing
  openOverlay("modal-settings", "set-study");
}
function closeSettings() {
  if ($("modal-settings").hidden) return;
  closeOverlay("modal-settings");
  state.paused = settingsWasPaused;
}
function readSettingsForm() {
  const vals = { studyMin: Number($("set-study").value), breakMin: Number($("set-break").value), waterGoal: Number($("set-water").value) };
  const names = { studyMin: "Study time", breakMin: "Break length", waterGoal: "Water goal" };
  for (const k in SETTING_LIMITS) {
    const [lo, hi] = SETTING_LIMITS[k];
    if (!Number.isInteger(vals[k]) || vals[k] < lo || vals[k] > hi) {
      return { error: names[k] + " must be a whole number from " + lo + " to " + hi + "." };
    }
  }
  return { vals };
}
function saveSettings() {
  const r = readSettingsForm();
  if (r.error) { $("settings-error").textContent = r.error; $("settings-error").hidden = false; return; }
  const oldInterval = CONFIG.BREAK_EVERY_SEC;
  applySettings(r.vals);
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(r.vals)); } catch (e) {}
  if (CONFIG.BREAK_EVERY_SEC !== oldInterval) {
    // new study interval counts from your last break; keep at least a minute of grace
    state.nextBreakIn = Math.max(60, CONFIG.BREAK_EVERY_SEC - state.sinceBreak);
  }
  renderWater();
  renderBreakCountdown();
  closeSettings();
  toast("Settings saved");
}
$("btn-session-settings").addEventListener("click", openSettings);
$("btn-settings-save").addEventListener("click", saveSettings);
$("btn-settings-cancel").addEventListener("click", closeSettings);
$("btn-settings-reset").addEventListener("click", () => {
  $("set-study").value = DEFAULT_SETTINGS.studyMin;
  $("set-break").value = DEFAULT_SETTINGS.breakMin;
  $("set-water").value = DEFAULT_SETTINGS.waterGoal;
  $("settings-error").hidden = true;
});
["set-study", "set-break", "set-water"].forEach(id =>
  $(id).addEventListener("keydown", (e) => { if (e.key === "Enter") saveSettings(); }));
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeSettings(); });

const PAGE_TITLE = document.title;
const BREAK_VIEWS = ["modal-break", "modal-rest", "modal-stretch", "modal-pause"];

function mmss(sec) { sec = Math.max(0, sec); return pad(Math.floor(sec / 60)) + ":" + pad(sec % 60); }
function renderBreakCountdown() { $("break-countdown").textContent = mmss(state.nextBreakIn); }


const CHIME_STYLE = "bell";


const VOICES = {
  bell:    { partials: [[1, 1], [2.76, 0.45], [5.4, 0.2]], decay: 1.5, attack: 0.005 }, // ringing, long tail
  glass:   { partials: [[1, 1], [2, 0.3], [3, 0.15]],      decay: 1.1, attack: 0.01  }, // clean "ting"
  marimba: { partials: [[1, 1], [4, 0.3]],                 decay: 0.5, attack: 0.003 }, // short, woody
  soft:    { partials: [[1, 1], [2, 0.12]],                decay: 1.0, attack: 0.05  }  // gentle, slow swell
};

const CHIMES = {
  break: { notes: [[784, 0], [988, 0.18], [1175, 0.36], [1568, 0.54]], repeat: 3, gap: 2.0 }, // rising arpeggio x3
  bad:   { notes: [[587, 0], [440, 0.22]],                             repeat: 2, gap: 0.9 }, // falling "uh-oh" x2
  water: { notes: [[880, 0], [1175, 0.13]],                            repeat: 1, gap: 0   }, // bright two-note
  good:  { notes: [[523, 0], [659, 0.12], [784, 0.24]],                repeat: 1, gap: 0   }, // happy trio
  away:  { notes: [[392, 0], [330, 0.25]],                             repeat: 1, gap: 0   }, // low, quiet
  done:  { notes: [[659, 0], [784, 0.16], [1047, 0.32]],               repeat: 2, gap: 1.2 }  // break is over
};

function chime(type = "break") {
  if (!CONFIG.SOUND) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = chime.ctx = chime.ctx || new AC();
    if (ctx.state === "suspended") ctx.resume();

    // A compressor keeps layered partials and repeats from clipping
    if (!chime.out) {
      chime.out = ctx.createDynamicsCompressor();
      chime.out.connect(ctx.destination);
    }

    const voice = VOICES[CHIME_STYLE] || VOICES.bell;
    const spec = CHIMES[type] || CHIMES.break;
    const total = voice.partials.reduce((s, p) => s + p[1], 0);
    const t0 = ctx.currentTime + 0.02;

    for (let r = 0; r < spec.repeat; r++) {
      spec.notes.forEach(([freq, delay]) => {
        const start = t0 + r * spec.gap + delay;
        voice.partials.forEach(([mult, amp], i) => {
          const o = ctx.createOscillator(), g = ctx.createGain();
          const dur = voice.decay / (1 + i * 0.6);     // higher partials fade faster, like a real bell
          const peak = 0.55 * amp / total;
          o.type = "sine"; o.frequency.value = freq * mult;
          g.gain.setValueAtTime(0.0001, start);
          g.gain.linearRampToValueAtTime(peak, start + voice.attack);
          g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
          o.connect(g); g.connect(chime.out);
          o.start(start); o.stop(start + dur + 0.05);
        });
      });
    }
  } catch (_) { /* sound is optional */ }
}


document.addEventListener("click", () => {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    chime.ctx = chime.ctx || new AC();
    chime.ctx.resume();
  } catch (_) {}
}, { once: true });

function stopBreakTimers() {
  clearInterval(state.breakTimerId);
  clearInterval(state.stretchTimerId);
}
function openBreakView(id, focusId) {
  BREAK_VIEWS.forEach(closeOverlay);
  openOverlay(id, focusId);
}


function onAwaySecond() {
  state.awaySec++;
  if (state.awaySec === CONFIG.BREAK_LENGTH_SEC) {
    state.nextBreakIn = CONFIG.BREAK_EVERY_SEC;
    state.sinceBreak = 0;
    state.awayCounted = true;
    renderBreakCountdown();
  }
}


function showBreakPrompt() {
  if (state.breakMode || state.paused || state.screen !== "dashboard") return;
  state.breakMode = "prompt";
  state.paused = true;
  hideAlert();
  const m = Math.floor(state.sinceBreak / 60);
  $("break-body").textContent =
    (m >= 1 ? "You have been studying for " + m + (m === 1 ? " minute. " : " minutes. ") : "You have been studying for a while. ") +
    "A short break helps you stay focused and is good for your back, neck and eyes.";
  document.title = "Break time! \u2013 CogniFlow";
  chime();
  renderDetection();
  openBreakView("modal-break", "btn-break-stretch");
}

$("btn-break-snooze").addEventListener("click", () => {
  closeOverlay("modal-break");
  state.breakMode = null; state.paused = false;
  state.nextBreakIn = CONFIG.BREAK_SNOOZE_SEC;
  state.currentSince = performance.now();
  document.title = PAGE_TITLE;
  renderDetection(); renderBreakCountdown();
});
$("btn-break-stretch").addEventListener("click", startStretch);
$("btn-break-rest").addEventListener("click", startRest);

function renderRest() {
  const done = state.breakLeft <= 0;
  $("rest-count").textContent = mmss(state.breakLeft);
  $("rest-text").textContent = done
    ? "Break finished. Continue whenever you are ready."
    : "Rest your eyes, stand up and move around, or get some water.";
}
function startRest() {
  stopBreakTimers();
  state.breakMode = "rest"; state.paused = true;
  state.breakLeft = CONFIG.BREAK_LENGTH_SEC;
  renderRest();
  openBreakView("modal-rest", "btn-rest-back");
  state.breakTimerId = setInterval(() => {
    if (state.breakLeft > 0 && --state.breakLeft === 0) chime("done");
    renderRest();
  }, 1000);
}
$("btn-rest-back").addEventListener("click", endBreak);
$("btn-rest-stretch").addEventListener("click", startStretch);


STRETCHES.forEach(s => { if (s.image) { const p = new Image(); p.src = s.image; } });

function renderStretch() {
  const s = STRETCHES[state.stretchIdx], total = CONFIG.STRETCH_STEP_SEC;
  $("stretch-step").textContent = "Stretch " + (state.stretchIdx + 1) + " of " + STRETCHES.length;
  $("stretch-each").textContent = total + " seconds each";
  $("stretch-title").textContent = s.title;
  $("stretch-how").textContent = s.how;
  const img = $("stretch-img");
  if (s.image) {
    if (img.getAttribute("src") !== s.image) img.src = s.image;
    img.alt = s.alt || s.title;
    img.hidden = false;
  } else {
    img.hidden = true; img.removeAttribute("src"); img.alt = "";
  }
  $("stretch-sec").textContent = state.stepLeft;
  $("stretch-cue").textContent = s.half && state.stepLeft <= total / 2 ? s.half : "";
  const frac = (state.stretchIdx + 1 - state.stepLeft / total) / STRETCHES.length;
  $("stretch-progress").style.width = Math.round(frac * 100) + "%";
  $("btn-stretch-pause").textContent = state.stretchHold ? "Resume" : "Pause";
}
function startStretch() {
  stopBreakTimers();
  state.breakMode = "stretch"; state.paused = true;
  state.stretchIdx = 0; state.stretchHold = false; state.stepLeft = CONFIG.STRETCH_STEP_SEC;
  $("stretch-body").hidden = false; $("stretch-done").hidden = true;
  renderStretch();
  openBreakView("modal-stretch", "btn-stretch-next");
  state.stretchTimerId = setInterval(() => {
    if (state.stretchHold) return;
    if (--state.stepLeft <= 0) moveStretch(1); else renderStretch();
  }, 1000);
}
function moveStretch(dir) {
  const i = Math.max(0, state.stretchIdx + dir);     // "Back" on the first stretch restarts it
  if (i >= STRETCHES.length) { finishStretch(); return; }
  state.stretchIdx = i; state.stepLeft = CONFIG.STRETCH_STEP_SEC;
  renderStretch();
}
function finishStretch() {
  clearInterval(state.stretchTimerId);
  $("stretch-progress").style.width = "100%";
  $("stretch-body").hidden = true; $("stretch-done").hidden = false;
  chime("done");
  $("btn-stretch-back").focus();
}
$("btn-stretch-prev").addEventListener("click", () => moveStretch(-1));
$("btn-stretch-next").addEventListener("click", () => moveStretch(1));
$("btn-stretch-pause").addEventListener("click", () => { state.stretchHold = !state.stretchHold; renderStretch(); });
$("btn-stretch-stop").addEventListener("click", startRest);
$("btn-stretch-back").addEventListener("click", endBreak);
$("btn-pause-stretch").addEventListener("click", startStretch);   // from the "On a Break" pause window


function endBreak() {
  stopBreakTimers();
  BREAK_VIEWS.forEach(closeOverlay);
  state.breakMode = null; state.paused = false;
  state.nextBreakIn = CONFIG.BREAK_EVERY_SEC;
  state.sinceBreak = 0; state.awaySec = 0;
  state.currentSince = performance.now();    
  document.title = PAGE_TITLE;
  $("btn-pause").textContent = "PAUSE SESSION";
  renderDetection(); renderBreakCountdown();
}


function setPaused(p) {
  state.paused = p;
  $("btn-pause").textContent = p ? "CONTINUE SESSION" : "PAUSE SESSION";
  if (p) { hideAlert(); openOverlay("modal-pause", "btn-continue"); } else { closeOverlay("modal-pause"); }
  renderDetection();
}
$("btn-pause").addEventListener("click", () => setPaused(!state.paused));
$("btn-continue").addEventListener("click", () => setPaused(false));


const DEMO_KEYS = { "1": "good", "2": "slouch", "3": "close", "4": "drink", "5": "away" };

function buildDebugBars() {
  const wrap = $("debug-bars");
  wrap.innerHTML = "";
  const names = state.labels.length ? state.labels : ["(waiting for the model)"];
  names.forEach((n, i) => {
    const row = document.createElement("div");
    row.className = "bar-row"; row.id = "bar-" + i;
    row.innerHTML = '<span></span><div class="bar-track"><div class="bar-fill"></div></div><span>0%</span>';
    row.firstChild.textContent = n;
    wrap.appendChild(row);
  });
  $("debug-hint").textContent = state.modelOk
    ? "Class names come from your model's metadata.json."
    : "Model not loaded: " + (state.loadError || "unknown error") + " Demo keys: 1 Good, 2 Slouching, 3 Too close, 4 Drinking, 5 Away, 0 = back to model.";
}
function updateDebug(avg, best) {
  if (!$("bar-0") || $("debug-bars").children.length !== avg.length) buildDebugBars();
  avg.forEach((p, i) => {
    const row = $("bar-" + i);
    if (!row) return;
    row.classList.toggle("top", i === best);
    row.querySelector(".bar-fill").style.width = Math.round(p * 100) + "%";
    row.lastChild.textContent = Math.round(p * 100) + "%";
  });
}

document.addEventListener("keydown", (e) => {
  if (state.screen !== "dashboard" || !$("modal-settings").hidden || /input|textarea/i.test(e.target.tagName) || e.ctrlKey || e.metaKey) return;
  if (e.key === "d" || e.key === "D") { $("debug").hidden = !$("debug").hidden; return; }
  if (e.key === "b" || e.key === "B") { showBreakPrompt(); return; }
  if (e.key === "0") { state.forced = null; toast("Demo override off, using the model"); return; }
  if (DEMO_KEYS[e.key]) {
    state.forced = DEMO_KEYS[e.key];
    setCurrent(state.forced);
    toast("Demo: " + VIEW[state.forced].pill.replace("Detected: ", ""));
  }
});

renderWater();
show("front");