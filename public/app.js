// Same service list as api/chat.js; the server rejects anything else.
const SERVICES = ["Bathroom cleaning", "Full home deep cleaning", "Kitchen cleaning", "Sofa or carpet cleaning", "AC service or repair",
  "Appliance repair", "Plumbing", "Electrical work", "Carpentry", "Pest control", "Salon at home (women)", "Salon at home (men)", "Massage at home", "Painting", "Other"];

// Demo bookings for testing. In the real app this data comes from live tracking.
const SCENARIOS = {
  on_the_way: { label: "Pro on the way", status: "on_the_way", etaMin: 12 },
  late: { label: "Pro running late", status: "late", etaMin: 20, lateMin: 25 },
  not_assigned: { label: "Pro not assigned yet", status: "not_assigned" },
  in_progress: { label: "Job taking much longer than usual", status: "in_progress", startedMin: 150, expectedMin: 90 },
  finished: { label: "Job just finished", status: "finished", startedMin: 5 },
};
const STEPS = ["Booked", "Pro assigned", "On the way", "Job started", "Completed"];
const STEP_AT = { not_assigned: 0, on_the_way: 2, late: 2, in_progress: 3, finished: 4 };
const QUICK = {
  not_assigned: ["Has a pro been assigned?", "Will someone come on time?"],
  on_the_way: ["Where is my pro?", "The pro is running late"],
  late: ["Where is my pro?", "The pro is running late"],
  in_progress: ["It’s taking much longer than usual", "Something got damaged", "The pro isn’t listening to me"],
  finished: ["What should I check now?", "Something isn’t done properly", "Something got damaged"],
};

const $ = (id) => document.getElementById(id);
const state = { scenario: "on_the_way", service: SERVICES[0], history: [], issue: "", severity: "minor", busy: false };

const mins = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ""}`.trim() : `${m} min`);
function booking() {
  const s = SCENARIOS[state.scenario];
  const pro = /women|Massage/.test(state.service) ? "Priya" : "Ravi";
  // Booked time set relative to now, so the slot, the delay and the arrival time agree.
  const slotIn = { not_assigned: 30, on_the_way: s.etaMin, late: (s.etaMin || 0) - (s.lateMin || 0), in_progress: -(s.startedMin || 0), finished: -(s.startedMin || 0) - 60 }[s.status];
  return { service: state.service, slot: clock(slotIn), pro: s.status === "not_assigned" ? "" : pro, ...s };
}
function statusText(b) {
  return {
    not_assigned: "Finding a professional for you. No one assigned yet.",
    on_the_way: `${b.pro} is on the way. Arrives in about ${b.etaMin} min.`,
    late: `${b.pro} is running ${b.lateMin} min late. About ${b.etaMin} min away.`,
    in_progress: `${b.pro} started ${mins(b.startedMin)} ago. This usually takes about ${mins(b.expectedMin)}.`,
    finished: `${b.pro} finished the job ${b.startedMin} min ago.`,
  }[b.status];
}

// Time m minutes from now as "4:05 PM" (format the server accepts).
const clock = (m) => { const d = new Date(Date.now() + m * 60000); const h = d.getHours(); return `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`; };
// Simple drawn map: route from the pro to the home. Vehicle only once the pro has left.
const ROUTE = "M30 150 L30 110 L120 110 L120 60 L230 60 L230 40 L300 40";
function renderMap(b) {
  const moving = b.status === "on_the_way" || b.status === "late";
  const atHome = b.status === "in_progress" || b.status === "finished";
  const blocks = [[10,10,90,80],[140,10,70,30],[140,75,70,70],[250,60,80,90],[50,125,60,40]]
    .map(([x, y, w, h]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="#E9E9EE"/>`).join("");
  const route = b.status === "not_assigned" ? "" : `<path id="route" d="${ROUTE}" fill="none" stroke="${b.status === "late" ? "#B42318" : "#6E42E5"}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" ${moving ? "" : 'stroke-dasharray="2 9" opacity=".5"'}/>`;
  const home = `<g transform="translate(300 40)"><circle r="14" fill="#111"/><path d="M-6 2 L0 -5 L6 2 V7 H-6 Z" fill="#fff"/></g>`;
  const pill = moving ? `Arrives in ${b.etaMin} min · ${clock(b.etaMin)}` : b.status === "not_assigned" ? "Waiting for a professional to be assigned" : atHome ? `${b.pro} is at your home` : "";
  $("map").innerHTML = `<svg viewBox="0 0 340 170" width="100%" aria-hidden="true">${blocks}${route}${home}<g id="veh"></g></svg><div class="eta ${b.status === "late" ? "warn" : ""}">${pill}</div>`;
  $("map").setAttribute("aria-label", `Map. ${pill}`);
  if (moving) {
    const path = $("map").querySelector("#route");
    const at = path.getPointAtLength(path.getTotalLength() * Math.max(0.1, Math.min(0.9, 1 - b.etaMin / 30)));
    $("map").querySelector("#veh").innerHTML = `<circle cx="${at.x}" cy="${at.y}" r="15" fill="#fff" stroke="#6E42E5" stroke-width="3"/><text x="${at.x}" y="${at.y + 5}" text-anchor="middle" font-size="15">🛵</text>`;
  }
}

