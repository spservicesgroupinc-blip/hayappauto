import type {
  AuditCompareInput,
  AuditCompareResult,
  ChangeOrderDraftInput,
  ChangeOrderLineItem,
  ChangeOrderOperationResult,
  EmailChangeOrderInput,
  EmailSupplementInput,
  EstimatingSetupResult,
  JobRecord,
  MasterInfoUpdateInput,
  OpenJobListItem,
  ParsedEstimateSummary,
  SupplementReportInput,
  SupplementReportResult,
  XactimateFile,
} from '../types/operations';

export const DEFAULT_APPS_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbyqe7YEOABFT2Hzfg0EeRTROfLiHWzkiLmXJT5LxDpZqTHHRkKQmY1eEdg4MdgEbSm_/exec';

export type AppsScriptAction =
  | 'health'
  | 'health_check'
  | 'list_open_jobs'
  | 'lookup_job'
  | 'generate_change_order'
  | 'update_master_info'
  | 'email_change_order'
  | 'setup'
  | 'list_xactimate_files'
  | 'parse_xactimate_estimate'
  | 'audit_and_compare_estimates'
  | 'generate_supplement_report'
  | 'email_supplement_pdf';

export interface AppsScriptConfig {
  url: string;
  secret: string;
}

export interface AppsScriptResult<T = Record<string, unknown>> {
  ok: boolean;
  data?: T;
  rawText?: string;
  error?: string;
}

export function calculateLineItemsNetTotal(items: ChangeOrderLineItem[]): number {
  return items.reduce((sum, item) => {
    const cleaned = item.amount.replace(/[$,\s]/g, '');
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? sum + parsed : sum;
  }, 0);
}

export function formatCurrency(amount: number, signed = false): string {
  const abs = Math.abs(amount).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (amount < 0) return `-$${abs}`;
  if (signed && amount > 0) return `+$${abs}`;
  return `$${abs}`;
}

export function normalizeCoNumber(coTab: string): number | undefined {
  const match = coTab.match(/([1-5])/);
  return match ? Number(match[1]) : undefined;
}

function toNum(v: unknown): number | undefined {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v.replace(/[$,\s]/g, ''));
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

/**
 * Calls the Hays+Sons Operations Data Service directly.
 * Uses GET for `health_check`, `lookup_job`, and `list_open_jobs`;
 * uses POST form-encoded (`secret`, `action`, `payload`) for all state-mutating and estimating actions.
 */
export async function callAppsScript<T = Record<string, unknown>>(
  action: AppsScriptAction,
  payload: Record<string, unknown>,
  config: AppsScriptConfig
): Promise<AppsScriptResult<T>> {
  const baseUrl = (config.url || DEFAULT_APPS_SCRIPT_URL).trim();
  const secret = (config.secret || '').trim();

  if (!baseUrl) {
    return {
      ok: false,
      error: 'Operations Data Service URL is empty. Configure it in Connection Settings.',
    };
  }

  try {
    let response: Response;
    if (action === 'health' || action === 'health_check') {
      const params = new URLSearchParams({ action: 'health_check' });
      response = await fetch(`${baseUrl}?${params.toString()}`, {
        method: 'GET',
        redirect: 'follow',
      });
    } else if (action === 'lookup_job') {
      const params = new URLSearchParams();
      if (secret) params.set('secret', secret);
      params.set('action', 'lookup_job');
      params.set('query', String(payload.query ?? ''));
      response = await fetch(`${baseUrl}?${params.toString()}`, {
        method: 'GET',
        redirect: 'follow',
      });
    } else if (action === 'list_open_jobs') {
      const params = new URLSearchParams();
      if (secret) params.set('secret', secret);
      params.set('action', 'list_open_jobs');
      if (payload.query) params.set('query', String(payload.query));
      if (payload.estimator) params.set('estimator', String(payload.estimator));
      if (payload.pm) params.set('pm', String(payload.pm));
      if (payload.limit) params.set('limit', String(payload.limit));
      response = await fetch(`${baseUrl}?${params.toString()}`, {
        method: 'GET',
        redirect: 'follow',
      });
    } else {
      const formBody = new URLSearchParams();
      if (secret) formBody.set('secret', secret);
      formBody.set('action', action);
      formBody.set('payload', JSON.stringify(payload));
      response = await fetch(baseUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
        },
        body: formBody.toString(),
        redirect: 'follow',
      });
    }

    const rawText = await response.text();
    if (!response.ok) {
      return {
        ok: false,
        rawText,
        error: `Operations Service HTTP ${response.status}: ${rawText.slice(0, 220)}`,
      };
    }

    try {
      const parsed = JSON.parse(rawText) as Record<string, unknown>;
      if (parsed && parsed.ok === false) {
        return {
          ok: false,
          data: parsed as T,
          rawText,
          error: String(parsed.error || parsed.message || 'Operations Service returned an error.'),
        };
      }
      if (parsed && typeof parsed.error === 'string' && parsed.error.length > 0) {
        return {
          ok: false,
          data: parsed as T,
          rawText,
          error: parsed.error,
        };
      }
      return { ok: true, data: parsed as T, rawText };
    } catch {
      return { ok: true, rawText };
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      error: /failed to fetch|cors|network/i.test(message)
        ? 'Direct Operations Service request was blocked by browser CORS or network policy. Switch to Conversational Assistant mode in Settings or verify service deployment access.'
        : message,
    };
  }
}

