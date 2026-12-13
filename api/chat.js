// POST /api/chat  { booking: {service, status, pro, slot, etaMin, lateMin, startedMin, expectedMin}, message, history: [{role:"customer"|"agent", text}] }
// booking = live tracker data. In the real app it comes from the booking system; in the MVP from a demo booking.
// Returns { reply, severity, offer_human, issue }.
// The agent only talks: it never books, cancels, pays, or messages the company or the pro.
// Nothing is stored or logged. Keys stay on the server.
import fs from "node:fs";
import path from "node:path";

const PROMPT = "prompts/help_agent_v1.txt";
const MAX_CHARS = 800;
const MAX_TURNS = 12;
const PER_MINUTE = 10;
const PER_DAY = 150;

export const SERVICES = ["Bathroom cleaning", "Full home deep cleaning", "Kitchen cleaning", "Sofa or carpet cleaning", "AC service or repair",
  "Appliance repair", "Plumbing", "Electrical work", "Carpentry", "Pest control", "Salon at home (women)", "Salon at home (men)", "Massage at home", "Painting", "Other"];
export const STATUSES = ["not_assigned", "on_the_way", "late", "in_progress", "finished"];

const num = (v, max = 600) => Math.max(0, Math.min(max, Math.round(Number(v) || 0)));
// Turns the tracker data into plain sentences for the AI. Only known fields, cleaned, ever reach the prompt.
export function describeBooking(b = {}) {
  const service = SERVICES.includes(b.service) ? b.service : "Other";
  const status = STATUSES.includes(b.status) ? b.status : "on_the_way";
  const pro = /^[A-Za-z .]{1,20}$/.test(b.pro || "") ? b.pro : "the professional";
  const slot = /^[0-9:]{4,5} ?(AM|PM)$/.test(b.slot || "") ? b.slot : "the booked time";
  const text = {
    not_assigned: `Booked for today, ${slot}. No professional has been assigned yet.`,
    on_the_way: `Booked for today, ${slot}. ${pro} has left and is about ${num(b.etaMin)} minutes away. On time.`,
    late: `Booked for today, ${slot}. ${pro} is on the way, about ${num(b.etaMin)} minutes away, and is running ${num(b.lateMin)} minutes late.`,
    in_progress: `${pro} arrived and started ${num(b.startedMin)} minutes ago. This service usually takes about ${num(b.expectedMin)} minutes.`,
    finished: `${pro} finished the job ${num(b.startedMin)} minutes ago.`,
  }[status];
  return { service, status, text };
}
const SEVERITIES = ["minor", "serious", "emergency", "off_topic"];
export const ASK_HUMAN = "Do you want to talk to a real support person now?";

// Safety net that does not depend on the model: words that always mean "bring in a person".
const EMERGENCY = /\b(fire|smoke|gas (leak|smell)|smell(s|ing)?( of)? gas|electric shock|got a shock|unconscious|bleeding (a lot|heavily)|threat(en)?|unsafe|scared|harass|touched me|inappropriate(ly)? touch)/i;
const SERIOUS = /\b(burn(t|ed|s)?|injur(y|ed)|cut (my|me)|bleed|damag(e|ed)|broke(n)?|crack(ed)?|scratch(ed)?|stain(ed)?|stole(n)?|missing|theft|rude|shout(ed|ing)?|abus(e|ive)|drunk|not (turned|showed) up|no[- ]show|hasn'?t (come|arrived)|not arrived|left (the job )?(half|unfinished|midway)|extra (money|charge|cash)|asking for more money|refund|human|real person|support person|agent|manager|complain)/i;

export function triage(text) {
  if (EMERGENCY.test(text)) return "emergency";
  if (SERIOUS.test(text)) return "serious";
  return null;
}

let prompt = null;
const loadPrompt = () => (prompt ??= fs.readFileSync(path.join(process.cwd(), PROMPT), "utf8"));

// Best-effort in-memory rate limit per server instance. IPs are not stored anywhere else.
const hits = new Map();
function limited(ip) {
  const now = Date.now();
  const h = (hits.get(ip) || []).filter((t) => now - t < 86_400_000);
  if (h.filter((t) => now - t < 60_000).length >= PER_MINUTE || h.length >= PER_DAY) { hits.set(ip, h); return true; }
  h.push(now); hits.set(ip, h);
  if (hits.size > 5000) hits.clear();
  return false;
}

function parseJSON(text) {
  text = text.replace(/<think>[\s\S]*?<\/think>/g, "").trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
  try { return JSON.parse(text); } catch {
    const m = text.match(/\{[\s\S]*\}/);
    if (m) return JSON.parse(m[0]);
    throw new Error("Model did not return JSON");
  }
}

const GEMINI_KEYS = [process.env.LLM_API_KEY_GEMINI, process.env.LLM_API_KEY, process.env.LLM_API_KEY_GEMINI_3].filter(Boolean);

async function gemini(text) {
  const model = process.env.LLM_MODEL || "gemini-3.1-flash-lite";
  let last;
  for (const key of GEMINI_KEYS) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text }] }], generationConfig: { temperature: 0.3, responseMimeType: "application/json" } }),
      signal: AbortSignal.timeout(12_000),
    });
    if (r.ok) { const j = await r.json(); return parseJSON(j.candidates[0].content.parts.map((p) => p.text || "").join("")); }
    last = new Error(`gemini ${r.status}`);
    if (r.status !== 429) break;
  }
  throw last || new Error("no Gemini key configured");
}

