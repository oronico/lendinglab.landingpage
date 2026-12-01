import { test } from "node:test";
import assert from "node:assert/strict";
import { getClientIp } from "../netlify/functions/api";

test("uses the address Netlify saw the connection come from", () => {
  assert.equal(
    getClientIp({ headers: { "x-nf-client-connection-ip": "203.0.113.9", "x-forwarded-for": "198.51.100.1, 203.0.113.9" } }),
    "203.0.113.9",
  );
});

test("ignores an address the visitor typed into X-Forwarded-For", () => {
  assert.equal(
    getClientIp({ headers: { "x-forwarded-for": "198.51.100.1, 203.0.113.9" } }),
    "203.0.113.9",
  );
});

test("ignores a client-ip header the visitor sent", () => {
  assert.equal(getClientIp({ headers: { "client-ip": "198.51.100.1" } }), "unknown");
});

test("refuses a value that is not an address", () => {
  assert.equal(getClientIp({ headers: { "x-nf-client-connection-ip": "'; drop table leads; --" } }), "unknown");
  assert.equal(getClientIp({ headers: { "x-forwarded-for": "198.51.100.1, not-an-ip" } }), "unknown");
});

test("accepts IPv6", () => {
  assert.equal(getClientIp({ headers: { "x-nf-client-connection-ip": "2001:db8::1" } }), "2001:db8::1");
});