// =============================================================================
// STRUCTURED JSON PAYLOAD BUILDERS (MATCHING BACKEND v9 EXACTLY)
// =============================================================================

export function buildChangeOrderPayload(input: ChangeOrderDraftInput): Record<string, unknown> {
  const validItems = input.lineItems
    .filter((i) => i.description.trim() || i.amount.trim())
    .slice(0, 17)
    .map((i) => ({
      description: i.description.trim(),
      amount: Number(i.amount.replace(/[$,\s]/g, '')) || 0,
    }));

  const isJobNum = /^[A-Z]-\d{2}-\d{4}-[A-Z0-9]+$/i.test(input.jobQuery.trim());
  const payload: Record<string, unknown> = {
    ...(isJobNum
      ? { jobNumber: input.jobQuery.trim().toUpperCase() }
      : { customer: input.jobQuery.trim() }),
    lineItems: validItems,
    insuranceRelated: input.insuranceRelated,
  };

  if (input.priorCosAuthorized) payload.priorCosAuthorized = true;

  const coNum = normalizeCoNumber(input.coTab);
  if (coNum) payload.coNumber = coNum;
  if (input.projectManager.trim()) payload.projectManager = input.projectManager.trim();
  if (input.originalContractSum.trim()) {
    const num = Number(input.originalContractSum.replace(/[$,\s]/g, ''));
    if (Number.isFinite(num)) payload.originalContractSum = num;
  }
  if (input.briefDescription.trim()) payload.briefDescription = input.briefDescription.trim();

  if (input.includeEmail) {
    payload.emailMode = input.emailMode;
    const toList = [
      ...input.emailToPresets,
      ...input.emailToCustom
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    ];
    if (toList.length > 0) payload.emailTo = toList.join(', ');
    const ccList = [
      ...input.emailCcTeam,
      ...input.emailCcCustom
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    ];
    if (ccList.length > 0) payload.emailCc = ccList.join(', ');
    payload.ccDash = input.ccDash;
    if (input.emailNote.trim()) payload.emailNote = input.emailNote.trim();
  }

  return payload;
}

export function buildMasterUpdatePayload(input: MasterInfoUpdateInput): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  if (input.jobQuery.trim()) {
    const isJobNum = /^[A-Z]-\d{2}-\d{4}-[A-Z0-9]+$/i.test(input.jobQuery.trim());
    if (isJobNum) payload.jobNumber = input.jobQuery.trim().toUpperCase();
    else payload.customer = input.jobQuery.trim();
  }
  if (input.originalContractSum.trim()) {
    const num = Number(input.originalContractSum.replace(/[$,\s]/g, ''));
    if (Number.isFinite(num)) payload.originalContractSum = num;
  }
  if (input.projectManager.trim()) payload.projectManager = input.projectManager.trim();
  const coNum = normalizeCoNumber(input.coTab);
  if (coNum) payload.coNumber = coNum;
  return payload;
}

export function buildEmailCoPayload(input: EmailChangeOrderInput): Record<string, unknown> {
  const toList = [
    ...input.toPresets,
    ...input.toCustom
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  ];
  const ccList = [
    ...input.ccTeam,
    ...input.ccCustom
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  ];
  const payload: Record<string, unknown> = {
    mode: input.mode,
    to: toList.length > 0 ? toList.join(', ') : 'client',
    ccDash: input.ccDash,
  };
  if (ccList.length > 0) payload.cc = ccList.join(', ');
  if (input.jobQuery.trim()) payload.jobNumber = input.jobQuery.trim();
  const coNum = normalizeCoNumber(input.coTab);
  if (coNum) payload.coNumber = coNum;
  if (input.customMessage.trim()) payload.customMessage = input.customMessage.trim();
  return payload;
}

// =============================================================================
// ASSISTANT MODE PROMPT COMPILERS
// =============================================================================

