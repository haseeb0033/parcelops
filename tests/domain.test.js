import test from "node:test";
import assert from "node:assert/strict";
import { parseCsv, riskRank, scoreShipment, toCsv } from "../src/domain.js";

const today = Date.parse("2026-03-10T12:00:00Z");
const shipment = (overrides = {}) => ({
  tracking: "ABC123",
  status: "In transit",
  eta: "2026-03-12",
  promisedAt: "2026-03-12",
  ...overrides,
});

test("scores delivery exceptions as critical regardless of dates", () => {
  assert.equal(scoreShipment(shipment({ status: "Exception" }), today).key, "critical");
});

test("distinguishes late, watch-window, and on-time deliveries", () => {
  assert.equal(scoreShipment(shipment({ eta: "2026-03-15", promisedAt: "2026-03-12" }), today).key, "critical");
  assert.equal(scoreShipment(shipment({ eta: "2026-03-12", promisedAt: "2026-03-11" }), today).key, "at-risk");
  assert.equal(scoreShipment(shipment({ eta: "2026-03-11", promisedAt: "2026-03-11" }), today).key, "watch");
  assert.equal(scoreShipment(shipment(), today).key, "on-track");
});

test("treats delivered and overdue shipments explicitly", () => {
  assert.equal(scoreShipment(shipment({ status: "Delivered", eta: "2026-03-01" }), today).key, "delivered");
  assert.equal(scoreShipment(shipment({ eta: "2026-03-09" }), today).key, "critical");
  assert.equal(scoreShipment(shipment({ eta: "2026-03-10", promisedAt: "2026-03-10" }), today).key, "watch");
});

test("parses quoted CSV fields, escaped quotes, and canonicalizes carrier statuses", () => {
  const parsed = parseCsv('Tracking Number,Customer,Carrier,Status,ETA,Promised Delivery\r\nABC123,"Lee, ""Sam""",UPS,in transit,2026-03-12,2026-03-12\r\n');
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].customer, 'Lee, "Sam"');
  assert.equal(parsed[0].tracking, "ABC123");
  assert.equal(parsed[0].status, "In transit");
});

test("rejects CSV without tracking numbers and malformed quote sequences", () => {
  assert.throws(() => parseCsv("Customer,Status\nSam,In transit"), /Tracking/);
  assert.throws(() => parseCsv('Tracking,Customer\nABC,"Sam'), /unclosed/);
  assert.throws(() => parseCsv('Tracking,Customer\nABC,"Sam"bad'), /after a quoted field/);
  assert.throws(() => parseCsv("Tracking,Customer\n,Sam"), /missing a tracking/);
});

test("exports CSV with escaped fields and round-trips importable columns", () => {
  const csv = toCsv([shipment({ customer: 'Sam "Lee", Jr.', lastEvent: "Arrived\nat hub" })]);
  const parsed = parseCsv(csv);
  assert.equal(parsed[0].tracking, "ABC123");
  assert.equal(parsed[0].customer, 'Sam "Lee", Jr.');
  assert.equal(parsed[0].lastEvent, "Arrived\nat hub");
});

test("sort rank follows shipment urgency", () => {
  const ranked = [
    shipment({ status: "Delivered" }),
    shipment(),
    shipment({ status: "Exception" }),
    shipment({ eta: "2026-03-12", promisedAt: "2026-03-11" }),
  ].map((item) => riskRank(item, today));
  assert.deepEqual(ranked, [4, 3, 0, 1]);
});
