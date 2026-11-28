import type {
  AuditRecommendedItem,
  ChangeOrderFinancialSummary,
  DocumentType,
  OpenJobListItem,
  SavedDocument,
  XactimateFile,
} from '../types/operations';

export interface ExtractedDrivePdf {
  fileId: string;
  url: string;
  previewUrl: string;
  type: 'co_pdf' | 'supplement_pdf';
  label: string;
}

export interface ExtractedConversationArtifacts {
  jobNumber?: string;
  customer?: string;
  projectManager?: string;
  coTab?: string;
  coStatus?: string;
  claimNumber?: string;
  auditId?: string;
  supplementStatus?: string;
  financialSummary?: ChangeOrderFinancialSummary;
  warnings: string[];
  drivePdfs: ExtractedDrivePdf[];
  sheetUrls: string[];
  gmailDraftUrls: string[];
  documents: Omit<SavedDocument, 'id' | 'createdAt' | 'sourceSessionId'>[];
  openJobs: OpenJobListItem[];
  xactimateFiles: XactimateFile[];
  tradesDetected: string[];
  findings: string[];
  recommendedItems: AuditRecommendedItem[];
  estimatedSupplementTotal?: number;
  isChangeOrderContext: boolean;
  isEstimatingContext: boolean;
}

const JOB_NUM_REGEX = /\b([A-Z]-\d{2}-\d{4}-[A-Z0-9]+)\b/i;
const CO_TAB_REGEX = /\bCO-0?([1-5])\b/i;

export function extractDriveFileId(urlOrId: string): string | null {
  const trimmed = String(urlOrId ?? '').trim();
  if (!trimmed) return null;

  // Match drive.google.com/file/d/{fileId}
  const filePathMatch = trimmed.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]{10,})/i);
  if (filePathMatch) return filePathMatch[1];

  // Match drive.google.com/open?id={fileId} or uc?id={fileId}
  const queryIdMatch = trimmed.match(/drive\.google\.com\/(?:open|uc)\?[^#\s]*\bid=([a-zA-Z0-9_-]{10,})/i);
  if (queryIdMatch) return queryIdMatch[1];

  // Raw Drive fileId (no slashes/spaces, >= 16 chars)
  if (/^[a-zA-Z0-9_-]{16,80}$/.test(trimmed)) return trimmed;

  return null;
}

export function toDrivePreviewUrl(urlOrId: string): string | null {
  const fileId = extractDriveFileId(urlOrId);
  if (!fileId) return null;
  return `https://drive.google.com/file/d/${fileId}/preview`;
}

function parseMoney(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const cleaned = raw.replace(/[$,\s]/g, '');
  const val = Number(cleaned);
  return Number.isFinite(val) ? val : undefined;
}

function cleanLabelValue(raw: string): string {
  return raw
    .replace(/\*\*/g, '')
    .replace(/`/g, '')
    .replace(/\s*\(.*?\)\s*$/, '')
    .trim();
}

function parseMoneyAfterLabel(text: string, patterns: RegExp[]): number | undefined {
  for (const rx of patterns) {
    const m = text.match(rx);
    if (m && m[1]) {
      const parsed = parseMoney(m[1]);
      if (parsed !== undefined) return parsed;
    }
  }
  return undefined;
}

function detectFileType(name: string): XactimateFile['fileType'] {
  if (/\.pdf$/i.test(name)) return 'PDF';
  if (/\.esx$/i.test(name)) return 'ESX';
  if (/\.xml$/i.test(name)) return 'XML';
  if (/\.csv$/i.test(name)) return 'CSV';
  if (/\.(xlsx?|gsheet)$/i.test(name) || /sheet/i.test(name)) return 'Sheet';
  return 'Other';
}

function parseMarkdownTables(text: string): { headers: string[]; rows: string[][] }[] {
  const lines = text.split(/\r?\n/);
  const tables: { headers: string[]; rows: string[][] }[] = [];

  for (let i = 0; i < lines.length - 1; i++) {
    const headerLine = lines[i].trim();
    const sepLine = lines[i + 1].trim();
    if (!headerLine.includes('|') || !sepLine.includes('|')) continue;

    const sepCells = sepLine
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((c) => c.trim());

    if (sepCells.length === 0 || !sepCells.every((c) => /^:?-{2,}:?$/.test(c))) continue;

    const headers = headerLine
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((c) => c.replace(/\*\*/g, '').trim());

    const rows: string[][] = [];
    let j = i + 2;
    while (j < lines.length && lines[j].trim().includes('|') && lines[j].trim().length > 0) {
      const cells = lines[j]
        .trim()
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((c) => c.replace(/\*\*/g, '').replace(/`/g, '').trim());
      rows.push(cells);
      j++;
    }
    tables.push({ headers, rows });
    i = j - 1;
  }

  return tables;
}