function renderTracker() {
  const b = booking();
  $("bkService").textContent = b.service;
  $("bkSlot").textContent = `Today, ${b.slot}`;
  $("bkPro").innerHTML = b.pro ? `<span class="av">${b.pro[0]}</span><span><b>${b.pro}</b><br><small>Your professional</small></span>` : `<span class="av muted">?</span><span><b>Not assigned yet</b></span>`;
  renderMap(b);
  $("bkStatus").textContent = statusText(b);
  $("bkStatus").className = `bk-status ${b.status === "late" || b.status === "in_progress" ? "warn" : ""}`;
  const at = STEP_AT[b.status];
  $("bkSteps").innerHTML = STEPS.map((t, i) => `<li class="${i < at ? "done" : i === at ? "now" : ""}">${t}</li>`).join("");
}

$("demoScenario").innerHTML = Object.entries(SCENARIOS).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join("");
$("demoService").innerHTML = SERVICES.map((s) => `<option>${s}</option>`).join("");
$("demoScenario").onchange = (e) => { state.scenario = e.target.value; renderTracker(); };
$("demoService").onchange = (e) => { state.service = e.target.value; renderTracker(); };
renderTracker();

function show(id) {
  for (const s of ["tracker", "chat"]) $(s).hidden = s !== id;
  $("navBack").hidden = id === "tracker";
  $("openHelp").hidden = id !== "tracker";
  $("barTitle").textContent = { tracker: "Your booking", chat: "Home Help" }[id];
  $("barTag").textContent = id === "tracker" ? "Live tracking" : state.human ? "Support agent in this chat" : "AI help · a person when it matters";
}
$("navBack").onclick = () => show("tracker");

function add(role, text, cls = "") {
  const d = document.createElement("div");
  d.className = `msg ${role} ${cls}`;
  d.textContent = text;
  $("log").append(d);
  d.scrollIntoView({ block: "end" });
  return d;
}

function offerHuman() {
  const box = document.createElement("div");
  box.className = "offer";
  box.innerHTML = `<button class="primary">Yes, connect me</button><button class="ghost">No, keep chatting</button>`;
  const [yes, no] = box.children;
  yes.onclick = () => { box.remove(); add("customer", "Yes, connect me"); handoff(); };
  no.onclick = () => { box.remove(); add("agent", "Okay. I’m here if you need anything else."); };
  $("log").append(box);
  box.scrollIntoView({ block: "end" });
}

$("openHelp").onclick = () => {
  const b = booking();
  if (state.human) return show("chat"); // agent already in the chat: reopen it
  state.history = []; state.issue = ""; state.severity = "minor";
  $("log").innerHTML = "";
  $("ctx").textContent = `${b.service} · ${statusText(b)}`;
  $("quick").innerHTML = [...QUICK[b.status], "Talk to a person"].map((q) => `<button type="button" class="chip">${q}</button>`).join("");
  show("chat");
  add("agent", `Hi, I’m Home Help. I can see your booking: ${statusText(b)} How can I help?`);
};