export function compileChangeOrderPrompt(input: ChangeOrderDraftInput): string {
  const lines: string[] = [];
  const job = input.jobQuery.trim();
  const tabClause = input.coTab ? ` on tab ${input.coTab}` : ' (auto-select next available CO tab)';
  lines.push(`Generate a change order for ${job}${tabClause}.`);

  const validItems = input.lineItems
    .filter((i) => i.description.trim() || i.amount.trim())
    .slice(0, 17);
  if (validItems.length > 0) {
    lines.push('Line items:');
    validItems.forEach((item, idx) => {
      const amt = Number(item.amount.replace(/[$,\s]/g, '')) || 0;
      lines.push(`${idx + 1}. ${item.description.trim() || 'Scope item'}: ${formatCurrency(amt, true)}`);
    });
    const total = calculateLineItemsNetTotal(validItems);
    lines.push(`Net change order total: ${formatCurrency(total, true)}.`);
  }

  const meta: string[] = [];
  if (input.projectManager.trim()) meta.push(`Project Manager: ${input.projectManager.trim()}`);
  if (input.originalContractSum.trim()) {
    const sum = Number(input.originalContractSum.replace(/[$,\s]/g, ''));
    if (Number.isFinite(sum)) meta.push(`Original Contract Sum: ${formatCurrency(sum)}`);
  }
  meta.push(`Insurance Related: ${input.insuranceRelated ? 'Yes' : 'No'}`);
  if (input.priorCosAuthorized) meta.push('Prior COs Signed/Authorized: Yes');
  if (input.briefDescription.trim()) meta.push(`Brief Description: ${input.briefDescription.trim()}`);
  lines.push(meta.join(' | '));

  if (input.includeEmail) {
    const toList = [
      ...input.emailToPresets,
      ...input.emailToCustom
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    ];
    const ccList = [
      ...input.emailCcTeam,
      ...input.emailCcCustom
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    ];
    const verb = input.emailMode === 'send' ? 'Send' : 'Save a Gmail draft of';
    let emailSentence = `${verb} the change order PDF to ${toList.length ? toList.join(', ') : 'client'}`;
    if (ccList.length > 0) emailSentence += `, CC ${ccList.join(', ')}`;
    if (input.ccDash) emailSentence += ', and CC DASH';
    if (input.emailNote.trim()) emailSentence += `. Include note: "${input.emailNote.trim()}"`;
    else emailSentence += '.';
    lines.push(emailSentence);
  }

  return lines.join('\n');
}

export function compileMasterUpdatePrompt(input: MasterInfoUpdateInput): string {
  const parts: string[] = [];
  if (input.originalContractSum.trim()) {
    const sum = Number(input.originalContractSum.replace(/[$,\s]/g, ''));
    if (Number.isFinite(sum)) parts.push(`Original Signed Contract Sum (Master B9) to ${formatCurrency(sum)}`);
  }
  if (input.projectManager.trim()) {
    parts.push(`Project Manager (Master B7) to ${input.projectManager.trim()}`);
  }
  const jobTarget = input.jobQuery.trim() ? `for ${input.jobQuery.trim()}` : 'on the last generated job';
  const tabTarget = input.coTab ? ` and re-export ${input.coTab} PDF` : ' and re-export the latest CO PDF';
  return `Update Master Contract Info ${jobTarget}: set ${parts.join(' and ')}${tabTarget}.`;
}

export function compileEmailCoPrompt(input: EmailChangeOrderInput): string {
  const verb = input.mode === 'send' ? 'Email' : 'Save a Gmail draft of';
  const jobPart = input.jobQuery.trim() ? ` for ${input.jobQuery.trim()}` : ' for the last generated job';
  const tabPart = input.coTab ? ` (${input.coTab})` : '';
  const toList = [
    ...input.toPresets,
    ...input.toCustom
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  ];
  const ccList = [
    ...input.ccTeam,
    ...input.ccCustom
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  ];

  let text = `${verb} the change order PDF${jobPart}${tabPart} to ${toList.length ? toList.join(', ') : 'client'}`;
  if (ccList.length > 0) text += `, CC ${ccList.join(', ')}`;
  if (input.ccDash) text += ', and CC DASH';
  if (input.customMessage.trim()) text += `. Note: "${input.customMessage.trim()}"`;
  else text += '.';
  return text;
}

export function compileSetupEstimatingPrompt(): string {
  return 'Initialize or verify the Estimating Workspace folders (Xactimate Estimates, Supplement Reports) and Supplement & Audit Tracker sheet.';
}

export function compileListXactimatePrompt(query: string): string {
  return query.trim()
    ? `List Xactimate files matching "${query.trim()}". Include exact fileId, file name, folder, and file format.`
    : 'List all recent Xactimate estimate files (PDF, ESX, XML, CSV, Sheets) with exact fileId, file name, and format.';
}

export function compileParseEstimatePrompt(
  fileId: string,
  estimateType: 'carrier' | 'contractor',
  jobNumber?: string
): string {
  const jobClause = jobNumber?.trim() ? ` for job ${jobNumber.trim()}` : '';
  return `Parse Xactimate estimate fileId "${fileId.trim()}" as a ${estimateType} estimate${jobClause}. Return RCV, ACV, tax, O&P, and room/line-item breakdown.`;
}