/**
 * Extracts structured operational artifacts from any AI Operations Assistant reply
 * so the Change Order Board, Estimating Board, Document Vault, and Active Job Context
 * stay synchronized in real time.
 */
export function extractConversationArtifacts(rawText: string): ExtractedConversationArtifacts {
  const text = String(rawText ?? '');
  const jobMatch = text.match(JOB_NUM_REGEX);
  const coMatch = text.match(CO_TAB_REGEX);

  const jobNumber = jobMatch ? jobMatch[1].toUpperCase() : undefined;
  const coTab = coMatch ? `CO-0${coMatch[1]}` : undefined;

  // Customer extraction
  let customer: string | undefined;
  const customerPatterns = [
    /(?:customer|client|homeowner|insured)\*{0,2}\s*[:\-–]\*{0,2}\s*([^\n|•,;]{2,60})/i,
    /change\s+order\s+(?:for|on)\s+(?:[A-Z]-\d{2}-\d{4}-[A-Z0-9]+\s*[-–·(]?\s*)?([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2})/,
  ];
  for (const rx of customerPatterns) {
    const m = text.match(rx);
    if (m && m[1]) {
      const candidate = cleanLabelValue(m[1]);
      if (candidate && !JOB_NUM_REGEX.test(candidate) && candidate.length >= 2) {
        customer = candidate;
        break;
      }
    }
  }

  // Project Manager extraction
  let projectManager: string | undefined;
  const pmMatch = text.match(/(?:project\s*manager|pm|foreperson)\*{0,2}\s*[:\-–]\*{0,2}\s*([^\n|•,;]{2,45})/i);
  if (pmMatch?.[1]) {
    projectManager = cleanLabelValue(pmMatch[1]);
  }

  // Claim # & Audit ID
  const claimMatch = text.match(/claim\s*(?:#|number|no\.?)?\*{0,2}\s*[:\-–]\*{0,2}\s*([A-Z0-9-]{4,32})/i);
  const claimNumber = claimMatch ? cleanLabelValue(claimMatch[1]) : undefined;

  const auditMatch = text.match(/audit\s*id\*{0,2}\s*[:\-–]\*{0,2}\s*([A-Z0-9_-]{4,40})/i);
  const auditId = auditMatch ? cleanLabelValue(auditMatch[1]) : undefined;

  // Financial Summary extraction
  const originalContractSum = parseMoneyAfterLabel(text, [
    /original\s+(?:signed\s+)?contract\s*(?:sum|amount|total)?\*{0,2}\s*[:\-–|]\*{0,2}\s*([+-]?\$?[\d,]+(?:\.\d{1,2})?)/i,
  ]);
  const priorAuthorizedChanges = parseMoneyAfterLabel(text, [
    /prior\s+(?:authorized\s+)?(?:changes|change\s+orders?|cos?)\*{0,2}\s*[:\-–|]\*{0,2}\s*([+-]?\$?[\d,]+(?:\.\d{1,2})?)/i,
  ]);
  const thisChangeOrderAmount = parseMoneyAfterLabel(text, [
    /(?:this\s+change\s+order(?:\s+amount)?|change\s+order\s+(?:amount|total)|net\s+change(?:\s+order)?\s+total)\*{0,2}\s*[:\-–|]\*{0,2}\s*([+-]?\$?[\d,]+(?:\.\d{1,2})?)/i,
  ]);
  const newContractSum = parseMoneyAfterLabel(text, [
    /(?:new\s+contract\s*(?:sum|total|amount)|revised\s+contract\s*(?:sum|total))\*{0,2}\s*[:\-–|]\*{0,2}\s*([+-]?\$?[\d,]+(?:\.\d{1,2})?)/i,
  ]);

  const hasFinancials =
    originalContractSum !== undefined ||
    priorAuthorizedChanges !== undefined ||
    thisChangeOrderAmount !== undefined ||
    newContractSum !== undefined;

  const financialSummary: ChangeOrderFinancialSummary | undefined = hasFinancials
    ? {
        originalContractSum,
        priorAuthorizedChanges,
        thisChangeOrderAmount,
        newContractSum,
      }
    : undefined;

  // Estimated supplement total
  const estimatedSupplementTotal = parseMoneyAfterLabel(text, [
    /(?:estimated\s+supplement\s+total|supplement\s+total|total\s+supplement(?:\s+value)?)\*{0,2}\s*[:\-–|]\*{0,2}\s*([+-]?\$?[\d,]+(?:\.\d{1,2})?)/i,
  ]);

  // Context classification
  const isEstimatingContext =
    /supplement|xactimate|carrier\s+estimate|contractor\s+estimate|audit\s+(?:id|findings|report)|missed\s+scope|o&p|rcv|acv/i.test(
      text
    );
  const isChangeOrderContext =
    Boolean(coTab) ||
    Boolean(financialSummary) ||
    /change\s+order|draft\s+pdf|master\s+b9|job\s+workbook|co-0[1-5]/i.test(text);

  // Status detection
  let coStatus: string | undefined;
  if (/email\s+sent|sent\s+to\s+client/i.test(text) && isChangeOrderContext) {
    coStatus = 'Emailed to Client';
  } else if (/gmail\s+draft|draft\s+(?:saved|created)/i.test(text) && isChangeOrderContext) {
    coStatus = 'Gmail Draft Ready';
  } else if (/verified|draft\s+ready/i.test(text) && isChangeOrderContext) {
    coStatus = 'Draft Ready · Verified';
  } else if (isChangeOrderContext && (coTab || financialSummary)) {
    coStatus = 'Active Change Order';
  }

  let supplementStatus: string | undefined;
  if (/supplement\s+report.*(?:ready|generated|created)|supplement\s+pdf/i.test(text)) {
    supplementStatus = 'Supplement PDF Ready';
  } else if (/audit\s+(?:complete|findings|summary)|missed\s+scope/i.test(text)) {
    supplementStatus = 'Audit Complete';
  } else if (/xactimate\s+files?|drive\s+files?/i.test(text) && isEstimatingContext) {
    supplementStatus = 'Drive Files Loaded';
  }

  // Extract URLs & Drive PDFs
  const matches = text.match(/https?:\/\/[^\s)\]>'"`]+/g) || [];
  const seenUrls = new Set<string>();
  const drivePdfs: ExtractedDrivePdf[] = [];
  const sheetUrls: string[] = [];
  const gmailDraftUrls: string[] = [];
  const documents: Omit<SavedDocument, 'id' | 'createdAt' | 'sourceSessionId'>[] = [];

  for (const rawUrl of matches) {
    const clean = rawUrl.replace(/[.,;!?]+$/, '');
    if (!/^https?:\/\/[^\s"'<>]+$/i.test(clean) || seenUrls.has(clean)) continue;

    // Look at nearby text (~120 chars before the URL) for more accurate type classification
    const urlPos = text.indexOf(rawUrl);
    const nearbyContext = urlPos >= 0 ? text.slice(Math.max(0, urlPos - 140), urlPos + rawUrl.length + 60) : '';

    let type: DocumentType | null = null;
    if (clean.includes('drive.google.com/file/d/') || /drive\.google\.com\/(?:open|uc)\?.*id=/i.test(clean)) {
      const localSupp = /supplement|audit\s+report|xactimate/i.test(nearbyContext);
      const localCo = /change\s+order|co-0?[1-5]|draft\s+pdf/i.test(nearbyContext);
      if (localSupp && !localCo) {
        type = 'supplement_pdf';
      } else if (localCo) {
        type = 'co_pdf';
      } else {
        type = isEstimatingContext && !coTab ? 'supplement_pdf' : 'co_pdf';
      }
    } else if (clean.includes('docs.google.com/spreadsheets/d/')) {
      type = 'workbook';
    } else if (clean.includes('mail.google.com')) {
      type = 'gmail_draft';
    }

    if (!type) continue;
    seenUrls.add(clean);

    const prefix = [jobNumber, coTab].filter(Boolean).join(' · ');
    const defaultName: Record<DocumentType, string> = {
      co_pdf: 'Change Order PDF',
      supplement_pdf: 'Supplement Report PDF',
      workbook: /supplement|tracker/i.test(nearbyContext) ? 'Supplement Workbook' : 'Job Workbook',
      gmail_draft: 'Gmail Draft',
    };
    const label = prefix ? `${prefix} — ${defaultName[type]}` : defaultName[type];

    const fileId = type === 'co_pdf' || type === 'supplement_pdf' ? extractDriveFileId(clean) ?? undefined : undefined;
    const previewUrl = fileId ? `https://drive.google.com/file/d/${fileId}/preview` : undefined;

    if ((type === 'co_pdf' || type === 'supplement_pdf') && fileId && previewUrl) {
      drivePdfs.push({ fileId, url: clean, previewUrl, type, label });
    } else if (type === 'workbook') {
      sheetUrls.push(clean);
    } else if (type === 'gmail_draft') {
      gmailDraftUrls.push(clean);
    }

    documents.push({
      type,
      url: clean,
      fileId,
      previewUrl,
      label,
      jobNumber,
      coTab,
    });
  }

  // Extract warnings / review notes & audit findings from bullet points
  const warnings: string[] = [];
  const findings: string[] = [];
  const lines = text.split(/\r?\n/);

  for (const line of lines) {
    const bullet = line.trim().match(/^[-*•]\s+(.+)$/);
    if (!bullet) continue;
    const content = bullet[1].replace(/\*\*/g, '').trim();
    if (/warning|discrepancy|verify|unverified|mismatch|missing\s+original\s+contract|carryover|caution/i.test(content)) {
      warnings.push(content);
    }
    if (
      isEstimatingContext &&
      /omission|missing|o&p|overhead|code\s+item|underpaid|detach|reset|dumpster|permit|supplement|discrepancy|labor/i.test(
        content
      )
    ) {
      findings.push(content);
    }
  }

  // Extract trades mentioned in estimating replies
  const knownTrades = [
    'Drywall',
    'Painting',
    'Flooring',
    'Roofing',
    'Siding',
    'Framing',
    'Carpentry',
    'Electrical',
    'Plumbing',
    'HVAC',
    'Cabinetry',
    'Insulation',
    'Demolition',
    'Mitigation',
  ];
  const tradesDetected = isEstimatingContext
    ? knownTrades.filter((trade) => new RegExp(`\\b${trade}\\b`, 'i').test(text))
    : [];

  // Parse Markdown tables for Open Jobs, Xactimate Files, or Supplement Items
  const openJobs: OpenJobListItem[] = [];
  const xactimateFiles: XactimateFile[] = [];
  const recommendedItems: AuditRecommendedItem[] = [];
  const seenJobNums = new Set<string>();
  const seenFileIds = new Set<string>();

  const tables = parseMarkdownTables(text);
  for (const table of tables) {
    const lowerHeaders = table.headers.map((h) => h.toLowerCase());

    const jobCol = lowerHeaders.findIndex((h) => /job\s*(#|num|no)/.test(h));
    const customerCol = lowerHeaders.findIndex((h) => /customer|client|name/.test(h));
    const fileIdCol = lowerHeaders.findIndex((h) => /file\s*id|drive\s*id/.test(h));
    const fileNameCol = lowerHeaders.findIndex((h) => /file\s*name|document|estimate/.test(h));
    const descCol = lowerHeaders.findIndex((h) => /desc|item|scope/.test(h));
    const selectorCol = lowerHeaders.findIndex((h) => /selector|code|xact/.test(h));
    const roomCol = lowerHeaders.findIndex((h) => /room|area/.test(h));

    // Table of Xactimate files
    if (fileIdCol >= 0 || (fileNameCol >= 0 && isEstimatingContext)) {
      const folderCol = lowerHeaders.findIndex((h) => /folder|location/.test(h));
      for (const row of table.rows) {
        const rawName = row[fileNameCol >= 0 ? fileNameCol : 0] || '';
        const rawId = fileIdCol >= 0 ? row[fileIdCol] || '' : '';
        const fileId = extractDriveFileId(rawId) || rawId.trim() || `file-${rawName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
        if (!rawName || seenFileIds.has(fileId)) continue;
        seenFileIds.add(fileId);
        const rowJobMatch = row.join(' ').match(JOB_NUM_REGEX);
        xactimateFiles.push({
          fileId,
          name: rawName,
          folder: folderCol >= 0 ? row[folderCol] : undefined,
          fileType: detectFileType(rawName),
          jobNumber: rowJobMatch ? rowJobMatch[1].toUpperCase() : jobNumber,
        });
      }
      continue;
    }

    // Table of Open Jobs
    if (jobCol >= 0 && customerCol >= 0) {
      const estCol = lowerHeaders.findIndex((h) => /estimator/.test(h));
      const pmCol = lowerHeaders.findIndex((h) => /pm|foreperson|manager|supervisor/.test(h));
      const amtCol = lowerHeaders.findIndex((h) => /amount|estimate|contract|total/.test(h));
      const statusCol = lowerHeaders.findIndex((h) => /status/.test(h));
      for (const row of table.rows) {
        const jn = (row[jobCol] || '').trim().toUpperCase();
        const cust = (row[customerCol] || '').trim();
        if (!jn || !JOB_NUM_REGEX.test(jn) || seenJobNums.has(jn)) continue;
        seenJobNums.add(jn);
        openJobs.push({
          jobNumber: jn,
          customer: cust || 'Unknown Customer',
          estimator: estCol >= 0 ? row[estCol] : undefined,
          foreperson: pmCol >= 0 ? row[pmCol] : undefined,
          estimateAmount: amtCol >= 0 ? parseMoney(row[amtCol]) : undefined,
          status: statusCol >= 0 ? row[statusCol] : undefined,
        });
      }
      continue;
    }

    // Table of Supplement Recommended Items
    if (isEstimatingContext && (selectorCol >= 0 || (roomCol >= 0 && descCol >= 0))) {
      const qtyCol = lowerHeaders.findIndex((h) => /qty|quantity/.test(h));
      const unitCol = lowerHeaders.findIndex((h) => /^unit$/.test(h));
      const priceCol = lowerHeaders.findIndex((h) => /unit\s*price|rate/.test(h));
      const totalCol = lowerHeaders.findIndex((h) => /total|amount|rcv/.test(h));
      const justCol = lowerHeaders.findIndex((h) => /justif|reason|note/.test(h));

      for (const row of table.rows) {
        const description = (descCol >= 0 ? row[descCol] : row[1] || '').trim();
        if (!description || /^total$/i.test(description)) continue;
        const qty = parseMoney(qtyCol >= 0 ? row[qtyCol] : '1') ?? 1;
        const unitPrice = parseMoney(priceCol >= 0 ? row[priceCol] : undefined) ?? 0;
        const total = parseMoney(totalCol >= 0 ? row[totalCol] : undefined) ?? qty * unitPrice;
        recommendedItems.push({
          room: (roomCol >= 0 ? row[roomCol] : 'General') || 'General',
          selector: selectorCol >= 0 ? row[selectorCol] || '' : '',
          description,
          quantity: qty,
          unit: (unitCol >= 0 ? row[unitCol] : 'EA') || 'EA',
          unitPrice,
          total,
          justification: justCol >= 0 ? row[justCol] || '' : '',
        });
      }
    }
  }

  // Fallback bullet-line extraction for Xactimate files & open jobs if not in a table
  if (xactimateFiles.length === 0 && isEstimatingContext) {
    for (const line of lines) {
      const fileMatch = line.match(/([A-Za-z0-9 _.-]+\.(?:pdf|esx|xml|csv|xlsx?))/i);
      const idMatch = line.match(/(?:fileId|id)\s*[:=]\s*`?([a-zA-Z0-9_-]{12,})`?/i);
      if (fileMatch) {
        const name = fileMatch[1].trim();
        const fileId = idMatch?.[1] || `file-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
        if (!seenFileIds.has(fileId)) {
          seenFileIds.add(fileId);
          const rowJobMatch = line.match(JOB_NUM_REGEX);
          xactimateFiles.push({
            fileId,
            name,
            fileType: detectFileType(name),
            jobNumber: rowJobMatch ? rowJobMatch[1].toUpperCase() : jobNumber,
          });
        }
      }
    }
  }

  if (openJobs.length === 0) {
    for (const line of lines) {
      const m = line.match(/^[-*•\d.)\s]*\*?\*?([A-Z]-\d{2}-\d{4}-[A-Z0-9]+)\*?\*?\s*[-–:|·]\s*([^\n(|]+)/i);
      if (m) {
        const jn = m[1].toUpperCase();
        const cust = cleanLabelValue(m[2]);
        if (!seenJobNums.has(jn) && cust && !/change order|co-0|pdf/i.test(cust)) {
          seenJobNums.add(jn);
          openJobs.push({ jobNumber: jn, customer: cust });
        }
      }
    }
  }

  return {
    jobNumber,
    customer,
    projectManager,
    coTab,
    coStatus,
    claimNumber,
    auditId,
    supplementStatus,
    financialSummary,
    warnings: warnings.slice(0, 8),
    drivePdfs,
    sheetUrls,
    gmailDraftUrls,
    documents,
    openJobs: openJobs.slice(0, 40),
    xactimateFiles: xactimateFiles.slice(0, 40),
    tradesDetected,
    findings: findings.slice(0, 12),
    recommendedItems: recommendedItems.slice(0, 50),
    estimatedSupplementTotal,
    isChangeOrderContext,
    isEstimatingContext,
  };
}
