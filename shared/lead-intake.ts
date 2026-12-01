import type { InsertLead } from "./schema";
import { boardAnswersSchema, evaluatePrequal } from "./prequal-evaluation";

export const APPLICATIONS_CLOSED_MESSAGE =
  "Applications are closed right now. Lending Lab now runs at www.lendinglab.org.";

export const WAITLIST_CLOSED_MESSAGE =
  "The waitlist is closed. Lending Lab now runs at www.lendinglab.org.";

export function withServerVerdict(lead: InsertLead, rawBody: unknown): InsertLead {
  const board = boardAnswersSchema.safeParse(rawBody ?? {});
  const verdict = evaluatePrequal({
    state: lead.state,
    yearsOperating: lead.yearsOperating,
    entityType: lead.entityType,
    productType: lead.productType,
    amountRequested: lead.amountRequested,
    termRequested: lead.termRequested ?? null,
    attQbo: lead.attQbo,
    attReconciled: lead.attReconciled,
    attPayroll: lead.attPayroll,
    attBankAccount: lead.attBankAccount,
    attNoCommingling: lead.attNoCommingling,
    attBillsPaid: lead.attBillsPaid,
    attContracts: lead.attContracts,
    attEnrollmentVerification: lead.attEnrollmentVerification,
    attBoardIndependence: board.success ? board.data.attBoardIndependence : false,
    attBoardResolution: board.success ? board.data.attBoardResolution : false,
    revenueRange: lead.revenueRange,
    creditRange: lead.creditRange,
  });
  return {
    ...lead,
    status: verdict.status,
    riskScore: verdict.riskScore,
    flags: verdict.flags.length > 0 ? verdict.flags : null,
    hardStops: verdict.hardStops.length > 0 ? verdict.hardStops : null,
    dsrResult: verdict.dsrResult || null,
    suggestedAmount: verdict.suggestedAmount,
    handoffStatus: "pending",
  };
}