export function compileAuditComparePrompt(input: AuditCompareInput): string {
  const lines: string[] = [];
  if (input.mode === 'compare') {
    lines.push(
      `Audit and compare Carrier estimate (fileId: "${input.carrierFileId.trim()}") against Contractor estimate (fileId: "${input.contractorFileId.trim()}").`
    );
  } else {
    lines.push(
      `Run a single-estimate Xactimate audit on fileId "${input.carrierFileId.trim()}" for missed scope, code items, O&P omissions, and pricing discrepancies.`
    );
  }
  const meta: string[] = [];
  if (input.jobNumber.trim()) meta.push(`Job #: ${input.jobNumber.trim()}`);
  if (input.claimNumber.trim()) meta.push(`Claim #: ${input.claimNumber.trim()}`);
  if (input.customer.trim()) meta.push(`Customer: ${input.customer.trim()}`);
  if (meta.length) lines.push(meta.join(' | '));
  if (input.focusNotes.trim()) lines.push(`Focus notes: ${input.focusNotes.trim()}`);
  return lines.join('\n');
}

export function compileSupplementReportPrompt(input: SupplementReportInput): string {
  const lines: string[] = ['Generate a formatted Xactimate Supplement Report PDF package.'];
  const meta: string[] = [];
  if (input.jobNumber.trim()) meta.push(`Job #: ${input.jobNumber.trim()}`);
  if (input.customer.trim()) meta.push(`Customer: ${input.customer.trim()}`);
  if (input.claimNumber.trim()) meta.push(`Claim #: ${input.claimNumber.trim()}`);
  if (input.auditId?.trim()) meta.push(`Audit ID: ${input.auditId.trim()}`);
  if (input.carrierFileId.trim()) meta.push(`Carrier fileId: ${input.carrierFileId.trim()}`);
  if (input.contractorFileId.trim()) meta.push(`Contractor fileId: ${input.contractorFileId.trim()}`);
  if (meta.length) lines.push(meta.join(' | '));

  const validItems = input.items.filter((i) => i.description.trim() || i.selector.trim());
  if (validItems.length > 0) {
    lines.push('Supplement line items:');
    validItems.forEach((item, idx) => {
      const qty = Number(item.quantity) || 1;
      const unitPrice = Number(item.unitPrice.replace(/[$,\s]/g, '')) || 0;
      const total = qty * unitPrice;
      lines.push(
        `${idx + 1}. [${item.room || 'General'}] ${item.selector ? item.selector + ' - ' : ''}${item.description} (${qty} ${item.unit || 'EA'} @ ${formatCurrency(unitPrice)} = ${formatCurrency(total)})${item.justification ? ' — Justification: ' + item.justification : ''}`
      );
    });
  }
  if (input.notes.trim()) lines.push(`Notes: ${input.notes.trim()}`);
  return lines.join('\n');
}

export function compileEmailSupplementPrompt(input: EmailSupplementInput): string {
  const verb = input.mode === 'send' ? 'Send' : 'Save a Gmail draft of';
  const ccList = [
    ...input.ccTeam,
    ...input.ccCustom
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  ];
  const lines: string[] = [
    `${verb} the Supplement Report PDF${input.pdfFileId.trim() ? ` (pdfFileId: "${input.pdfFileId.trim()}")` : ''} to ${input.to.trim() || 'the adjuster'}.`,
  ];
  const extras: string[] = [];
  if (ccList.length > 0) extras.push(`CC: ${ccList.join(', ')}`);
  if (input.ccDash) extras.push('CC DASH: Yes');
  if (input.jobNumber.trim()) extras.push(`Job #: ${input.jobNumber.trim()}`);
  if (input.claimNumber.trim()) extras.push(`Claim #: ${input.claimNumber.trim()}`);
  if (input.subject.trim()) extras.push(`Subject: ${input.subject.trim()}`);
  if (extras.length) lines.push(extras.join(' | '));
  if (input.customMessage.trim()) lines.push(`Message: "${input.customMessage.trim()}"`);
  return lines.join('\n');
}

export function compileJobLookupPrompt(query: string): string {
  return `Look up job "${query.trim()}" in Open Jobs. Return contact details, PM/Estimator, Estimate Amount, workbook link, and existing CO-01 through CO-05 status.`;
}

export function compileListOpenJobsPrompt(filters: {
  query?: string;
  estimator?: string;
  pm?: string;
}): string {
  const parts: string[] = [];
  if (filters.query?.trim()) parts.push(`matching "${filters.query.trim()}"`);
  if (filters.estimator?.trim()) parts.push(`Estimator: ${filters.estimator.trim()}`);
  if (filters.pm?.trim()) parts.push(`PM/Foreperson: ${filters.pm.trim()}`);
  return parts.length > 0
    ? `List open restoration jobs ${parts.join(', ')}. Include Job #, Customer, Estimator, Foreperson, Estimate Amount, and Status.`
    : 'List open restoration jobs in Fort Wayne with Job #, Customer, Estimator, Foreperson, Estimate Amount, and Status.';
}

