// Run: npm test   (no API key needed: tests the safety net, not the model)
import test from "node:test";
import assert from "node:assert/strict";
import { triage, finalise, ASK_HUMAN } from "../api/chat.js";

test("serious and emergency words are caught without the model", () => {
  assert.equal(triage("the wax burned my leg"), "serious");
  assert.equal(triage("they broke the sink stand"), "serious");
  assert.equal(triage("the pro hasn't arrived yet"), "serious");
  assert.equal(triage("I can smell gas in the kitchen"), "emergency");
  assert.equal(triage("he touched me, I feel unsafe"), "emergency");
  assert.equal(triage("how long does deep cleaning take?"), null);
});

test("the stricter severity wins and a person is always offered", () => {
  const r = finalise({ reply: "Cool it under water.", severity: "minor", offer_human: false, issue: "burn" }, "wax burned me", "serious");
  assert.equal(r.severity, "serious");
  assert.equal(r.offer_human, true);
  assert.ok(r.reply.endsWith(ASK_HUMAN));
});

test("the offer question is asked once, not twice", () => {
  const r = finalise({ reply: "It can take 4 to 8 hours. Would you like me to connect you with a support person?", severity: "minor", offer_human: true }, "slow", null);
  assert.equal(r.reply, `It can take 4 to 8 hours. ${ASK_HUMAN}`);
});

test("no double question even when the model already added the standard one", () => {
  const r = finalise({ reply: `Ask how long is left. Would you like me to connect you with a support person? ${ASK_HUMAN}`, severity: "serious", offer_human: true }, "slow", null);
  assert.equal(r.reply, `Ask how long is left. ${ASK_HUMAN}`);
});

test("emergency replies always mention 112", () => {
  const r = finalise({ reply: "Please stay calm.", severity: "emergency", offer_human: true }, "gas smell", "emergency");
  assert.match(r.reply, /112/);
});

test("bad model output falls back safely", () => {
  const r = finalise({ severity: "nonsense" }, "is this normal?", null);
  assert.equal(r.severity, "minor");
  assert.equal(r.offer_human, false);
});

test("live booking status is turned into plain text, and bad input is cleaned", async () => {
  const { describeBooking } = await import("../api/chat.js");
  const late = describeBooking({ service: "Bathroom cleaning", status: "late", pro: "Ravi", slot: "4:00 PM", etaMin: 20, lateMin: 25 });
  assert.match(late.text, /Ravi is on the way, about 20 minutes away, and is running 25 minutes late/);
  const bad = describeBooking({ service: "Hack", status: "x", pro: "<script>", slot: "now", etaMin: -5 });
  assert.equal(bad.service, "Other");
  assert.match(bad.text, /the professional has left and is about 0 minutes away/);
});