$("quick").onclick = (e) => {
  if (!e.target.matches(".chip")) return;
  const q = e.target.textContent;
  if (q === "Request a call") {
    add("customer", "Please call me.");
    add("sys", "Call requested. The agent will call your registered number. (Demo: no call is placed.)");
    return e.target.remove();
  }
  if (q === "Talk to a person") {
    add("customer", "I want to talk to a person.");
    state.history.push({ role: "customer", text: "I want to talk to a person." });
    state.issue ||= "Customer asked for a support person";
    add("agent", "Of course. Do you want to talk to a real support person now?");
    return offerHuman();
  }
  send(q);
};

$("form").onsubmit = (e) => { e.preventDefault(); send($("msg").value.trim()); };

async function send(message) {
  if (!message || state.busy) return;
  $("msg").value = "";
  add("customer", message);
  if (state.human) return add("sys", "Sent to the support agent. They reply here."); // AI steps back once a person has joined
  state.busy = true;
  const typing = add("agent", "Typing…", "typing");
  try {
    const r = await fetch("/api/chat", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ booking: booking(), message, history: state.history }),
    });
    const j = await r.json();
    typing.remove();
    if (!r.ok) { add("agent", j.error || "Something went wrong. Please try again."); return; }
    state.history.push({ role: "customer", text: message }, { role: "agent", text: j.reply });
    if (j.issue) state.issue = j.issue;
    const rank = { off_topic: 0, minor: 1, serious: 2, emergency: 3 };
    if (rank[j.severity] > rank[state.severity]) state.severity = j.severity;
    add("agent", j.reply, j.severity === "emergency" ? "emergency" : "");
    if (j.offer_human) offerHuman();
  } catch {
    typing.remove();
    add("agent", "I can’t connect right now. Do you want to talk to a real support person now?");
    offerHuman();
  } finally { state.busy = false; }
}

// Hand-off happens inside the same chat: a support agent joins first; a call is only a second step.
// shortcut: the agent's replies are scripted for the demo; a real build routes this chat to UC's support desk.
function handoff() {
  const b = booking();
  state.human = true;
  $("barTag").textContent = "Support agent in this chat";
  add("sys", "Connecting you to a support agent in this chat. They can see your booking and everything you’ve written, so you don’t need to repeat it.");
  const card = document.createElement("dl");
  card.className = "summary";
  // A late or unassigned pro is serious even if the customer went straight to "Talk to a person".
  const sev = state.severity === "emergency" ? "emergency" : ["late", "not_assigned"].includes(b.status) ? "serious" : state.severity;
  const level = { emergency: "Emergency", serious: "Serious", minor: "Minor", off_topic: "Minor" }[sev];
  for (const [k, v] of [["Service", `${b.service}, today ${b.slot}`], ["Live status", statusText(b)], ["Issue", state.issue || "Customer asked for help"], ["Priority", level]]) {
    const dt = document.createElement("dt"); dt.textContent = k;
    const dd = document.createElement("dd"); dd.textContent = v;
    card.append(dt, dd);
  }
  $("log").append(card);
  card.scrollIntoView({ block: "end" });
  $("quick").innerHTML = `<button type="button" class="chip">Request a call</button>`;
  const typing = add("human", "Support agent is typing…", "typing");
  setTimeout(() => {
    typing.remove();
    add("human", `Hi, I’m Aisha from support. I’ve read your chat. I can see: ${statusText(b)} I’m looking into this now and will update you right here. If it’s easier to talk, tap “Request a call”.`);
    rate();
  }, 1500);
}

function rate() {
  const box = document.createElement("div");
  box.className = "rate";
  box.innerHTML = `<p class="q">Did you feel helped?</p><div class="chips"><button class="chip" data-r="yes">Yes</button><button class="chip" data-r="no">No</button></div>`;
  box.querySelector(".chips").onclick = (e) => {
    if (!e.target.matches(".chip")) return;
    try { localStorage.setItem("homehelp_feedback", e.target.dataset.r); } catch {}
    box.innerHTML = `<p class="fine">Thanks. Your answer stays on this device.</p>`;
  };
  $("log").append(box);
  box.scrollIntoView({ block: "end" });
}