// =============================================================================
// DIRECT SERVICE RESPONSE NORMALIZERS (1:1 WITH BACKEND v9 SHAPES)
// =============================================================================

export function normalizeOpenJobsList(data: unknown): {
  totalOpenJobs: number;
  jobs: OpenJobListItem[];
} {
  if (!data || typeof data !== 'object') return { totalOpenJobs: 0, jobs: [] };
  const obj = data as Record<string, unknown>;
  const rawJobs = Array.isArray(obj.jobs) ? (obj.jobs as Record<string, unknown>[]) : [];
  const jobs: OpenJobListItem[] = rawJobs
    .filter((j) => j && typeof j === 'object')
    .map((j) => ({
      jobNumber: String(j.jobNumber || '').trim(),
      customer: String(j.customer || '').trim(),
      address: j.address ? String(j.address).trim() : undefined,
      estimator: j.estimator ? String(j.estimator).trim() : undefined,
      foreperson: j.foreperson ? String(j.foreperson).trim() : undefined,
      estimateAmount: toNum(j.estimateAmount),
      customerEmail: j.customerEmail ? String(j.customerEmail).trim() : undefined,
      status: j.status ? String(j.status).trim() : undefined,
    }))
    .filter((j) => j.jobNumber || j.customer);

  return {
    totalOpenJobs: toNum(obj.totalOpenJobs) ?? jobs.length,
    jobs,
  };
}

export function normalizeJobRecord(data: unknown, fallbackQuery: string): JobRecord | null {
  if (!data || typeof data !== 'object') return null;
  const root = data as Record<string, unknown>;

  // Backend v9 `lookup_job` returns `{ ok: true, matchCount, matches: [...] }`
  let job: Record<string, unknown> = root;
  if (Array.isArray(root.matches) && root.matches.length > 0) {
    const matches = root.matches as Record<string, unknown>[];
    const exact = matches.find(
      (m) => String(m.jobNumber || '').toLowerCase() === fallbackQuery.trim().toLowerCase()
    );
    job = exact || matches[0];
  } else if (root.job && typeof root.job === 'object') {
    job = root.job as Record<string, unknown>;
  }

  const jobNumber = String(job.jobNumber || job.job_number || fallbackQuery || '').trim();
  const customer = String(job.customer || job.customerName || '').trim();
  if (!jobNumber && !customer) return null;

  const existingWorkbooks = Array.isArray(job.existingJobWorkbooks)
    ? (job.existingJobWorkbooks as Record<string, unknown>[])
    : [];
  const existingPdfs = Array.isArray(job.existingPdfs)
    ? (job.existingPdfs as Record<string, unknown>[])
    : [];

  const coProgress =
    job.existingCoProgress && typeof job.existingCoProgress === 'object'
      ? (job.existingCoProgress as Record<string, unknown>)
      : null;

  const savedMaster =
    coProgress?.savedMaster && typeof coProgress.savedMaster === 'object'
      ? (coProgress.savedMaster as Record<string, unknown>)
      : null;

  const usedTabs = Array.isArray(coProgress?.usedTabs)
    ? (coProgress.usedTabs as Record<string, unknown>[])
    : Array.isArray(job.coTabs)
      ? (job.coTabs as Record<string, unknown>[])
      : [];

  const coTabs = ['CO-01', 'CO-02', 'CO-03', 'CO-04', 'CO-05'].map((tabName, idx) => {
    const coNum = idx + 1;
    const foundTab = usedTabs.find(
      (t) =>
        Number(t.coNumber) === coNum ||
        String(t.tabName || t.name || t.tab || '').replace(/-0?/, '-') === `CO-${coNum}`
    );
    const matchingPdf = existingPdfs.find((f) =>
      String(f.name || '').toLowerCase().includes(`co-0${coNum}`)
    );
    const pdfUrl =
      (foundTab?.pdfUrl ? String(foundTab.pdfUrl) : undefined) ||
      (matchingPdf?.webViewLink ? String(matchingPdf.webViewLink) : undefined);

    return {
      tabName,
      used: Boolean(foundTab || pdfUrl),
      amount: toNum(foundTab?.total ?? foundTab?.amount),
      description: foundTab?.description ? String(foundTab.description) : undefined,
      pdfUrl,
    };
  });

  const workbookUrl =
    (existingWorkbooks[0]?.webViewLink ? String(existingWorkbooks[0].webViewLink) : undefined) ||
    (root.workbookUrl ? String(root.workbookUrl) : undefined) ||
    (job.workbookUrl ? String(job.workbookUrl) : undefined);

  return {
    jobNumber,
    customer: customer || 'Unnamed Customer',
    phone: job.customerPhone
      ? String(job.customerPhone)
      : job.phone
        ? String(job.phone)
        : undefined,
    email: job.customerEmail
      ? String(job.customerEmail)
      : job.email
        ? String(job.email)
        : undefined,
    secondaryEmail: job.secondaryEmail ? String(job.secondaryEmail) : undefined,
    address: job.address ? String(job.address) : undefined,
    cityStateZip: job.cityStateZip ? String(job.cityStateZip) : undefined,
    projectManager:
      (savedMaster?.projectManager ? String(savedMaster.projectManager) : undefined) ||
      (job.projectManager ? String(job.projectManager) : undefined) ||
      (job.foreperson ? String(job.foreperson) : undefined) ||
      (job.supervisor ? String(job.supervisor) : undefined),
    estimator: job.estimator ? String(job.estimator) : undefined,
    forePerson: job.foreperson ? String(job.foreperson) : undefined,
    supervisor: job.supervisor ? String(job.supervisor) : undefined,
    dateOfWorkAuthorization: job.dateOfWorkAuthorization
      ? String(job.dateOfWorkAuthorization)
      : undefined,
    dateStarted: job.dateStarted ? String(job.dateStarted) : undefined,
    status: job.status ? String(job.status) : undefined,
    invoiceStatus: job.invoiceStatus ? String(job.invoiceStatus) : undefined,
    estimateAmount: toNum(job.estimateAmount_UNVERIFIED ?? job.estimateAmount ?? job.estimate),
    originalContractSum: toNum(savedMaster?.originalContractSum ?? job.originalContractSum),
    workbookUrl,
    nextAvailableCoNumber:
      coProgress && coProgress.nextAvailableCoNumber !== undefined
        ? (coProgress.nextAvailableCoNumber as number | null)
        : undefined,
    coTabs,
    lookedUpAt: new Date().toISOString(),
  };
}

