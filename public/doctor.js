// Doctor / registration screen. Talks to the REST API and listens to live events.
const STATUSES = ["Waiting", "Called", "Completed"];

const $ = (id) => document.getElementById(id);
const rowsEl = $("rows");
const formMessage = $("formMessage");
const listMessage = $("listMessage");

// Small fetch helper that turns {error: "..."} responses into thrown Errors.
async function request(url, options = {}) {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `Request failed (${res.status})`);
  return body;
}

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

let currentPk = null;

function render(appointments) {
  rowsEl.replaceChildren();
  $("empty").hidden = appointments.length > 0;

  for (const a of appointments) {
    const select = el("select", { title: "Update status" },
      ...STATUSES.map((s) => el("option", { value: s, selected: s === a.status }, s)));
    select.addEventListener("change", () => act(`/api/appointments/${a.pk}/status`, { status: select.value }));

    const callBtn = el("button", { textContent: "Call" });
    callBtn.addEventListener("click", () => act(`/api/appointments/${a.pk}/call`));

    const delBtn = el("button", { className: "danger", textContent: "Delete" });
    delBtn.addEventListener("click", () => {
      if (confirm(`Delete appointment ${a.appointmentNo} (${a.name})?`)) {
        act(`/api/appointments/${a.pk}`, null, "DELETE");
      }
    });

    const tr = el("tr", { className: a.pk === currentPk ? "current" : "" },
      el("td", {}, el("strong", {}, a.appointmentNo)),
      el("td", {}, a.name),
      el("td", {}, a.mobile),
      el("td", {}, el("span", { className: `badge ${a.status}` }, a.status)),
      el("td", { className: "actions" }, callBtn, select, delBtn));
    rowsEl.append(tr);
  }
}

async function refresh() {
  try {
    const [list, state] = await Promise.all([request("/api/appointments"), request("/api/state")]);
    currentPk = state.current ? state.current.pk : null;
    render(list);
    $("sWaiting").textContent = state.stats.waiting;
    $("sCalled").textContent = state.stats.called;
    $("sCompleted").textContent = state.stats.completed;
    $("sTotal").textContent = state.stats.total;
    $("callNextBtn").disabled = state.stats.waiting === 0;
    $("callNextBtn").title = state.next ? `Next: ${state.next.appointmentNo} ${state.next.name}` : "No one is waiting";
    listMessage.textContent = "";
  } catch (err) {
    listMessage.textContent = err.message;
  }
}

async function act(url, body, method = "POST") {
  try {
    await request(url, { method, body: body ? JSON.stringify(body) : undefined });
    listMessage.textContent = "";
  } catch (err) {
    listMessage.textContent = err.message;
  }
  refresh(); // also revert the dropdown if the change was rejected
}

$("callNextBtn").addEventListener("click", () => act("/api/appointments/next/call"));

$("registerForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  formMessage.className = "message";
  try {
    const created = await request("/api/appointments", {
      method: "POST",
      body: JSON.stringify({ name: $("name").value, mobile: $("mobile").value }),
    });
    formMessage.className = "message ok";
    formMessage.textContent = `Registered ${created.name}: appointment ${created.appointmentNo}`;
    event.target.reset();
    $("name").focus();
    refresh();
  } catch (err) {
    formMessage.className = "message error";
    formMessage.textContent = err.message;
  }
});

// Live updates: other doctor screens / tabs stay in sync automatically.
const source = new EventSource("/api/events");
source.onopen = () => {
  $("liveDot").classList.add("on");
  $("liveText").textContent = "Live";
  refresh(); // catch up on anything missed while disconnected
};
source.onerror = () => {
  $("liveDot").classList.remove("on");
  $("liveText").textContent = "Reconnecting...";
};
for (const name of ["registered", "called", "status"]) source.addEventListener(name, refresh);

refresh();
