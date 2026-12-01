import { useState, useCallback, useEffect } from "react";
import { useLocation } from "wouter";
import { useMutation } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { track } from "@/lib/analytics";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ArrowRight, ArrowLeft, Loader2, CalendarClock, CheckCircle2, ChevronDown } from "lucide-react";
import { RULES } from "@shared/rules";
import { REVENUE_RANGES, evaluatePrequal } from "@shared/prequal-evaluation";
import { CONTENT } from "@shared/content";
import { WAITLIST_CLOSED_MESSAGE } from "@shared/lead-intake";

const US_STATES = [
  "AL","AK","AZ","AR","CA","CO","CT","DE","FL","GA","HI","ID","IL","IN","IA","KS","KY",
  "LA","ME","MD","MA","MI","MN","MS","MO","MT","NE","NV","NH","NJ","NM","NY","NC","ND",
  "OH","OK","OR","PA","RI","SC","SD","TN","TX","UT","VT","VA","WA","WV","WI","WY","DC"
];

const ENTITY_TYPES = [
  { value: "llc", label: "LLC" },
  { value: "corporation", label: "Corporation" },
  { value: "501c3", label: "501(c)(3) Nonprofit" },
];

const YEARS_OPTIONS = [
  { value: "0", label: "Year 0 (pre-launch)" },
  { value: "1", label: "Less than 1 year" },
  { value: "1-2", label: "1–2 years" },
  { value: "3+", label: "3+ years" },
];

const PRODUCT_OPTIONS = [
  { value: "term_loan", label: "Term Loan ($10K–$50K)" },
  { value: "loc", label: "Line of Credit (up to $100K)" },
  { value: "year0", label: "Year 0 Term Loan (pre-launch)" },
];

const CREDIT_RANGES = [
  { value: "below_650", label: "Below 650" },
  { value: "650_699", label: "650 – 699" },
  { value: "700_749", label: "700 – 749" },
  { value: "750_plus", label: "750+" },
  { value: "unknown", label: "I don't know" },
];

const TERM_AMOUNTS = [10000, 20000, 30000, 40000, 50000];
const LOC_AMOUNTS = [10000, 20000, 30000, 40000, 50000, 60000, 70000, 80000, 90000, 100000];

const TOTAL_STEPS = 5;

interface FormData {
  schoolName: string;
  state: string;
  yearsOperating: string;
  entityType: string;
  website: string;

  productType: string;
  amountRequested: number;
  termRequested: number;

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

  contactName: string;
  contactRole: string;
  contactEmail: string;
  contactPhone: string;

  honeypot: string;
}

const initialFormData: FormData = {
  schoolName: "",
  state: "",
  yearsOperating: "",
  entityType: "",
  website: "",
  productType: "",
  amountRequested: 0,
  termRequested: 5,
  attQbo: false,
  attReconciled: false,
  attPayroll: false,
  attBankAccount: false,
  attNoCommingling: false,
  attBillsPaid: false,
  attContracts: false,
  attEnrollmentVerification: false,
  attBoardIndependence: false,
  attBoardResolution: false,
  revenueRange: "",
  creditRange: "",
  contactName: "",
  contactRole: "",
  contactEmail: "",
  contactPhone: "",
  honeypot: "",
};