export function normalizeChangeOrderResult(
  data: unknown,
  actionType: ChangeOrderOperationResult['actionType']
): ChangeOrderOperationResult | null {
  if (!data || typeof data !== 'object') return null;
  const obj = data as Record<string, unknown>;
  const links = (obj.links && typeof obj.links === 'object' ? obj.links : {}) as Record<
    string,
    unknown
  >;
  const fin = (obj.financialSummary && typeof obj.financialSummary === 'object'
    ? obj.financialSummary
    : null) as Record<string, unknown> | null;

  const rawEmail =
    actionType === 'email'
      ? obj
      : obj.emailResult && typeof obj.emailResult === 'object'
        ? (obj.emailResult as Record<string, unknown>)
        : null;

  return {
    actionType,
    status: String(obj.status || 'COMPLETED'),
    jobNumber: obj.jobNumber ? String(obj.jobNumber) : undefined,
    customer: obj.customer ? String(obj.customer) : undefined,
    targetTab: obj.targetTab ? String(obj.targetTab) : undefined,
    projectManager: obj.projectManager ? String(obj.projectManager) : undefined,
    verificationPassed:
      typeof obj.verificationPassed === 'boolean' ? obj.verificationPassed : undefined,
    discrepancies: Array.isArray(obj.discrepancies) ? obj.discrepancies.map(String) : [],
    reviewNotes: Array.isArray(obj.reviewNotes) ? obj.reviewNotes.map(String) : [],
    updatesApplied: Array.isArray(obj.updatesApplied) ? obj.updatesApplied.map(String) : [],
    financialSummary: fin
      ? {
          originalContractSum: toNum(fin.originalContractSum),
          priorAuthorizedChanges: toNum(fin.priorAuthorizedChanges),
          contractSumPriorToChange: toNum(fin.contractSumPriorToChange),
          thisChangeOrderAmount: toNum(fin.thisChangeOrderAmount),
          newContractSum: toNum(fin.newContractSum),
          insuranceRelated:
            typeof fin.insuranceRelated === 'boolean' ? fin.insuranceRelated : undefined,
        }
      : undefined,
    workbookUrl: links.jobWorkbookGoogleSheet ? String(links.jobWorkbookGoogleSheet) : undefined,
    pdfUrl: links.draftPdfGoogleDrive
      ? String(links.draftPdfGoogleDrive)
      : obj.attachedPdfUrl
        ? String(obj.attachedPdfUrl)
        : undefined,
    pdfFileId: obj.pdfFileId ? String(obj.pdfFileId) : undefined,
    pdfFileName: obj.pdfFileName
      ? String(obj.pdfFileName)
      : obj.attachedPdfName
        ? String(obj.attachedPdfName)
        : undefined,
    emailSummary: rawEmail
      ? {
          mode: String(rawEmail.mode || 'draft') === 'send' ? 'send' : 'draft',
          status: String(rawEmail.status || ''),
          to: Array.isArray(rawEmail.to) ? rawEmail.to.map(String) : [],
          cc: Array.isArray(rawEmail.cc) ? rawEmail.cc.map(String) : [],
          subject: rawEmail.subject ? String(rawEmail.subject) : undefined,
          gmailDraftsUrl: rawEmail.gmailDraftsUrl ? String(rawEmail.gmailDraftsUrl) : undefined,
          attachedPdfUrl: rawEmail.attachedPdfUrl ? String(rawEmail.attachedPdfUrl) : undefined,
        }
      : undefined,
  };
}

