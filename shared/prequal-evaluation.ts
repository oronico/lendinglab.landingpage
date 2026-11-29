import { z } from "zod";
import { RULES, checkDSR } from "./rules";

export const REVENUE_RANGES = [
  { value: "under_50k", label: "Under $50,000", midpoint: 25000 },
  { value: "50k_100k", label: "$50,000 – $99,999", midpoint: 75000 },
  { value: "100k_250k", label: "$100,000 – $249,999", midpoint: 175000 },
  { value: "250k_500k", label: "$250,000 – $499,999", midpoint: 375000 },
  { value: "500k_plus", label: "$500,000+", midpoint: 500000 },
  { value: "pre_revenue", label: "Pre-revenue (Year 0)", midpoint: 0 },
];

const CREDIT_MIDPOINTS: Record<string, number> = {
  below_650: 600,
  "650_699": 675,
  "700_749": 725,
  "750_plus": 775,
  unknown: 0,
};

export interface PrequalAnswers {
  state: string;
  yearsOperating: string;
  entityType: string;
  productType: string;
  amountRequested: number;
  termRequested: number | null;
  attQbo: boolean;
  attReconciled: boolean;
  attPayroll: boolean;
  attBankAccount: boolean;
  attNoCommingling: boolean;
  attBillsPaid: boolean;
  attContracts: boolean;
  attEnrollmentVerification: boolean;
  attBoardIndependence: boolean;
  attBoardResolution: boolean;
  revenueRange: string;
  creditRange: string;
}

export const boardAnswersSchema = z.object({
  attBoardIndependence: z.boolean().optional().default(false),
  attBoardResolution: z.boolean().optional().default(false),
});

export interface PrequalEvaluation {
  status: "qualified" | "flagged" | "ineligible";
  hardStops: string[];
  flags: string[];
  riskScore: number;
  dsrResult: string;
  suggestedAmount: number | null;
}

export function revenueMidpoint(range: string): number {
  return REVENUE_RANGES.find(r => r.value === range)?.midpoint ?? 0;
}

export function creditMidpoint(range: string): number {
  return CREDIT_MIDPOINTS[range] ?? 0;
}

export function evaluatePrequal(form: PrequalAnswers): PrequalEvaluation {
  const hardStops: string[] = [];
  const flags: string[] = [];
  let riskScore = 100;

  if (!form.attBankAccount) {
    hardStops.push("No dedicated business bank account");
    riskScore -= 30;
  }
  if (!form.attNoCommingling) {
    hardStops.push("Personal and business funds are commingled");
    riskScore -= 25;
  }
  if (!form.attPayroll) {
    hardStops.push("No formal payroll system");
    riskScore -= 20;
  }
  if (!form.attContracts) {
    hardStops.push("No signed tuition contracts for all enrolled students");
    riskScore -= 20;
  }

  const isYear0 = form.productType === "year0" || form.yearsOperating === "0";
  const isLOC = form.productType === "loc";

  if (isLOC || (!isYear0 && form.yearsOperating !== "0")) {
    if (!form.attQbo) {
      hardStops.push("QuickBooks Online is required for operating schools and LOC applicants");
      riskScore -= 20;
    }
  }

  if (form.state && (RULES.EXCLUDED_STATES as readonly string[]).includes(form.state)) {
    hardStops.push(`The Lending Lab is not currently available in ${RULES.EXCLUDED_STATES_DISPLAY[form.state]} due to regulatory requirements`);
  }

  const creditScore = creditMidpoint(form.creditRange);
  if (creditScore > 0 && creditScore < RULES.FICO_PREFERRED) {
    flags.push("Credit score below 650. Additional review required.");
    riskScore -= 10;
  }
  if (form.creditRange === "unknown") {
    flags.push("Credit score unknown. Will be verified during underwriting.");
    riskScore -= 5;
  }

  const revenue = revenueMidpoint(form.revenueRange);

  if (isLOC && revenue < RULES.LOC_MIN_ANNUAL_REVENUE && form.revenueRange !== "pre_revenue") {
    flags.push(`Revenue below $${(RULES.LOC_MIN_ANNUAL_REVENUE / 1000).toFixed(0)}K minimum for Line of Credit`);
    riskScore -= 10;
  }

  if (isLOC && form.yearsOperating === "0") {
    hardStops.push("Line of credit requires at least 12 months of operating history");
    riskScore -= 25;
  } else if (isLOC && form.yearsOperating === "1") {
    flags.push(`Less than ${RULES.LOC_MIN_MONTHS_OPERATING} months operating. LOC requires 12+ months.`);
    riskScore -= 10;
  }

  if (!form.attReconciled) {
    flags.push("Books not reconciled through last closed month");
    riskScore -= 5;
  }
  if (!form.attBillsPaid) {
    flags.push("Past-due bills reported. Review needed.");
    riskScore -= 5;
  }
  if (!form.attEnrollmentVerification) {
    flags.push("Enrollment verification documentation not ready");
    riskScore -= 5;
  }
  if (isYear0 && !form.attQbo) {
    flags.push("Year 0: must adopt QuickBooks Online before closing");
  }

  if (form.entityType === "501c3") {
    if (!form.attBoardIndependence) {
      hardStops.push(`Nonprofits must have an independent board of at least ${RULES.NONPROFIT_MIN_BOARD_SIZE} members unrelated to the organization and staff`);
      riskScore -= 25;
    }
    if (!form.attBoardResolution) {
      hardStops.push("Nonprofits must have a board resolution approved by the full board authorizing the loan");
      riskScore -= 20;
    }
  }

  let dsrResult = "";
  let suggestedAmount: number | null = null;

  if (form.amountRequested > 0 && (form.productType === "term_loan" || form.productType === "year0")) {
    const termYears = form.termRequested || 5;
    const dsr = checkDSR(revenue, form.amountRequested, termYears, isYear0);
    dsrResult = `DSR: ${(dsr.dsr * 100).toFixed(1)}% (cap: ${(dsr.cap * 100).toFixed(0)}%)`;

    if (!dsr.passes && revenue > 0) {
      const maxSafe = dsr.suggestedMax;
      if (maxSafe < form.amountRequested) {
        flags.push(`Debt-service ratio exceeds ${(dsr.cap * 100).toFixed(0)}% cap. Your estimated annual payment would consume ${(dsr.dsr * 100).toFixed(1)}% of revenue. Consider requesting $${maxSafe.toLocaleString()} or less.`);
        suggestedAmount = maxSafe;
        riskScore -= 10;
      }
    }
  }

  riskScore = Math.max(0, Math.min(100, riskScore));

  let status: PrequalEvaluation["status"] = "qualified";
  if (hardStops.length > 0) status = "ineligible";
  else if (flags.length > 0) status = "flagged";

  return { status, hardStops, flags, riskScore, dsrResult, suggestedAmount };
}
