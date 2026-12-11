// Run with: npm test   (uses Node's built-in test runner, no extra packages)
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Point kschema at a temporary folder BEFORE the app code is loaded.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "appointments-test-"));
process.env.DATA_PATH = dir;
const file = path.join(dir, "Appointments.json");
const app = await import("../src/appointments.js");

beforeEach(() => fs.writeFileSync(file, "[]"));

const patient = (name = "Asha Rao", mobile = "9876543210") => app.register({ name, mobile });
const rejects = (fn, status, message) =>
  assert.throws(fn, (e) => e.status === status && (!message || message.test(e.message)));

test("register assigns sequential appointment numbers and starts Waiting", () => {
  const a = patient("Asha Rao");
  const b = patient("Ravi Kumar", "9812345678");
  assert.equal(a.appointmentNo, "A-001");
  assert.equal(b.appointmentNo, "A-002");
  assert.equal(a.status, "Waiting");
});

test("register saves to the JSON file", () => {
  patient();
  const saved = JSON.parse(fs.readFileSync(file, "utf-8"));
  assert.equal(saved.length, 1);
  assert.equal(saved[0].name, "Asha Rao");
});

test("register validates name and mobile", () => {
  rejects(() => patient("", "9876543210"), 400, /name/);
  rejects(() => patient("A", "9876543210"), 400, /name/);
  rejects(() => patient("Asha Rao", "123"), 400, /mobile/);
  rejects(() => patient("Asha Rao", "98765abcde"), 400, /mobile/);
  assert.equal(app.list().length, 0, "rejected patients must not be saved");
});

test("register tidies the mobile number", () => {
  assert.equal(patient("Asha Rao", "98765 43210").mobile, "9876543210");
  assert.equal(patient("Ravi Kumar", "98123-45678").mobile, "9812345678");
});

test("call makes an appointment current; the latest call wins", () => {
  const a = patient("Asha Rao");
  const b = patient("Ravi Kumar", "9812345678");
  assert.equal(app.current(), null);
  app.call(b.pk);
  assert.equal(app.current().pk, b.pk);
  app.call(a.pk);
  assert.equal(app.current().pk, a.pk);
});

test("status changes: Completed stays current, Waiting drops it", () => {
  const a = patient();
  app.call(a.pk);
  assert.equal(app.setStatus(a.pk, "Completed").status, "Completed");
  assert.equal(app.current().status, "Completed");
  app.setStatus(a.pk, "Waiting");
  assert.equal(app.current(), null);
});

test("setStatus rejects unknown statuses and unknown appointments", () => {
  const a = patient();
  rejects(() => app.setStatus(a.pk, "Nope"), 400, /status/);
  rejects(() => app.setStatus(999, "Called"), 404);
  rejects(() => app.call(999), 404);
});

test("callNext calls the longest-waiting patient, then runs out", () => {
  const a = patient("Asha Rao");
  const b = patient("Ravi Kumar", "9812345678");
  assert.equal(app.callNext().pk, a.pk);
  assert.equal(app.callNext().pk, b.pk);
  rejects(() => app.callNext(), 409, /waiting/);
});

test("stats counts each status", () => {
  const a = patient("Asha Rao");
  patient("Ravi Kumar", "9812345678");
  patient("Meera Nair", "9123456780");
  app.call(a.pk);
  app.setStatus(a.pk, "Completed");
  app.callNext();
  assert.deepEqual(app.stats(), { total: 3, waiting: 1, called: 1, completed: 1 });
});

test("recent lists earlier calls newest first and excludes the current one", () => {
  const a = patient("Asha Rao");
  const b = patient("Ravi Kumar", "9812345678");
  const c = patient("Meera Nair", "9123456780");
  app.call(a.pk);
  app.call(b.pk);
  app.call(c.pk);
  assert.deepEqual(app.recent().map((x) => x.pk), [b.pk, a.pk]);
});

test("state bundles current, next in queue, recent and stats", () => {
  const a = patient("Asha Rao");
  const b = patient("Ravi Kumar", "9812345678");
  app.call(a.pk);
  const s = app.state();
  assert.equal(s.current.pk, a.pk);
  assert.equal(s.next.pk, b.pk);
  assert.equal(s.stats.waiting, 1);
});

test("remove deletes the appointment", () => {
  const a = patient();
  app.remove(a.pk);
  assert.equal(app.list().length, 0);
  rejects(() => app.remove(a.pk), 404);
});