export function normalizeXactimateFiles(data: unknown): XactimateFile[] {
  if (!data || typeof data !== 'object') return [];
  const obj = data as Record<string, unknown>;
  const rawList = (Array.isArray(obj.files) ? obj.files : Array.isArray(data) ? data : []) as Record<
    string,
    unknown
  >[];

  return rawList
    .filter((item) => item && typeof item === 'object')
    .map((item) => {
      const name = String(item.name || item.fileName || 'Untitled Estimate');
      const mime = String(item.mimeType || '');
      const ext = String(item.extension || '').toLowerCase();
      let fileType: XactimateFile['fileType'] = 'Other';
      if (ext === 'pdf' || /pdf/i.test(mime) || /\.pdf$/i.test(name)) fileType = 'PDF';
      else if (ext === 'esx' || /\.esx$/i.test(name)) fileType = 'ESX';
      else if (ext === 'xml' || /xml/i.test(mime) || /\.xml$/i.test(name)) fileType = 'XML';
      else if (ext === 'csv' || /csv/i.test(mime) || /\.csv$/i.test(name)) fileType = 'CSV';
      else if (ext === 'gsheet' || /spreadsheet|sheet/i.test(mime) || /\.xlsx?$/i.test(name))
        fileType = 'Sheet';

      return {
        fileId: String(item.fileId || item.id || ''),
        name,
        folder: item.folder ? String(item.folder) : undefined,
        extension: ext || undefined,
        mimeType: mime || undefined,
        fileType,
        url: item.url ? String(item.url) : item.webViewLink ? String(item.webViewLink) : undefined,
        modifiedTime: item.modifiedTime
          ? String(item.modifiedTime)
          : item.updatedAt
            ? String(item.updatedAt)
            : undefined,
        sizeBytes: typeof item.size === 'number' ? item.size : undefined,
        jobNumber: item.jobNumber ? String(item.jobNumber) : undefined,
      };
    })
    .filter((f) => f.fileId.length > 0);
}

export function normalizeParsedEstimate(
  data: unknown,
  fileId: string,
  estimateType: 'carrier' | 'contractor'
): ParsedEstimateSummary {
  const obj = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
  const totals = (obj.totals && typeof obj.totals === 'object' ? obj.totals : obj) as Record<
    string,
    unknown
  >;

  const rawItems = Array.isArray(obj.lineItems)
    ? obj.lineItems
    : Array.isArray(obj.items)
      ? obj.items
      : [];

  return {
    fileId,
    fileName: obj.fileName ? String(obj.fileName) : obj.name ? String(obj.name) : undefined,
    fileUrl: obj.fileUrl ? String(obj.fileUrl) : undefined,
    estimateType,
    jobNumber: obj.jobNumber ? String(obj.jobNumber) : undefined,
    claimNumber: obj.claimNumber ? String(obj.claimNumber) : undefined,
    customer: obj.customer ? String(obj.customer) : undefined,
    lineItemSubtotal: toNum(totals.lineItemSubtotal),
    rcv: toNum(totals.rcv ?? totals.RCV ?? totals.replacementCostValue),
    acv: toNum(totals.acv ?? totals.ACV ?? totals.actualCashValue),
    depreciation: toNum(totals.depreciation),
    tax: toNum(totals.tax ?? totals.salesTax),
    overheadAndProfit: toNum(totals.op ?? totals.overheadAndProfit ?? totals.oAndP),
    deductible: toNum(totals.deductible),
    roomsCount:
      typeof obj.roomCount === 'number'
        ? obj.roomCount
        : typeof obj.roomsCount === 'number'
          ? obj.roomsCount
          : Array.isArray(obj.rooms)
            ? obj.rooms.length
            : undefined,
    rooms: Array.isArray(obj.rooms) ? obj.rooms.map(String) : undefined,
    lineItemCount: toNum(obj.lineItemCount) ?? rawItems.length,
    items: (rawItems as Record<string, unknown>[]).slice(0, 80).map((it) => ({
      room: it.room ? String(it.room) : undefined,
      selector: it.selector ? String(it.selector) : undefined,
      description: String(it.description || it.item || ''),
      quantity: (it.quantity as number | string | undefined) ?? undefined,
      unit: it.unit ? String(it.unit) : undefined,
      unitPrice: toNum(it.unitPrice),
      total: toNum(it.total ?? it.rcv),
    })),
    warnings: Array.isArray(obj.warnings) ? obj.warnings.map(String) : [],
    rawSummaryText: typeof obj.summary === 'string' ? obj.summary : undefined,
  };
}