export default function PreQual() {
  const [, navigate] = useLocation();
  const [step, setStep] = useState(1);
  const [form, setForm] = useState<FormData>(initialFormData);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [startedAt] = useState(() => new Date().toISOString());

  useEffect(() => { track("prequal_started"); }, []);

  const submitLead = useMutation({
    mutationFn: async (payload: Record<string, unknown>) => {
      const res = await apiRequest("POST", "/api/leads", payload);
      return res.json();
    },
  });

  const update = useCallback((field: keyof FormData, value: unknown) => {
    setForm(prev => ({ ...prev, [field]: value }));
    setErrors(prev => {
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }, []);

  function validateStep(s: number): boolean {
    const errs: Record<string, string> = {};
    if (s === 1) {
      if (!form.schoolName.trim()) errs.schoolName = "School name is required";
      if (!form.state) errs.state = "State is required";
      if (!form.yearsOperating) errs.yearsOperating = "Please select years operating";
      if (!form.entityType) errs.entityType = "Entity type is required";
    } else if (s === 2) {
      if (!form.productType) errs.productType = "Please select a product";
      if (!form.amountRequested || form.amountRequested <= 0) errs.amountRequested = "Please select an amount";
      if ((form.productType === "term_loan" || form.productType === "year0") && !form.termRequested) errs.termRequested = "Please select a term";
    } else if (s === 3) {
      // no hard validation - all booleans default to false
    } else if (s === 4) {
      if (!form.revenueRange) errs.revenueRange = "Please select a revenue range";
      if (!form.creditRange) errs.creditRange = "Please select a credit score range";
    } else if (s === 5) {
      if (!form.contactName.trim()) errs.contactName = "Name is required";
      if (!form.contactEmail.trim()) errs.contactEmail = "Email is required";
      else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.contactEmail)) errs.contactEmail = "Valid email is required";
      if (!form.contactPhone.trim()) errs.contactPhone = "Phone is required";
      else if (form.contactPhone.replace(/\D/g, "").length < 10) errs.contactPhone = "Valid phone number is required";
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  }

  function next() {
    if (validateStep(step)) {
      track("prequal_step_completed", { step });
      setStep(prev => Math.min(prev + 1, TOTAL_STEPS));
    }
  }

  function back() {
    setStep(prev => Math.max(prev - 1, 1));
  }

  function runEvaluation() {
    return evaluatePrequal({
      ...form,
      termRequested: form.termRequested || null,
    });
  }

  async function handleSubmit() {
    if (!validateStep(5)) return;

    const { status, hardStops, flags, riskScore, dsrResult, suggestedAmount } = runEvaluation();

    const payload = {
      schoolName: form.schoolName,
      state: form.state,
      yearsOperating: form.yearsOperating,
      entityType: form.entityType,
      website: form.website || null,
      productType: form.productType,
      amountRequested: form.amountRequested,
      termRequested: (form.productType === "term_loan" || form.productType === "year0") ? form.termRequested : null,
      attQbo: form.attQbo,
      attReconciled: form.attReconciled,
      attPayroll: form.attPayroll,
      attBankAccount: form.attBankAccount,
      attNoCommingling: form.attNoCommingling,
      attBillsPaid: form.attBillsPaid,
      attContracts: form.attContracts,
      attEnrollmentVerification: form.attEnrollmentVerification,
      attBoardIndependence: form.attBoardIndependence,
      attBoardResolution: form.attBoardResolution,
      revenueRange: form.revenueRange,
      creditRange: form.creditRange,
      contactName: form.contactName,
      contactRole: form.contactRole || null,
      contactEmail: form.contactEmail,
      contactPhone: form.contactPhone,
      honeypot: form.honeypot,
      flags: flags.length > 0 ? flags : null,
      hardStops: hardStops.length > 0 ? hardStops : null,
      status,
      riskScore,
      dsrResult: dsrResult || null,
      suggestedAmount,
      applicationStartedAt: startedAt,
    };

    const amountBucket = form.amountRequested <= 15000 ? "10-15K" : form.amountRequested <= 30000 ? "15-30K" : form.amountRequested <= 50000 ? "30-50K" : "50K+";
    track("prequal_submitted", { status, productType: form.productType, amountBucket });

    let leadId = "";
    try {
      const result = await submitLead.mutateAsync(payload);
      leadId = result.id || "";
    } catch {
      track("prequal_error", { reason: "submission_failed" });
    }

    if (status === "ineligible") {
      navigate(`/outcome/ineligible?reasons=${encodeURIComponent(hardStops.join("|"))}`);
    } else if (status === "flagged") {
      navigate(`/outcome/flagged?flags=${encodeURIComponent(flags.join("|"))}&leadId=${leadId}`);
    } else {
      navigate(`/outcome/qualified?product=${form.productType}&leadId=${leadId}`);
    }
  }

  const progress = (step / TOTAL_STEPS) * 100;
  const isTermOrYear0 = form.productType === "term_loan" || form.productType === "year0";
  const amounts = form.productType === "loc" ? LOC_AMOUNTS : TERM_AMOUNTS;

  const [waitlistEmail, setWaitlistEmail] = useState("");
  const [waitlistSchool, setWaitlistSchool] = useState("");
  const [waitlistProduct, setWaitlistProduct] = useState("");
  const [waitlistHoneypot, setWaitlistHoneypot] = useState("");
  const [waitlistSubmitted, setWaitlistSubmitted] = useState(false);
  const [waitlistError, setWaitlistError] = useState("");

  const submitWaitlist = useMutation({
    mutationFn: async (payload: Record<string, unknown>) => {
      const res = await apiRequest("POST", "/api/waitlist", payload);
      return res.json();
    },
  });

  async function handleWaitlistSubmit() {
    setWaitlistError("");
    if (!waitlistEmail.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(waitlistEmail)) {
      setWaitlistError("Please enter a valid email address");
      return;
    }
    if (!waitlistSchool.trim()) {
      setWaitlistError("Please enter your school name");
      return;
    }
    try {
      await submitWaitlist.mutateAsync({
        email: waitlistEmail,
        schoolName: waitlistSchool,
        productInterest: waitlistProduct || null,
        honeypot: waitlistHoneypot,
      });
      setWaitlistSubmitted(true);
    } catch (err: any) {
      const msg = err?.message || "";
      setWaitlistError(msg.startsWith("403") ? WAITLIST_CLOSED_MESSAGE : "Something went wrong. Please try again.");
    }
  }

  if (!RULES.APPLICATIONS_OPEN) {
    return (
      <div className="min-h-screen flex flex-col font-sans">
        <Header />
        <main className="flex-1 py-20">
          <div className="container mx-auto px-4 sm:px-6 lg:px-8 max-w-lg">
            <Card className="shadow-lg border-0" data-testid="screen-waitlist">
              <CardContent className="pt-12 pb-12 text-center space-y-6">
                <div className="w-16 h-16 bg-secondary/10 rounded-full flex items-center justify-center mx-auto">
                  <CalendarClock className="w-8 h-8 text-secondary" />
                </div>
                <h1 className="text-2xl font-display font-bold text-primary">Applications Open {RULES.APPLICATIONS_OPEN_DATE}</h1>
                <p className="text-muted-foreground">
                  Cycle {RULES.CYCLE} applications are not yet open. Join the waitlist and we'll notify you when you can apply.
                </p>

                {waitlistSubmitted ? (
                  <div className="flex items-center justify-center gap-2 text-emerald-700 bg-emerald-50 p-4 rounded-lg">
                    <CheckCircle2 className="shrink-0 w-5 h-5" />
                    <span className="font-semibold">You're on the list. We'll be in touch.</span>
                  </div>
                ) : (
                  <form className="space-y-4 text-left" noValidate onSubmit={e => { e.preventDefault(); handleWaitlistSubmit(); }} data-testid="form-waitlist">
                    <div>
                      <Label htmlFor="wl-school">School name *</Label>
                      <Input id="wl-school" autoComplete="organization" data-testid="input-waitlist-school" value={waitlistSchool} onChange={e => setWaitlistSchool(e.target.value)} placeholder="Your school's name" />
                    </div>
                    <div>
                      <Label htmlFor="wl-email">Email *</Label>
                      <Input id="wl-email" data-testid="input-waitlist-email" type="email" autoComplete="email" value={waitlistEmail} onChange={e => setWaitlistEmail(e.target.value)} placeholder="you@school.org" />
                    </div>
                    <div>
                      <Label htmlFor="wl-product">Interested in</Label>
                      <Select value={waitlistProduct} onValueChange={setWaitlistProduct}>
                        <SelectTrigger id="wl-product" data-testid="select-waitlist-product"><SelectValue placeholder="Select product" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="term_loan">Term Loan</SelectItem>
                          <SelectItem value="loc">Line of Credit</SelectItem>
                          <SelectItem value="year0">Year 0 Term Loan</SelectItem>
                          <SelectItem value="unsure">Not sure yet</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="sr-only" aria-hidden="true">
                      <Label htmlFor="wl-hp">Leave blank</Label>
                      <Input id="wl-hp" value={waitlistHoneypot} onChange={e => setWaitlistHoneypot(e.target.value)} tabIndex={-1} autoComplete="off" />
                    </div>
                    {waitlistError && <p role="alert" className="text-xs text-destructive">{waitlistError}</p>}
                    <Button className="w-full bg-secondary hover:bg-secondary/90 text-white font-bold rounded-full h-12" data-testid="button-join-waitlist" type="submit" disabled={submitWaitlist.isPending}>
                      {submitWaitlist.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                      Join Waitlist
                    </Button>
                  </form>
                )}
              </CardContent>
            </Card>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col font-sans">
      <Header />
      <main className="flex-1 py-12 md:py-20">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 max-w-2xl">
          <div className="mb-8">
            <div className="flex justify-between text-xs text-muted-foreground mb-2">
              <span>Step {step} of {TOTAL_STEPS}</span>
              <span>{Math.round(progress)}% complete</span>
            </div>
            <div className="w-full h-2 bg-muted rounded-full overflow-hidden" data-testid="progress-bar">
              <div
                className="h-full bg-secondary rounded-full transition-all duration-500"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>

          <Card className="shadow-lg border-0">
            <CardContent className="pt-8 pb-8 space-y-6">
              {step === 1 && (
                <div className="space-y-6" data-testid="step-school">
                  <div>
                    <h2 className="text-2xl font-display font-bold text-primary">About Your School</h2>
                    <p className="text-sm text-muted-foreground mt-1">Basic information about your school.</p>
                  </div>

                  <div className="space-y-4">
                    <div>
                      <Label htmlFor="schoolName">School name *</Label>
                      <Input
                        id="schoolName"
                        aria-invalid={errors.schoolName ? true : undefined}
                        aria-describedby={errors.schoolName ? "schoolName-error" : undefined}
                        autoComplete="organization"
                        data-testid="input-school-name"
                        value={form.schoolName}
                        onChange={e => update("schoolName", e.target.value)}
                        placeholder="Your school's legal name"
                      />
                      {errors.schoolName && <p id="schoolName-error" className="text-xs text-destructive mt-1">{errors.schoolName}</p>}
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <Label htmlFor="state">State *</Label>
                        <div className="relative">
                          <select
                            id="state"
                            aria-invalid={errors.state ? true : undefined}
                            aria-describedby={errors.state ? "state-error" : undefined}
                            autoComplete="address-level1"
                            data-testid="select-state"
                            value={form.state}
                            onChange={(e) => update("state", e.target.value)}
                            className="flex h-9 w-full appearance-none items-center rounded-md border border-input bg-transparent px-3 py-2 pr-8 text-base md:text-sm shadow-sm ring-offset-background focus:outline-none focus:ring-1 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <option value="" disabled>Select state</option>
                            {US_STATES.map(s => <option key={s} value={s}>{s}</option>)}
                          </select>
                          <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 opacity-50" />
                        </div>
                        {errors.state && <p id="state-error" className="text-xs text-destructive mt-1">{errors.state}</p>}
                      </div>
                      <div>
                        <Label htmlFor="yearsOperating">Years operating *</Label>
                        <Select value={form.yearsOperating} onValueChange={v => {
                          update("yearsOperating", v);
                          if (v === "0" && form.productType === "loc") {
                            update("productType", "");
                            update("amountRequested", 0);
                          }
                        }}>
                          <SelectTrigger id="yearsOperating" aria-invalid={errors.yearsOperating ? true : undefined} aria-describedby={errors.yearsOperating ? "yearsOperating-error" : undefined} data-testid="select-years"><SelectValue placeholder="Select" /></SelectTrigger>
                          <SelectContent>
                            {YEARS_OPTIONS.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                          </SelectContent>
                        </Select>
                        {errors.yearsOperating && <p id="yearsOperating-error" className="text-xs text-destructive mt-1">{errors.yearsOperating}</p>}
                      </div>
                    </div>

                    <div>
                      <Label htmlFor="entityType">Legal entity type *</Label>
                      <Select value={form.entityType} onValueChange={v => update("entityType", v)}>
                        <SelectTrigger id="entityType" aria-invalid={errors.entityType ? true : undefined} aria-describedby={errors.entityType ? "entityType-error" : undefined} data-testid="select-entity"><SelectValue placeholder="Select entity type" /></SelectTrigger>
                        <SelectContent>
                          {ENTITY_TYPES.map(e => <SelectItem key={e.value} value={e.value}>{e.label}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      {errors.entityType && <p id="entityType-error" className="text-xs text-destructive mt-1">{errors.entityType}</p>}
                    </div>

                    <div>
                      <Label htmlFor="website">Website (optional)</Label>
                      <Input
                        id="website"
                        type="url"
                        autoComplete="url"
                        data-testid="input-website"
                        value={form.website}
                        onChange={e => update("website", e.target.value)}
                        placeholder="https://yourschool.com"
                      />
                    </div>
                  </div>
                </div>
              )}

              {step === 2 && (
                <div className="space-y-6" data-testid="step-product">
                  <div>
                    <h2 className="text-2xl font-display font-bold text-primary">Product Selection</h2>
                    <p className="text-sm text-muted-foreground mt-1">What type of financing are you looking for?</p>
                  </div>

                  <div className="space-y-4">
                    <div>
                      <Label id="productType-label">Product type *</Label>
                      <div role="radiogroup" aria-labelledby="productType-label" aria-invalid={errors.productType ? true : undefined} aria-describedby={errors.productType ? "productType-error" : undefined} className="grid gap-3 mt-2">
                        {PRODUCT_OPTIONS.map(opt => {
                          const isLocDisabled = opt.value === "loc" && form.yearsOperating === "0";
                          return (
                          <label
                            key={opt.value}
                            className={`flex items-center gap-3 p-4 rounded-lg border-2 transition-colors ${
                              isLocDisabled
                                ? "border-border bg-muted/50 cursor-not-allowed opacity-60"
                                : form.productType === opt.value
                                  ? "border-secondary bg-secondary/5 cursor-pointer"
                                  : "border-border hover:border-secondary/30 cursor-pointer"
                            }`}
                            data-testid={`option-product-${opt.value}`}
                          >
                            <input
                              type="radio"
                              name="productType"
                              value={opt.value}
                              checked={form.productType === opt.value}
                              disabled={isLocDisabled}
                              aria-describedby={isLocDisabled ? `${opt.value}-requirement` : undefined}
                              onChange={() => {
                                if (!isLocDisabled) {
                                  update("productType", opt.value);
                                  update("amountRequested", 0);
                                }
                              }}
                              className="sr-only"
                            />
                            <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${
                              form.productType === opt.value ? "border-secondary" : "border-muted-foreground"
                            }`}>
                              {form.productType === opt.value && <div className="w-2 h-2 rounded-full bg-secondary" />}
                            </div>
                            <div className="flex flex-col">
                              <span className="font-medium text-sm">{opt.label}</span>
                              {isLocDisabled && (
                                <span id={`${opt.value}-requirement`} className="text-xs text-muted-foreground">Requires 12+ months operating history</span>
                              )}
                            </div>
                          </label>
                          );
                        })}
                      </div>
                      {errors.productType && <p id="productType-error" className="text-xs text-destructive mt-1">{errors.productType}</p>}
                    </div>

                    {form.productType && (
                      <div>
                        <Label htmlFor="amountRequested">Amount requested *</Label>
                        <Select value={form.amountRequested ? String(form.amountRequested) : ""} onValueChange={v => update("amountRequested", Number(v))}>
                          <SelectTrigger id="amountRequested" aria-invalid={errors.amountRequested ? true : undefined} aria-describedby={errors.amountRequested ? "amountRequested-error" : undefined} data-testid="select-amount"><SelectValue placeholder="Select amount" /></SelectTrigger>
                          <SelectContent>
                            {amounts.map(a => (
                              <SelectItem key={a} value={String(a)}>${a.toLocaleString()}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {errors.amountRequested && <p id="amountRequested-error" className="text-xs text-destructive mt-1">{errors.amountRequested}</p>}
                      </div>
                    )}

                    {isTermOrYear0 && (
                      <div>
                        <Label htmlFor="termRequested">Loan term *</Label>
                        <Select value={String(form.termRequested)} onValueChange={v => update("termRequested", Number(v))}>
                          <SelectTrigger id="termRequested" aria-invalid={errors.termRequested ? true : undefined} aria-describedby={errors.termRequested ? "termRequested-error" : undefined} data-testid="select-term"><SelectValue placeholder="Select term" /></SelectTrigger>
                          <SelectContent>
                            {RULES.TERM_YEARS.map(y => (
                              <SelectItem key={y} value={String(y)}>{y} years</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {errors.termRequested && <p id="termRequested-error" className="text-xs text-destructive mt-1">{errors.termRequested}</p>}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {step === 3 && (
                <div data-testid="step-attestations">
                  <fieldset className="m-0 min-w-0 border-0 p-0">
                    <legend className="p-0">
                      <h2 className="text-2xl font-display font-bold text-primary">Attestations</h2>
                    </legend>
                    <p className="text-sm text-muted-foreground mt-1">Confirm the following about your school. Tick each one that is true today.</p>

                    <div className="mt-6 space-y-3">
                    {(Object.keys(CONTENT.attestationLabels) as Array<keyof typeof CONTENT.attestationLabels>).map(key => {
                      const fieldMap: Record<string, keyof FormData> = {
                        qbo: "attQbo",
                        reconciled: "attReconciled",
                        payroll: "attPayroll",
                        bankAccount: "attBankAccount",
                        noCommingling: "attNoCommingling",
                        billsPaid: "attBillsPaid",
                        contracts: "attContracts",
                        enrollmentVerification: "attEnrollmentVerification",
                      };
                      const field = fieldMap[key];
                      return (
                        <label
                          key={key}
                          className="flex items-start gap-3 p-3 rounded-lg border border-border has-[[role=checkbox]:enabled]:hover:border-secondary cursor-pointer transition-colors"
                          data-testid={`attestation-${key}`}
                        >
                          <Checkbox
                            checked={form[field] as boolean}
                            onCheckedChange={v => update(field, !!v)}
                            className="mt-0.5"
                          />
                          <span className="text-sm">{CONTENT.attestationLabels[key]}</span>
                        </label>
                      );
                    })}
                    </div>
                  </fieldset>

                  {form.entityType === "501c3" && (
                    <fieldset className="m-0 min-w-0 border-0 p-0">
                      <legend className="px-0 pt-5 pb-1 text-xs font-semibold text-muted-foreground uppercase tracking-wide">Nonprofit Requirements</legend>
                      <div className="mt-3 space-y-3">
                        {(Object.keys(CONTENT.nonprofitAttestationLabels) as Array<keyof typeof CONTENT.nonprofitAttestationLabels>).map(key => {
                          const fieldMap: Record<string, keyof FormData> = {
                            boardIndependence: "attBoardIndependence",
                            boardResolution: "attBoardResolution",
                          };
                          const field = fieldMap[key];
                          return (
                            <label
                              key={key}
                              className="flex items-start gap-3 p-3 rounded-lg border border-secondary/30 bg-secondary/5 has-[[role=checkbox]:enabled]:hover:border-secondary cursor-pointer transition-colors"
                              data-testid={`attestation-nonprofit-${key}`}
                            >
                              <Checkbox
                                checked={form[field] as boolean}
                                onCheckedChange={v => update(field, !!v)}
                                className="mt-0.5"
                              />
                              <span className="text-sm">{CONTENT.nonprofitAttestationLabels[key]}</span>
                            </label>
                          );
                        })}
                      </div>
                    </fieldset>
                  )}
                </div>
              )}

              {step === 4 && (
                <div className="space-y-6" data-testid="step-capacity">
                  <div>
                    <h2 className="text-2xl font-display font-bold text-primary">Financial Capacity</h2>
                    <p className="text-sm text-muted-foreground mt-1">We use ranges. We do not collect your SSN or exact figures.</p>
                  </div>

                  <div className="space-y-4">
                    <div>
                      <Label htmlFor="revenueRange">Annual business revenue (tuition + fees) *</Label>
                      <Select value={form.revenueRange} onValueChange={v => update("revenueRange", v)}>
                        <SelectTrigger id="revenueRange" aria-invalid={errors.revenueRange ? true : undefined} aria-describedby={errors.revenueRange ? "revenueRange-error" : undefined} data-testid="select-revenue"><SelectValue placeholder="Select range" /></SelectTrigger>
                        <SelectContent>
                          {REVENUE_RANGES.map(r => (
                            <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {errors.revenueRange && <p id="revenueRange-error" className="text-xs text-destructive mt-1">{errors.revenueRange}</p>}
                    </div>

                    <div>
                      <Label htmlFor="creditRange">Personal credit score range *</Label>
                      <Select value={form.creditRange} onValueChange={v => update("creditRange", v)}>
                        <SelectTrigger id="creditRange" aria-invalid={errors.creditRange ? true : undefined} aria-describedby={errors.creditRange ? "creditRange-hint creditRange-error" : "creditRange-hint"} data-testid="select-credit"><SelectValue placeholder="Select range" /></SelectTrigger>
                        <SelectContent>
                          {CREDIT_RANGES.map(c => (
                            <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <p id="creditRange-hint" className="text-xs text-muted-foreground mt-1">We do NOT pull your credit or collect your SSN.</p>
                      {errors.creditRange && <p id="creditRange-error" className="text-xs text-destructive mt-1">{errors.creditRange}</p>}
                    </div>
                  </div>
                </div>
              )}

              {step === 5 && (
                <div className="space-y-6" data-testid="step-contact">
                  <div>
                    <h2 className="text-2xl font-display font-bold text-primary">Contact Information</h2>
                    <p className="text-sm text-muted-foreground mt-1">How can we reach you about your application?</p>
                  </div>

                  <div className="space-y-4">
                    <div>
                      <Label htmlFor="contactName">Full name *</Label>
                      <Input
                        id="contactName"
                        aria-invalid={errors.contactName ? true : undefined}
                        aria-describedby={errors.contactName ? "contactName-error" : undefined}
                        autoComplete="name"
                        data-testid="input-contact-name"
                        value={form.contactName}
                        onChange={e => update("contactName", e.target.value)}
                        placeholder="First and last name"
                      />
                      {errors.contactName && <p id="contactName-error" className="text-xs text-destructive mt-1">{errors.contactName}</p>}
                    </div>

                    <div>
                      <Label htmlFor="contactRole">Role (optional)</Label>
                      <Input
                        id="contactRole"
                        autoComplete="organization-title"
                        data-testid="input-contact-role"
                        value={form.contactRole}
                        onChange={e => update("contactRole", e.target.value)}
                        placeholder="e.g. Founder, Executive Director"
                      />
                    </div>

                    <div>
                      <Label htmlFor="contactEmail">Email *</Label>
                      <Input
                        id="contactEmail"
                        aria-invalid={errors.contactEmail ? true : undefined}
                        aria-describedby={errors.contactEmail ? "contactEmail-error" : undefined}
                        data-testid="input-contact-email"
                        type="email"
                        autoComplete="email"
                        value={form.contactEmail}
                        onChange={e => update("contactEmail", e.target.value)}
                        placeholder="you@yourschool.com"
                      />
                      {errors.contactEmail && <p id="contactEmail-error" className="text-xs text-destructive mt-1">{errors.contactEmail}</p>}
                    </div>

                    <div>
                      <Label htmlFor="contactPhone">Phone *</Label>
                      <Input
                        id="contactPhone"
                        aria-invalid={errors.contactPhone ? true : undefined}
                        aria-describedby={errors.contactPhone ? "contactPhone-error" : undefined}
                        data-testid="input-contact-phone"
                        type="tel"
                        autoComplete="tel"
                        value={form.contactPhone}
                        onChange={e => update("contactPhone", e.target.value)}
                        placeholder="(555) 123-4567"
                      />
                      {errors.contactPhone && <p id="contactPhone-error" className="text-xs text-destructive mt-1">{errors.contactPhone}</p>}
                    </div>

                    <div className="sr-only" aria-hidden="true">
                      <Label htmlFor="honeypot">Leave this blank</Label>
                      <Input
                        id="honeypot"
                        tabIndex={-1}
                        autoComplete="off"
                        value={form.honeypot}
                        onChange={e => update("honeypot", e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="bg-muted/50 p-4 rounded-lg text-xs text-muted-foreground space-y-1">
                    <p className="font-semibold">One pre-qualification per school. Duplicate submissions will be flagged for review.</p>
                    {CONTENT.disclaimers.map((d, i) => (
                      <p key={i}>• {d}</p>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-between pt-4 border-t">
                {step > 1 ? (
                  <Button variant="outline" onClick={back} className="rounded-full" data-testid="button-back">
                    <ArrowLeft className="mr-2 h-4 w-4" /> Back
                  </Button>
                ) : (
                  <div />
                )}

                {step < TOTAL_STEPS ? (
                  <Button onClick={next} className="bg-secondary hover:bg-secondary/90 text-white rounded-full px-6 font-bold" data-testid="button-next">
                    Continue <ArrowRight className="ml-2 h-4 w-4" />
                  </Button>
                ) : (
                  <Button
                    onClick={handleSubmit}
                    disabled={submitLead.isPending}
                    className="bg-secondary hover:bg-secondary/90 text-white rounded-full px-6 font-bold"
                    data-testid="button-submit"
                  >
                    {submitLead.isPending ? (
                      <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Submitting...</>
                    ) : (
                      <>See my result <ArrowRight className="ml-2 h-4 w-4" /></>
                    )}
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </main>
      <Footer />
    </div>
  );
}
