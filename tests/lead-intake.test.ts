import { test } from "node:test";
import assert from "node:assert/strict";
import type { InsertLead } from "../shared/schema";
import { RULES } from "../shared/rules";
import { APPLICATIONS_CLOSED_MESSAGE, WAITLIST_CLOSED_MESSAGE, withServerVerdict } from "../shared/lead-intake";

function submission(overrides: Partial<InsertLead> = {}): InsertLead {
  return {
    schoolName: "Riverside Learning",
    state: "TX",
    yearsOperating: "3+",
    entityType: "llc",
    productType: "term_loan",
    amountRequested: 20000,
    termRequested: 5,
    attQbo: true,
    attReconciled: true,
    attPayroll: true,
    attBankAccount: true,
    attNoCommingling: true,
    attBillsPaid: true,
    attContracts: true,
    attEnrollmentVerification: true,
    revenueRange: "500k_plus",
    creditRange: "750_plus",
    contactName: "Pat Founder",
    contactEmail: "pat@riverside-learning.org",
    contactPhone: "5125550100",
    ...overrides,
  } as InsertLead;
}

test("a school that fails a hard gate is ineligible, whatever status it sent", () => {
  const forged = submission({
    attBankAccount: false,
    status: "qualified",
    riskScore: 100,
    flags: null,
    hardStops: null,
  });
  const lead = withServerVerdict(forged, forged);
  assert.equal(lead.status, "ineligible");
  assert.deepEqual(lead.hardStops, ["No dedicated business bank account"]);
  assert.equal(lead.riskScore, 70);
});

test("the risk score, flags, DSR line and suggested amount are the server's own", () => {
  const forged = submission({
    attReconciled: false,
    revenueRange: "under_50k",
    amountRequested: 50000,
    riskScore: 99,
    flags: ["nothing to see"],
    dsrResult: "DSR: 1%",
    suggestedAmount: 50000,
  });
  const lead = withServerVerdict(forged, forged);
  assert.equal(lead.status, "flagged");
  assert.ok(lead.flags?.includes("Books not reconciled through last closed month"));
  assert.ok(!lead.flags?.includes("nothing to see"));
  assert.match(lead.dsrResult ?? "", /^DSR: \d+\.\d% \(cap: 14%\)$/);
  assert.notEqual(lead.riskScore, 99);
  assert.ok((lead.suggestedAmount ?? Infinity) < 50000);
});

test("a clean school is qualified with nothing flagged", () => {
  const lead = withServerVerdict(submission(), submission());
  assert.equal(lead.status, "qualified");
  assert.equal(lead.flags, null);
  assert.equal(lead.hardStops, null);
  assert.equal(lead.riskScore, 100);
});

test("a new lead always starts in the review queue", () => {
  const forged = submission({ handoffStatus: "handed_off" });
  assert.equal(withServerVerdict(forged, forged).handoffStatus, "pending");
});

test("a nonprofit's board answers decide its board hard stops", () => {
  const nonprofit = submission({ entityType: "501c3" });
  const answered = withServerVerdict(nonprofit, {
    ...nonprofit,
    attBoardIndependence: true,
    attBoardResolution: true,
  });
  assert.equal(answered.status, "qualified");

  const unanswered = withServerVerdict(nonprofit, nonprofit);
  assert.equal(unanswered.status, "ineligible");
  assert.equal(unanswered.hardStops?.length, 2);

  const notBooleans = withServerVerdict(nonprofit, {
    ...nonprofit,
    attBoardIndependence: "yes",
    attBoardResolution: 1,
  });
  assert.equal(notBooleans.status, "ineligible");
});

test("while applications are closed, the API stores no lead", async (t) => {
  if (RULES.APPLICATIONS_OPEN) {
    t.skip("applications are open; this check covers the closed state");
    return;
  }
  process.env.DATABASE_URL ??= "postgresql://nobody@127.0.0.1:1/none";
  const { handler } = await import("../netlify/functions/api");
  const response = await handler(
    {
      httpMethod: "POST",
      path: "/api/leads",
      headers: { "x-forwarded-for": "198.51.100.7" },
      rawQuery: "",
      body: JSON.stringify({ ...submission(), status: "qualified" }),
    } as any,
    {} as any,
  );
  assert.equal(response?.statusCode, 403);
  const body = JSON.parse(response?.body ?? "{}");
  assert.equal(body.code, "applications_closed");
  assert.equal(body.message, APPLICATIONS_CLOSED_MESSAGE);
});

test("the waitlist is closed, so the API stores no sign-up", async () => {
  process.env.DATABASE_URL ??= "postgresql://nobody@127.0.0.1:1/none";
  const { handler } = await import("../netlify/functions/api");
  const response = await handler(
    {
      httpMethod: "POST",
      path: "/api/waitlist",
      headers: { "x-nf-client-connection-ip": "198.51.100.7" },
      rawQuery: "",
      body: JSON.stringify({ email: "pat@riverside-learning.org", schoolName: "Riverside Learning" }),
    } as any,
    {} as any,
  );
  assert.equal(response?.statusCode, 403);
  const body = JSON.parse(response?.body ?? "{}");
  assert.equal(body.code, "waitlist_closed");
  assert.equal(body.message, WAITLIST_CLOSED_MESSAGE);
});