export function normalizeAuditResult(data: unknown): AuditCompareResult | null {
  if (!data || typeof data !== 'object') return null;
  const obj = data as Record<string, unknown>;
  if (!obj.auditId && !Array.isArray(obj.findings)) return null;

  const carrier =
    obj.carrierFile && typeof obj.carrierFile === 'object'
      ? (obj.carrierFile as Record<string, unknown>)
      : null;
  const contractor =
    obj.contractorFile && typeof obj.contractorFile === 'object'
      ? (obj.contractorFile as Record<string, unknown>)
      : null;

  const rawRecs = Array.isArray(obj.recommendedSupplementItems)
    ? (obj.recommendedSupplementItems as Record<string, unknown>[])
    : [];

  return {
    auditId: String(obj.auditId || ''),
    jobNumber: obj.jobNumber ? String(obj.jobNumber) : undefined,
    customer: obj.customer ? String(obj.customer) : undefined,
    claimNumber: obj.claimNumber ? String(obj.claimNumber) : undefined,
    carrierFile: carrier
      ? {
          fileId: String(carrier.fileId || ''),
          name: String(carrier.name || ''),
          rcv: toNum(carrier.rcv),
        }
      : undefined,
    contractorFile: contractor
      ? {
          fileId: String(contractor.fileId || ''),
          name: String(contractor.name || ''),
          rcv: toNum(contractor.rcv),
        }
      : null,
    tradesDetected: Array.isArray(obj.tradesDetected) ? obj.tradesDetected.map(String) : [],
    findings: Array.isArray(obj.findings) ? obj.findings.map(String) : [],
    supplementItemCount: toNum(obj.supplementItemCount) ?? rawRecs.length,
    estimatedSupplementTotal: toNum(obj.estimatedSupplementTotal) ?? 0,
    recommendedSupplementItems: rawRecs.map((it) => ({
      room: String(it.room || 'General'),
      selector: String(it.selector || ''),
      description: String(it.description || ''),
      quantity: toNum(it.quantity) ?? 1,
      unit: String(it.unit || 'EA'),
      unitPrice: toNum(it.unitPrice) ?? 0,
      total: toNum(it.total) ?? 0,
      justification: String(it.justification || ''),
    })),
    warnings: Array.isArray(obj.warnings) ? obj.warnings.map(String) : [],
  };
}

export function normalizeSupplementResult(data: unknown): SupplementReportResult | null {
  if (!data || typeof data !== 'object') return null;
  const obj = data as Record<string, unknown>;
  const links = (obj.links && typeof obj.links === 'object' ? obj.links : {}) as Record<
    string,
    unknown
  >;
  return {
    status: String(obj.status || 'SUPPLEMENT_REPORT_READY'),
    jobNumber: String(obj.jobNumber || ''),
    customer: String(obj.customer || ''),
    claimNumber: obj.claimNumber ? String(obj.claimNumber) : undefined,
    itemCount: toNum(obj.itemCount) ?? 0,
    supplementTotal: toNum(obj.supplementTotal) ?? 0,
    pdfFileId: obj.pdfFileId ? String(obj.pdfFileId) : undefined,
    pdfFileName: obj.pdfFileName ? String(obj.pdfFileName) : undefined,
    supplementSheetUrl: links.supplementSheet ? String(links.supplementSheet) : undefined,
    supplementPdfUrl: links.supplementPdf ? String(links.supplementPdf) : undefined,
    trackerSheetUrl: links.trackerSheet ? String(links.trackerSheet) : undefined,
  };
}

export function normalizeEstimatingSetup(data: unknown): EstimatingSetupResult | null {
  if (!data || typeof data !== 'object') return null;
  const obj = data as Record<string, unknown>;
  const parseRef = (v: unknown) => {
    if (!v || typeof v !== 'object') return undefined;
    const r = v as Record<string, unknown>;
    return { id: String(r.id || ''), name: String(r.name || ''), url: String(r.url || '') };
  };
  return {
    status: String(obj.status || 'ESTIMATING_READY'),
    rootFolder: parseRef(obj.rootFolder),
    xactimateFolder: parseRef(obj.xactimateFolder),
    supplementFolder: parseRef(obj.supplementFolder),
    trackerSheet: parseRef(obj.trackerSheet),
    note: obj.note ? String(obj.note) : undefined,
  };
}