async function groq(text) {
  if (!process.env.LLM_FALLBACK_API_KEY) throw new Error("no fallback key");
  const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.LLM_FALLBACK_API_KEY}` },
    body: JSON.stringify({ model: process.env.LLM_FALLBACK_MODEL || "qwen/qwen3.8-27b", temperature: 0.3, response_format: { type: "json_object" }, messages: [{ role: "user", content: text }] }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!r.ok) throw new Error(`groq ${r.status}`);
  const j = await r.json();
  return parseJSON(j.choices[0].message.content);
}

// Merge the model's answer with the safety net. The stricter of the two always wins.
export function finalise(out, message, rule) {
  const rank = { off_topic: 0, minor: 1, serious: 2, emergency: 3 };
  let severity = SEVERITIES.includes(out?.severity) ? out.severity : "minor";
  if (rule && rank[rule] > rank[severity]) severity = rule;
  let reply = String(out?.reply || "").trim();
  let offer = out?.offer_human === true || severity === "serious" || severity === "emergency";
  if (severity === "emergency" && !/112/.test(reply)) reply = `If anyone is in danger, move to a safe place and call 112 now. ${reply}`.trim();
  // One clear question only: drop the model's own "shall I connect you?" before adding the standard one.
  if (offer) reply = `${reply.split(ASK_HUMAN).join("").replace(/[^.?!]*(support person|connect you|real person|human)[^.?!]*\?/gi, "").replace(/\s+/g, " ").trim()} ${ASK_HUMAN}`.trim();
  const issue = String(out?.issue || message).slice(0, 120);
  return { reply, severity, offer_human: offer, issue };
}

const scrub = (s) => String(s).replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[email]").replace(/(?<!\d)(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}(?!\d)/g, "[phone]");

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  const ip = (req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "unknown").split(",")[0].trim();
  if (limited(ip)) return res.status(429).json({ error: "Too many messages. Please wait a minute and try again." });

  let body; try { body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {}; } catch { return res.status(400).json({ error: "Bad request." }); }
  const message = scrub(String(body.message || "").trim());
  if (!message) return res.status(400).json({ error: "Type a message first." });
  if (message.length > MAX_CHARS) return res.status(400).json({ error: `Please keep it under ${MAX_CHARS} characters.` });
  const booking = describeBooking(body.booking);
  const history = (Array.isArray(body.history) ? body.history : []).slice(-MAX_TURNS)
    .map((m) => `${m.role === "agent" ? "Home Help" : "Customer"}: ${scrub(String(m.text || "")).slice(0, MAX_CHARS)}`).join("\n") || "(none)";

  const fill = (tpl, vals) => Object.entries(vals).reduce((s, [k, v]) => s.split(`{${k}}`).join(String(v)), tpl);
  const text = fill(loadPrompt(), { service: booking.service, booking: booking.text, history, message });
  const rule = triage(message);

  let out;
  try { out = await gemini(text); } catch { try { out = await groq(text); } catch { out = null; } }
  res.setHeader("Cache-Control", "no-store");
  if (!out) {
    // Model down: never leave the customer alone. Offer a person straight away.
    return res.status(200).json(finalise({ reply: "Sorry, I can't answer right now.", severity: rule || "serious", offer_human: true, issue: message }, message, rule));
  }
  return res.status(200).json(finalise(out, message, rule));
}
