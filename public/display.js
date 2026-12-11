// Display screen: shows the appointment the doctor called, updates live, plays a sound.
const $ = (id) => document.getElementById(id);

let lastSeq = 0;          // highest "calledSeq" already shown; a bigger one means a NEW call
let soundEnabled = false; // browsers only allow audio after a user gesture
let audioCtx = null;

// ---------- notification sound (bonus) ----------
function chime() {
  if (!soundEnabled || !audioCtx) return;
  const now = audioCtx.currentTime;
  [660, 880].forEach((freq, i) => {          // two-tone "ding-dong"
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, now + i * 0.35);
    gain.gain.exponentialRampToValueAtTime(0.4, now + i * 0.35 + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.35 + 0.9);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(now + i * 0.35);
    osc.stop(now + i * 0.35 + 1);
  });
}

// Audio announcement (bonus) using the browser's speech synthesis.
function announce(a) {
  if (!soundEnabled || !("speechSynthesis" in window)) return;
  const text = `Appointment ${a.appointmentNo.replace("-", " ")}, ${a.name}, please proceed to the doctor.`;
  setTimeout(() => speechSynthesis.speak(new SpeechSynthesisUtterance(text)), 900);
}

$("soundBtn").addEventListener("click", () => {
  soundEnabled = !soundEnabled;
  if (soundEnabled) {
    audioCtx ??= new (window.AudioContext || window.webkitAudioContext)();
    audioCtx.resume();
    chime(); // preview so the person knows it works
  }
  $("soundBtn").textContent = soundEnabled ? "Sound on" : "Enable sound";
});

// ---------- rendering ----------
function show(current, { isNewCall = false } = {}) {
  $("idle").hidden = Boolean(current);
  $("called").hidden = !current;
  if (!current) return;

  $("number").textContent = current.appointmentNo;
  $("patient").textContent = current.name;
  const status = $("status");
  status.textContent = current.status;
  status.className = `badge ${current.status}`;

  if (isNewCall) {
    const stage = $("stage");
    stage.classList.remove("flash");
    void stage.offsetWidth; // restart the CSS animation
    stage.classList.add("flash");
    chime();
    announce(current);
  }
}

function handle(current) {
  // Play sound/animation only when the doctor makes a new call, not for status edits.
  const isNewCall = Boolean(current) && current.calledSeq > lastSeq;
  lastSeq = current ? Math.max(lastSeq, current.calledSeq) : lastSeq;
  show(current, { isNewCall });
}

// ---------- queue panel: who is next, and who was called before ----------
function renderQueue({ next, recent, stats }) {
  $("nextInfo").textContent = next ? `${next.appointmentNo} · ${next.name}` : "No one waiting";
  $("waitingCount").textContent = stats.waiting ? `(${stats.waiting} waiting)` : "";

  const list = $("recent");
  list.replaceChildren();
  if (recent.length === 0) {
    const li = document.createElement("li");
    li.className = "muted";
    li.textContent = "None yet";
    list.append(li);
  }
  for (const a of recent) {
    const li = document.createElement("li");
    const badge = document.createElement("span");
    badge.className = `badge ${a.status}`;
    badge.textContent = a.status;
    li.append(`${a.appointmentNo} · ${a.name} `, badge);
    list.append(li);
  }
}

// ---------- initial load: recover the current appointment after a refresh (bonus) ----------
async function load({ silent }) {
  const res = await fetch("/api/state");
  const state = await res.json();
  if (silent) lastSeq = state.current ? state.current.calledSeq : 0; // no sound for what was already on screen
  handle(state.current);
  renderQueue(state);
}

// ---------- live updates ----------
const source = new EventSource("/api/events");
source.onopen = () => {
  $("liveDot").classList.add("on");
  $("liveText").textContent = "Live";
  load({ silent: lastSeq === 0 && !soundEnabled }).catch(() => {});
};
source.onerror = () => {
  $("liveDot").classList.remove("on");
  $("liveText").textContent = "Reconnecting...";
};
// Every change (new patient, call, status edit) re-reads the state, so all panels stay correct.
for (const name of ["registered", "called", "status"]) {
  source.addEventListener(name, () => load({ silent: false }).catch(() => {}));
}
