/**
 * Hays & Sons Change Order Portal + Unified Estimating Engine Bridge (v9)
 *
 * 100% backwards-compatible with your Index.html Web App and n8n v8/v9 workflows.
 * Fixes:
 *  - doPost() now accepts BOTH JSON and form-encoded bodies cleanly.
 *  - Adds `list_open_jobs` and `health_check` for portfolio-wide AI discovery.
 *  - Removes all placeholder IDs and NOT_IMPLEMENTED stubs in EstimatingEngine.
 *  - Auto-provisions `Xactimate Estimates` & `Supplement Reports` subfolders and
 *    a `Supplement & Audit Tracker` sheet inside CONFIG.OUTPUT_FOLDER_ID.
 *
 * DEPLOYMENT (Required so your /exec URL serves v9):
 *  1. Paste this entire file into Code.gs and Save (Ctrl+S).
 *  2. (Recommended for PDF OCR) Click "+" next to Services -> add "Drive API" (v3 or v2).
 *  3. Click Deploy -> Manage deployments -> Edit (pencil) -> Version: "New version" -> Deploy.
 */

const CONFIG = {
  OPEN_JOBS_SPREADSHEET_ID: '1a_2YDtVZ_364671pD8FKDucgcF-j912YiEZYltPIatY',
  OPEN_JOBS_SHEET_NAME: 'jobSummaryReport',
  TEMPLATE_SPREADSHEET_ID: '1fyTpLSBH-_u8aBdPMXs0WJj1CF2MpS3i-rHYqNbAYZs',
  OUTPUT_FOLDER_ID: '1Qqs9a4OAwWneFZSbZypWSwOaS3kYqdCi',
  BRIDGE_SECRET: 'hays_co_bridge_7eed25b2bddb5d06b8063f8003b36313',

  // Optional: n8n Hosted Chat Webhook URL
  N8N_CHAT_WEBHOOK_URL: '',
  N8N_BASIC_AUTH_USER: '',
  N8N_BASIC_AUTH_PASS: '',

  COMPANY_NAME: 'Hays + Sons Complete Restoration',
  OFFICE_SIGNATURE:
    'Hays + Sons Complete Restoration — Fort Wayne\n909 Production Road, Fort Wayne, IN 46808\nOffice: 260-471-9110',
  DASH_EMAIL: 'HAYSANDSONS@DASHSTART.NET',
  TEAM_EMAILS: {
    dash: 'HAYSANDSONS@DASHSTART.NET',
    kenny: 'kbelford@haysandsons.com',
    'kenny belford': 'kbelford@haysandsons.com',
    'kenneth belford': 'kbelford@haysandsons.com',
    lance: 'lstanley@haysandsons.com',
    'lance stanley': 'lstanley@haysandsons.com',
    rhnea: 'rschinbeckler@haysandsons.com',
    'rhnea schinbeckler': 'rschinbeckler@haysandsons.com',
    jami: 'jhillock@haysandsons.com',
    'jami hillock': 'jhillock@haysandsons.com',
    mary: 'mcarter@haysandsons.com',
    'mary carter': 'mcarter@haysandsons.com',
    russell: 'rshive@haysandsons.com',
    'russell shive': 'rshive@haysandsons.com',
    scott: 'srichardson@haysandsons.com',
    'scott richardson': 'srichardson@haysandsons.com',
    angela: 'atuddy@haysandsons.com',
    'angela tuddy': 'atuddy@haysandsons.com',
    tarreck: 'telbarassi@haysandsons.com',
    'tarreck elbarassi': 'telbarassi@haysandsons.com',
    ryan: 'rrussell@haysandsons.com',
    'ryan russell': 'rrussell@haysandsons.com',
  },
};

const ESTIMATING_ACTIONS = [
  'setup',
  'list_xactimate_files',
  'parse_xactimate_estimate',
  'audit_and_compare_estimates',
  'generate_supplement_report',
  'email_supplement_pdf',
];

const SUPPORTED_ACTIONS = [
  'health',
  'health_check',
  'list_open_jobs',
  'lookup_job',
  'generate_change_order',
  'update_master_info',
  'email_change_order',
].concat(ESTIMATING_ACTIONS);

// ==============================================================================
// WEB APP & API ENTRY POINTS
// ==============================================================================

function doGet(e) {
  try {
    const params = (e && e.parameter) || {};
    const action = String(params.action || '').trim();

    if (!action) {
      return HtmlService.createHtmlOutputFromFile('Index')
        .setTitle('Hays + Sons | Change Order Portal')
        .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=1')
        .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
    }

    if (action === 'health' || action === 'health_check') {
      return jsonResponse_({
        ok: true,
        service: 'Hays & Sons Unified CO & Estimating Bridge',
        version: 'v9-unified',
        n8nConnected: Boolean(CONFIG.N8N_CHAT_WEBHOOK_URL && CONFIG.N8N_CHAT_WEBHOOK_URL.indexOf('http') === 0),
        supportedActions: SUPPORTED_ACTIONS,
        status: 'ready',
      });
    }

    if (params.secret !== CONFIG.BRIDGE_SECRET) {
      return jsonResponse_({ ok: false, error: 'UNAUTHORIZED: Invalid or missing bridge secret.' });
    }

    if (action === 'lookup_job') {
      return jsonResponse_(lookupOpenJob_(params.query));
    }
    if (action === 'list_open_jobs') {
      return jsonResponse_(listOpenJobs_(params));
    }

    return jsonResponse_({
      ok: false,
      error: 'Unsupported GET action: "' + action + '".',
      supportedActions: SUPPORTED_ACTIONS,
    });
  } catch (err) {
    return jsonResponse_({ ok: false, error: err && err.message ? err.message : String(err) });
  }
}

function doPost(e) {
  try {
    const body = extractPostBody_(e);

    if (!body || body.secret !== CONFIG.BRIDGE_SECRET) {
      return jsonResponse_({ ok: false, error: 'UNAUTHORIZED: Invalid or missing bridge secret.' });
    }

    const action = String(body.action || '').trim();
    const payload = body.payload !== undefined ? body.payload : body;

    if (action === 'health' || action === 'health_check') {
      return jsonResponse_({
        ok: true,
        service: 'Hays & Sons Unified CO & Estimating Bridge',
        version: 'v9-unified',
        supportedActions: SUPPORTED_ACTIONS,
        status: 'ready',
      });
    }
    if (action === 'list_open_jobs') {
      return jsonResponse_(listOpenJobs_(payload));
    }
    if (action === 'lookup_job') {
      return jsonResponse_(lookupOpenJob_(body.query || (payload && payload.query)));
    }
    if (action === 'generate_change_order') {
      return jsonResponse_(generateChangeOrder_(payload));
    }
    if (action === 'email_change_order') {
      return jsonResponse_(emailChangeOrder_(payload));
    }
    if (action === 'update_master_info') {
      return jsonResponse_(updateMasterInfo_(payload));
    }
    if (ESTIMATING_ACTIONS.indexOf(action) !== -1) {
      return jsonResponse_(EstimatingEngine.handle(action, payload));
    }

    return jsonResponse_({
      ok: false,
      error: 'Unknown action: "' + action + '".',
      supportedActions: SUPPORTED_ACTIONS,
    });
  } catch (err) {
    return jsonResponse_({ ok: false, error: err && err.message ? err.message : String(err) });
  }
}

/**
 * Safely parses both application/json and application/x-www-form-urlencoded POST requests.
 */
function extractPostBody_(e) {
  const params = (e && e.parameter) ? Object.assign({}, e.parameter) : {};
  const raw = e && e.postData && e.postData.contents ? String(e.postData.contents).trim() : '';

  if (raw && (raw.charAt(0) === '{' || raw.charAt(0) === '[' || raw.charAt(0) === '"')) {
    try {
      let parsed = JSON.parse(raw);
      if (typeof parsed === 'string') parsed = JSON.parse(parsed);
      if (parsed && typeof parsed === 'object') {
        return Object.assign({}, params, parsed);
      }
    } catch (_) {
      // Fall through to form parameters
    }
  }
  return params;
}

// ==============================================================================
// PORTFOLIO DISCOVERY (NEW: Supports "all customers" & batch triage)
// ==============================================================================

function listOpenJobs_(rawPayload) {
  const payload = rawPayload ? parsePayload_(rawPayload) : {};
  const filterEstimator = normalizeText_(payload.estimator || '');
  const filterPm = normalizeText_(payload.pm || payload.projectManager || '');
  const filterQuery = normalizeText_(payload.query || '');
  const limit = Math.min(Math.max(Number(payload.limit) || 100, 1), 250);

  const ss = SpreadsheetApp.openById(CONFIG.OPEN_JOBS_SPREADSHEET_ID);
  const sheet = ss.getSheetByName(CONFIG.OPEN_JOBS_SHEET_NAME);
  if (!sheet) {
    return { ok: false, error: 'Sheet "' + CONFIG.OPEN_JOBS_SHEET_NAME + '" not found.' };
  }

  const lastRow = sheet.getLastRow();
  const lastCol = Math.max(sheet.getLastColumn(), 1);
  if (lastRow < 2) {
    return { ok: true, totalOpenJobs: 0, returnedCount: 0, jobs: [] };
  }

  const rows = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  const colMap = buildColumnMap_(rows[0]);
  const jobs = [];

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const jobNumber = String(cellVal_(r, colMap.jobNumber) || '').trim();
    const customer = String(cellVal_(r, colMap.customer) || '').trim();
    if (!jobNumber && !customer) continue;

    const estimator = String(cellVal_(r, colMap.estimator) || '').trim();
    const foreperson = String(cellVal_(r, colMap.foreperson) || '').trim();
    const supervisor = String(cellVal_(r, colMap.supervisor) || '').trim();

    if (filterEstimator && normalizeText_(estimator).indexOf(filterEstimator) === -1) continue;
    if (filterPm && normalizeText_(foreperson + ' ' + supervisor).indexOf(filterPm) === -1) continue;
    if (filterQuery && normalizeText_(jobNumber + ' ' + customer).indexOf(filterQuery) === -1) continue;

    jobs.push({
      jobNumber: jobNumber,
      customer: customer,
      address: String(cellVal_(r, colMap.address) || '').trim(),
      estimator: estimator,
      foreperson: foreperson,
      estimateAmount: toNumberOrNull_(cellVal_(r, colMap.estimateAmount)),
      customerEmail: String(cellVal_(r, colMap.customerEmail) || '').trim(),
      status: String(cellVal_(r, colMap.status) || cellVal_(r, colMap.invoiceStatus) || '').trim(),
    });
  }

  return {
    ok: true,
    totalOpenJobs: jobs.length,
    returnedCount: Math.min(jobs.length, limit),
    jobs: jobs.slice(0, limit),
  };
}

// ==============================================================================
// FRONTEND SERVER FUNCTIONS (Called by Index.html via google.script.run)
// ==============================================================================

function uiBootstrap() {
  const ss = SpreadsheetApp.openById(CONFIG.OPEN_JOBS_SPREADSHEET_ID);
  const sheet = ss.getSheetByName(CONFIG.OPEN_JOBS_SHEET_NAME);
  if (!sheet) {
    throw new Error('Sheet "' + CONFIG.OPEN_JOBS_SHEET_NAME + '" not found.');
  }

  const lastRow = sheet.getLastRow();
  const lastCol = Math.max(sheet.getLastColumn(), 1);
  const jobs = [];

  if (lastRow >= 2) {
    const rows = sheet.getRange(1, 1, lastRow, lastCol).getValues();
    const colMap = buildColumnMap_(rows[0]);

    for (let i = 1; i < rows.length; i++) {
      const r = rows[i];
      const jobNumber = String(cellVal_(r, colMap.jobNumber) || '').trim();
      const customer = String(cellVal_(r, colMap.customer) || '').trim();
      if (!jobNumber && !customer) continue;

      const city = String(cellVal_(r, colMap.city) || '').trim();
      const state = String(cellVal_(r, colMap.state) || '').trim();
      const zip = String(cellVal_(r, colMap.zip) || '').trim();
      const cityStateZip = (city + (state ? ', ' + state : '') + (zip ? ', ' + zip : '')).replace(/^,\s*/, '');

      jobs.push({
        jobNumber: jobNumber,
        customer: customer,
        address: String(cellVal_(r, colMap.address) || '').trim(),
        cityStateZip: cityStateZip,
        customerPhone: String(cellVal_(r, colMap.customerPhone) || '').trim(),
        customerEmail: String(cellVal_(r, colMap.customerEmail) || '').trim(),
        secondaryEmail: String(cellVal_(r, colMap.secondaryEmail) || '').trim(),
        estimator: String(cellVal_(r, colMap.estimator) || '').trim(),
        foreperson: String(cellVal_(r, colMap.foreperson) || '').trim(),
        supervisor: String(cellVal_(r, colMap.supervisor) || '').trim(),
        estimateAmount: toNumberOrNull_(cellVal_(r, colMap.estimateAmount)),
      });
    }
  }

  return {
    ok: true,
    n8nConnected: Boolean(CONFIG.N8N_CHAT_WEBHOOK_URL && CONFIG.N8N_CHAT_WEBHOOK_URL.indexOf('http') === 0),
    jobs: jobs,
    teamShortcuts: ['client', 'dash', 'Lance', 'Russell', 'Kenny', 'Rhnea', 'Jami', 'Scott', 'Ryan'],
  };
}

function uiGetJobProgress(jobNumber) {
  const res = lookupOpenJob_(jobNumber);
  if (!res.ok || !res.matches || res.matches.length === 0) {
    return { ok: false, error: 'Job not found.' };
  }
  const exact = res.matches.find(function (m) {
    return normalizeText_(m.jobNumber) === normalizeText_(jobNumber);
  });
  return { ok: true, job: exact || res.matches[0] };
}

function uiGenerateChangeOrder(payload) {
  return generateChangeOrder_(payload);
}

function uiEmailChangeOrder(payload) {
  return emailChangeOrder_(payload);
}

function uiUpdateMasterInfo(payload) {
  return updateMasterInfo_(payload);
}

function uiSendChatMessage(chatInput, sessionId, activeJobNumber) {
  const text = String(chatInput || '').trim();
  if (!text) return { ok: false, error: 'Message is empty.' };

  const n8nUrl = String(CONFIG.N8N_CHAT_WEBHOOK_URL || '').trim();

  if (n8nUrl && n8nUrl.indexOf('http') === 0) {
    const enrichedInput =
      activeJobNumber && text.toUpperCase().indexOf(activeJobNumber.toUpperCase()) === -1
        ? '[Active Job Selected: ' + activeJobNumber + '] ' + text
        : text;

    const headers = { 'Content-Type': 'application/json' };
    if (CONFIG.N8N_BASIC_AUTH_USER) {
      const token = Utilities.base64Encode(
        CONFIG.N8N_BASIC_AUTH_USER + ':' + String(CONFIG.N8N_BASIC_AUTH_PASS || '')
      );
      headers.Authorization = 'Basic ' + token;
    }

    const resp = UrlFetchApp.fetch(n8nUrl, {
      method: 'post',
      contentType: 'application/json',
      headers: headers,
      payload: JSON.stringify({
        action: 'sendMessage',
        sessionId: String(sessionId || 'hays-portal-session'),
        chatInput: enrichedInput,
      }),
      muteHttpExceptions: true,
    });

    const code = resp.getResponseCode();
    const raw = resp.getContentText();
    if (code < 200 || code >= 300) {
      return {
        ok: false,
        error: 'n8n returned HTTP ' + code + '. Make sure your workflow is Active and credentials match CONFIG. ' + raw.slice(0, 220),
      };
    }

    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (e) {
      return { ok: true, mode: 'n8n', reply: raw };
    }

    let replyText = '';
    if (Array.isArray(parsed) && parsed.length > 0) {
      replyText = parsed[0].output || parsed[0].text || parsed[0].message || JSON.stringify(parsed[0]);
    } else if (parsed && typeof parsed === 'object') {
      replyText = parsed.output || parsed.text || parsed.message || JSON.stringify(parsed);
    } else {
      replyText = String(parsed);
    }

    return { ok: true, mode: 'n8n', reply: replyText };
  }

  return runDirectChatCommand_(text, activeJobNumber);
}

function runDirectChatCommand_(text, activeJobNumber) {
  const lower = text.toLowerCase();
  const jobMatch = text.match(/\b[A-Z]-\d{2}-\d{4}-[A-Z0-9]+\b/i);
  const jobNumber = jobMatch ? jobMatch[0].toUpperCase() : (activeJobNumber || '');

  if (/\b(update|change|set)\b/.test(lower) && /\b(contract|original|b9|pm|project manager|b7)\b/.test(lower)) {
    const payload = { jobNumber: jobNumber };
    const amtMatch = text.match(/(?:to|=|\$)\s*\$?([\d,]+(?:\.\d{1,2})?)/i);
    if (amtMatch && /\b(contract|original|b9|sum)\b/.test(lower)) {
      payload.originalContractSum = Number(amtMatch[1].replace(/,/g, ''));
    }
    const pmMatch = text.match(/(?:pm|project manager|b7)(?:\s+on\s+\S+)?\s+to\s+([A-Za-z][A-Za-z .'-]{1,40})$/i);
    if (pmMatch) {
      payload.projectManager = pmMatch[1].trim();
    }
    const res = updateMasterInfo_(payload);
    return { ok: res.ok, mode: 'direct', actionType: 'update_master', data: res, error: res.error };
  }

  const wantsEmail = /\b(email|send|draft)\b/.test(lower);
  const hasMoney = /(?:[+-]\s*\$?|\$|increase\s+(?:of|by)\s+|credit\s+(?:of|by)\s+|decrease\s+(?:of|by)\s+)([\d,]+(?:\.\d{1,2})?)/i.test(text);
  if (wantsEmail && !hasMoney && !/\b(generate|create|make|add)\s+(?:a\s+)?(?:new\s+)?(?:co|change order)/i.test(lower)) {
    const isDraft = /\bdraft\b/.test(lower);
    const coMatch = text.match(/\bco[-\s]?0?([1-5])\b|change\s+order\s+0?([1-5])\b/i);
    const coNumber = coMatch ? Number(coMatch[1] || coMatch[2]) : undefined;
    const emailMatches = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) || [];
    const ccDash = /\bdash\b/.test(lower);

    const ccPartMatch = text.match(/\bcc\b([\s\S]*)$/i);
    const ccTokens = [];
    if (ccPartMatch) {
      const ccText = ccPartMatch[1].toLowerCase();
      Object.keys(CONFIG.TEAM_EMAILS).forEach(function (k) {
        if (k.indexOf(' ') === -1 && new RegExp('\\b' + k + '\\b').test(ccText)) {
          ccTokens.push(k);
        }
      });
      const ccRawEmails = ccPartMatch[1].match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) || [];
      ccRawEmails.forEach(function (em) { ccTokens.push(em); });
    }

    const toEmails = emailMatches.filter(function (em) {
      return ccTokens.indexOf(em) === -1;
    });

    const res = emailChangeOrder_({
      jobNumber: jobNumber,
      coNumber: coNumber,
      mode: isDraft ? 'draft' : 'send',
      to: toEmails.length > 0 ? toEmails.join(', ') : 'client',
      cc: ccTokens.join(', '),
      ccDash: ccDash,
    });
    return { ok: res.ok, mode: 'direct', actionType: 'email_co', data: res, error: res.error };
  }

  if (/^(check|lookup|look up|find|status|show|info)\b/i.test(text) && !hasMoney) {
    const cleanedQ = text.replace(/^(check|lookup|look up|find|status|show|info)(?:\s+job)?\s*/i, '').trim() || jobNumber;
    const res = lookupOpenJob_(cleanedQ);
    return { ok: res.ok, mode: 'direct', actionType: 'lookup', data: res, error: res.error };
  }

  const amtRegex = /(?:([+-])\s*\$?|\$|\b(?:increase|add|addition|credit|deduct|decrease|reduce)(?:\s+of|\s+by)?\s+\$?)([\d,]+(?:\.\d{1,2})?)/i;
  const amtFound = text.match(amtRegex);
  if (amtFound) {
    let amount = Number(amtFound[2].replace(/,/g, ''));
    const isCredit = amtFound[1] === '-' || /\b(credit|deduct|decrease|reduce|remove)\b/i.test(amtFound[0]);
    if (isCredit && amount > 0) amount = -amount;

    const coMatch = text.match(/\bco[-\s]?0?([1-5])\b|change\s+order\s+0?([1-5])\b/i);
    const coNumber = coMatch ? Number(coMatch[1] || coMatch[2]) : undefined;

    let desc = text
      .replace(jobMatch ? jobMatch[0] : '', '')
      .replace(amtFound[0], '')
      .replace(/\b(generate|create|make|add|new|a|an|for|change order|co[-\s]?0?[1-5]|this is|and draft.*|and email.*|and send.*|cc\s+.*)\b/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!desc || desc.length < 3) {
      desc = amount < 0 ? 'Scope credit' : 'Customer / scope change';
    }

    const payload = {
      query: jobNumber || text.split(/[+$-]/)[0].trim(),
      lineItems: [{ description: desc, amount: amount }],
    };
    if (coNumber) payload.coNumber = coNumber;
    if (wantsEmail) {
      payload.emailMode = /\bdraft\b/.test(lower) ? 'draft' : 'send';
      payload.emailTo = 'client';
      payload.ccDash = /\bdash\b/.test(lower);
    }

    const res = generateChangeOrder_(payload);
    return { ok: res.ok, mode: 'direct', actionType: 'generate_co', data: res, error: res.error };
  }

  return {
    ok: true,
    mode: 'direct',
    reply:
      'Select a job on the left (or include a job # like **F-26-0366-R**) along with the scope and dollar amount — e.g. **`F-26-0366-R +2500 customer flooring upgrade`** — or use the **+ Quick CO**, **Email**, or **Update B9/PM** buttons below.',
  };
}

// ==============================================================================
// CORE GOOGLE SHEETS, DRIVE & GMAIL ENGINE (CHANGE ORDERS)
// ==============================================================================

function buildColumnMap_(headerRow) {
  const lookup = {};
  for (let c = 0; c < headerRow.length; c++) {
    const key = String(headerRow[c] || '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
    if (key && lookup[key] === undefined) {
      lookup[key] = c;
    }
  }

  function findCol(aliases, fallbackIdx) {
    for (let i = 0; i < aliases.length; i++) {
      const k = aliases[i].toLowerCase().replace(/[^a-z0-9]/g, '');
      if (lookup[k] !== undefined) return lookup[k];
    }
    return fallbackIdx;
  }

  return {
    jobNumber: findCol(['Job Number', 'Job #', 'JobNo', 'Claim #'], 0),
    customer: findCol(['Customer', 'Customer Name', 'Project Owner', 'Client'], 1),
    customerPhone: findCol(['Customer Main Phone', 'Main Phone', 'Phone', 'Customer Phone'], 2),
    customerEmail: findCol(['Customer Email', 'Email', 'Primary Email'], 3),
    secondaryEmail: findCol(['Secondary Email', 'Alt Email', 'Email 2'], 4),
    address: findCol(['Job Address', 'Loss Address', 'Address', 'Property Address'], 5),
    city: findCol(['Loss City', 'City'], 6),
    state: findCol(['Loss State', 'State'], 7),
    zip: findCol(['Loss ZIP', 'Loss Zip', 'ZIP', 'Zip Code'], 8),
    estimator: findCol(['Estimator'], 11),
    dateOfWorkAuth: findCol(['Date of Work Authorization', 'Work Authorization Date'], 12),
    dateStarted: findCol(['Date Started', 'Start Date'], 14),
    estimateAmount: findCol(['Estimate Amount', 'Original Contract Sum', 'Contract Amount'], 15),
    foreperson: findCol(['ForePerson', 'Foreperson', 'Project Manager', 'PM', 'Master Builder'], 18),
    supervisor: findCol(['Supervisor', 'Manager'], 19),
    invoiceStatus: findCol(['InvoiceStatus', 'Invoice Status'], 22),
    status: findCol(['Status', 'Job Status'], -1),
  };
}

function cellVal_(row, idx) {
  if (idx === undefined || idx === null || idx < 0 || idx >= row.length) return '';
  return row[idx];
}

function lookupOpenJob_(rawQuery) {
  const query = String(rawQuery || '').trim();
  if (!query) {
    return { ok: false, error: 'Missing search query. Provide a customer name or job number.' };
  }

  const ss = SpreadsheetApp.openById(CONFIG.OPEN_JOBS_SPREADSHEET_ID);
  const sheet = ss.getSheetByName(CONFIG.OPEN_JOBS_SHEET_NAME);
  if (!sheet) {
    throw new Error('Sheet "' + CONFIG.OPEN_JOBS_SHEET_NAME + '" not found in Open Jobs workbook.');
  }

  const lastRow = sheet.getLastRow();
  const lastCol = Math.max(sheet.getLastColumn(), 1);
  if (lastRow < 2) {
    return { ok: true, query: query, matchCount: 0, matches: [] };
  }

  const rows = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  const colMap = buildColumnMap_(rows[0]);

  const existingDriveWorkbooks = listExistingDriveFiles_(MimeType.GOOGLE_SHEETS);
  const existingDrivePdfs = listExistingDriveFiles_(MimeType.PDF);

  const queryNorm = normalizeText_(query);
  const queryTokens = queryNorm.split(' ').filter(Boolean);
  const matches = [];

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const jobNumber = String(cellVal_(r, colMap.jobNumber) || '').trim();
    const customer = String(cellVal_(r, colMap.customer) || '').trim();
    if (!jobNumber && !customer) continue;

    const jobNorm = normalizeText_(jobNumber);
    const custNorm = normalizeText_(customer);

    const exactOrSubJob =
      (jobNorm && jobNorm.indexOf(queryNorm) !== -1) ||
      (jobNorm.length >= 4 && queryNorm.indexOf(jobNorm) !== -1);
    const allTokensInCustomer =
      queryTokens.length > 0 && queryTokens.every(function (t) { return custNorm.indexOf(t) !== -1; });
    const allTokensCombined =
      queryTokens.length > 0 &&
      queryTokens.every(function (t) { return (custNorm + ' ' + jobNorm).indexOf(t) !== -1; });

    if (exactOrSubJob || allTokensInCustomer || allTokensCombined) {
      matches.push(buildJobRecord_(r, i + 1, colMap, existingDriveWorkbooks, existingDrivePdfs));
    }
  }

  if (matches.length === 1 && matches[0].existingJobWorkbooks.length > 0) {
    try {
      const latestWb = matches[0].existingJobWorkbooks[0];
      matches[0].existingCoProgress = inspectExistingWorkbook_(latestWb.fileId);
    } catch (inspectErr) {
      matches[0].existingCoProgressWarning = inspectErr.message || String(inspectErr);
    }
  }

  return {
    ok: true,
    query: query,
    matchCount: matches.length,
    matches: matches.slice(0, 10),
  };
}

function generateChangeOrder_(rawPayload) {
  const payload = parsePayload_(rawPayload);
  const reviewNotes = [];

  const lookupKey = String(payload.jobNumber || payload.customer || payload.query || '').trim();
  const resolved = resolveSingleJob_(lookupKey);
  if (resolved.errorResponse) return resolved.errorResponse;
  const dbJob = resolved.dbJob;

  const jobNumber = String(payload.jobNumber || (dbJob ? dbJob.jobNumber : '')).trim();
  const customer = String(payload.customer || (dbJob ? dbJob.customer : '')).trim();
  const address = String(payload.address || (dbJob ? dbJob.address : '')).trim();
  const cityStateZip = String(payload.cityStateZip || (dbJob ? dbJob.cityStateZip : '')).trim();

  if (!jobNumber && !customer) {
    return { ok: false, error: 'Could not find a matching job for "' + lookupKey + '". Check the job number or customer name.' };
  }

  const rawItems = Array.isArray(payload.lineItems) ? payload.lineItems : [];
  if (rawItems.length === 0) {
    return { ok: false, error: 'At least 1 scope line item with description and numeric amount is required.' };
  }
  if (rawItems.length > 17) {
    return { ok: false, error: 'Template supports at most 17 line items (rows 14-30); received ' + rawItems.length + '.' };
  }

  const cleanItems = [];
  for (let i = 0; i < rawItems.length; i++) {
    const item = rawItems[i] || {};
    const desc = String(item.description || '').trim();
    const amt = Number(item.amount);
    if (!desc) return { ok: false, error: 'Line item #' + (i + 1) + ' is missing a description.' };
    if (!isFinite(amt)) return { ok: false, error: 'Line item #' + (i + 1) + ' has an invalid numeric amount.' };
    cleanItems.push({ description: desc, amount: Math.round(amt * 100) / 100 });
  }

  let existingWorkbookId = String(payload.existingWorkbookId || '').trim();
  if (!existingWorkbookId && dbJob && dbJob.existingJobWorkbooks && dbJob.existingJobWorkbooks.length > 0) {
    existingWorkbookId = dbJob.existingJobWorkbooks[0].fileId;
  }
  if (
    existingWorkbookId &&
    (existingWorkbookId === CONFIG.TEMPLATE_SPREADSHEET_ID ||
      existingWorkbookId === CONFIG.OPEN_JOBS_SPREADSHEET_ID)
  ) {
    throw new Error('SAFETY BLOCK: Refusing to modify the original template or Open Jobs spreadsheet.');
  }

  let existingInfo = existingWorkbookId ? inspectExistingWorkbook_(existingWorkbookId) : null;

  const hasExplicitCo =
    payload.coNumber !== undefined &&
    payload.coNumber !== null &&
    payload.coNumber !== '' &&
    isFinite(Number(payload.coNumber));

  let coNumber;
  if (hasExplicitCo) {
    coNumber = Number(payload.coNumber);
    if (!Number.isInteger(coNumber) || coNumber < 1 || coNumber > 5) {
      return { ok: false, error: 'coNumber must be between 1 and 5 (tabs CO-01 through CO-05).' };
    }
    if (existingInfo) {
      const alreadyUsed = existingInfo.usedTabs.find(function (t) { return t.coNumber === coNumber; });
      if (alreadyUsed) {
        reviewNotes.push(
          'Overwrote existing CO-0' + coNumber + ' (previous total was $' + formatMoneyNumber_(alreadyUsed.total) + ') because CO-' + coNumber + ' was explicitly requested.'
        );
      }
    }
  } else if (existingInfo) {
    if (existingInfo.nextAvailableCoNumber === null) {
      return {
        ok: false,
        error: 'All 5 change order tabs (CO-01 through CO-05) are already populated in this job workbook. Specify a CO number to revise an existing tab.',
        existingWorkbookUrl: 'https://docs.google.com/spreadsheets/d/' + existingWorkbookId + '/edit',
        usedTabs: existingInfo.usedTabs,
      };
    }
    coNumber = existingInfo.nextAvailableCoNumber;
  } else {
    coNumber = 1;
  }

  if (coNumber > 1 && payload.priorCosAuthorized !== true) {
    reviewNotes.push(
      'Prior CO Carryover: Carried over CO-01' +
        (coNumber > 2 ? ' through CO-0' + (coNumber - 1) : '') +
        ' from the existing job workbook. Confirm prior COs are signed/authorized before sending.'
    );
  }

  const savedMaster = existingInfo && existingInfo.savedMaster ? existingInfo.savedMaster : null;

  let projectManager = String(payload.projectManager || '').trim();
  if (isPlaceholderName_(projectManager)) projectManager = '';

  if (!projectManager && savedMaster && !isPlaceholderName_(savedMaster.projectManager)) {
    projectManager = savedMaster.projectManager;
  } else if (!projectManager && dbJob) {
    if (!isPlaceholderName_(dbJob.foreperson)) {
      projectManager = dbJob.foreperson;
    } else if (!isPlaceholderName_(dbJob.estimator)) {
      projectManager = dbJob.estimator;
      reviewNotes.push('Project Manager (B7): ForePerson was "' + (dbJob.foreperson || 'blank') + '", so B7 used Estimator (' + projectManager + ').');
    } else if (!isPlaceholderName_(dbJob.supervisor)) {
      projectManager = dbJob.supervisor;
      reviewNotes.push('Project Manager (B7): ForePerson/Estimator unavailable, so B7 used Supervisor (' + projectManager + ').');
    } else {
      reviewNotes.push('Project Manager (B7): Left blank because no assigned PM was listed in Open Jobs.');
    }
  }

  let originalContractSum = null;
  const hasExplicitContract =
    payload.originalContractSum !== undefined &&
    payload.originalContractSum !== null &&
    payload.originalContractSum !== '' &&
    isFinite(Number(payload.originalContractSum));

  if (hasExplicitContract) {
    originalContractSum = Math.round(Number(payload.originalContractSum) * 100) / 100;
  } else if (savedMaster && savedMaster.originalContractSum !== null && savedMaster.originalContractSum > 0) {
    originalContractSum = Math.round(savedMaster.originalContractSum * 100) / 100;
  } else if (dbJob && dbJob.estimateAmount_UNVERIFIED !== null && isFinite(dbJob.estimateAmount_UNVERIFIED)) {
    originalContractSum = Math.round(dbJob.estimateAmount_UNVERIFIED * 100) / 100;
    reviewNotes.push(
      'Original Contract Sum (B9): Pre-filled with Open Jobs Estimate Amount ($' + formatMoneyNumber_(originalContractSum) + ') — verify against signed contract before sending.'
    );
  } else {
    originalContractSum = 0;
    reviewNotes.push('Original Contract Sum (B9): Set to $0.00 — enter signed contract sum in Master B9.');
  }

  let insuranceRelated;
  if (typeof payload.insuranceRelated === 'boolean') {
    insuranceRelated = payload.insuranceRelated;
  } else {
    const combinedDesc = cleanItems.map(function (x) { return x.description; }).join(' ').toLowerCase();
    const looksNonInsurance = /customer|homeowner|owner|upgrade|out of pocket|non[- ]?insur|cash/.test(combinedDesc);
    insuranceRelated = !looksNonInsurance;
    reviewNotes.push(
      'Billing Type (F10/F11): Defaulted to ' +
        (insuranceRelated ? 'Insurance Related' : 'Non-Insurance Related (100% due before work starts)') + '.'
    );
  }

  const targetTabName = 'CO-0' + coNumber;
  const expectedCoTotal =
    Math.round(cleanItems.reduce(function (sum, x) { return sum + x.amount; }, 0) * 100) / 100;

  const autoBrief =
    String(payload.briefDescription || '').trim() ||
    cleanItems.map(function (x) { return x.description; }).join('; ').slice(0, 120);

  const safeLabel = (jobNumber + ' - ' + customer).replace(/[\\/:*?"<>|]/g, '').trim();
  const destFolder = DriveApp.getFolderById(CONFIG.OUTPUT_FOLDER_ID);

  let targetFile;
  let createdNewCopy = false;
  if (existingWorkbookId) {
    targetFile = DriveApp.getFileById(existingWorkbookId);
  } else {
    const templateFile = DriveApp.getFileById(CONFIG.TEMPLATE_SPREADSHEET_ID);
    targetFile = templateFile.makeCopy('CO Workbook - ' + safeLabel, destFolder);
    createdNewCopy = true;
  }

  const targetSpreadsheetId = targetFile.getId();
  if (
    targetSpreadsheetId === CONFIG.TEMPLATE_SPREADSHEET_ID ||
    targetSpreadsheetId === CONFIG.OPEN_JOBS_SPREADSHEET_ID
  ) {
    throw new Error('SAFETY BLOCK: Target spreadsheet ID matches an original file.');
  }

  const targetSs = SpreadsheetApp.openById(targetSpreadsheetId);
  const masterSheet = targetSs.getSheetByName('Master Project & CO Log');
  const coSheet = targetSs.getSheetByName(targetTabName);
  if (!masterSheet) throw new Error('Tab "Master Project & CO Log" not found in workbook.');
  if (!coSheet) throw new Error('Tab "' + targetTabName + '" not found in workbook.');

  const finalCustomer = (!createdNewCopy && savedMaster && savedMaster.customer && !payload.customer) ? savedMaster.customer : customer;
  const finalAddress = (!createdNewCopy && savedMaster && savedMaster.address && !payload.address) ? savedMaster.address : address;
  const finalCityStateZip = (!createdNewCopy && savedMaster && savedMaster.cityStateZip && !payload.cityStateZip) ? savedMaster.cityStateZip : cityStateZip;
  const finalJobNumber = (!createdNewCopy && savedMaster && savedMaster.jobNumber && !payload.jobNumber) ? savedMaster.jobNumber : jobNumber;

  masterSheet.getRange('B4:B9').setValues([
    [finalCustomer],
    [finalAddress],
    [finalCityStateZip],
    [projectManager],
    [finalJobNumber],
    [originalContractSum],
  ]);
  masterSheet.getRange('C' + (12 + coNumber)).setValue(autoBrief);
  coSheet.getRange('F10:F11').setValues([[insuranceRelated], [!insuranceRelated]]);

  const scopeCol = [];
  const amountCol = [];
  for (let i = 0; i < 17; i++) {
    if (i < cleanItems.length) {
      scopeCol.push([cleanItems[i].description]);
      amountCol.push([cleanItems[i].amount]);
    } else {
      scopeCol.push(['']);
      amountCol.push(['']);
    }
  }
  coSheet.getRange('A14:A30').setValues(scopeCol);
  coSheet.getRange('F14:F30').setValues(amountCol);
  SpreadsheetApp.flush();

  const masterValues = masterSheet.getRange('A4:E19').getValues();
  const coValues = coSheet.getRange('A1:F45').getValues();
  const verification = verifyWorkbookMath_(
    masterValues,
    coValues,
    coNumber,
    targetTabName,
    originalContractSum,
    expectedCoTotal
  );

  const pdfFileName = 'DRAFT - ' + targetTabName + ' - ' + safeLabel + '.pdf';
  const pdfFile = exportCoTabToPdf_(targetSpreadsheetId, coSheet.getSheetId(), pdfFileName, destFolder);

  saveLastGeneratedContext_({
    jobNumber: finalJobNumber,
    customer: finalCustomer,
    coNumber: coNumber,
    targetTab: targetTabName,
    spreadsheetId: targetSpreadsheetId,
    pdfFileId: pdfFile.getId(),
    pdfFileName: pdfFileName,
  });

  const response = {
    ok: true,
    status: verification.passed ? 'DRAFT_READY_VERIFIED' : 'DRAFT_READY_WITH_WARNINGS',
    jobNumber: finalJobNumber,
    customer: finalCustomer,
    address: finalAddress,
    cityStateZip: finalCityStateZip,
    projectManager: projectManager,
    targetTab: targetTabName,
    coNumber: coNumber,
    reusedExistingWorkbook: !createdNewCopy,
    priorTabsFound: existingInfo ? existingInfo.usedTabs : [],
    verificationPassed: verification.passed,
    discrepancies: verification.discrepancies,
    reviewNotes: reviewNotes,
    customerContact: {
      phone: dbJob ? dbJob.customerPhone : '',
      email: dbJob ? dbJob.customerEmail : '',
      secondaryEmail: dbJob ? dbJob.secondaryEmail : '',
    },
    financialSummary: {
      originalContractSum: verification.originalContractSum,
      priorAuthorizedChanges: verification.priorAuthorizedChanges,
      contractSumPriorToChange: verification.contractSumPriorToChange,
      thisChangeOrderAmount: verification.thisChangeOrderAmount,
      newContractSum: verification.newContractSum,
      lineItems: cleanItems,
      insuranceRelated: insuranceRelated,
    },
    links: {
      jobWorkbookGoogleSheet: targetFile.getUrl(),
      draftPdfGoogleDrive: pdfFile.getUrl(),
    },
    pdfFileId: pdfFile.getId(),
    pdfFileName: pdfFileName,
  };

  const requestedEmailMode = String(payload.emailMode || '').toLowerCase().trim();
  if (requestedEmailMode === 'send' || requestedEmailMode === 'draft' || payload.emailTo) {
    response.emailResult = emailChangeOrder_({
      jobNumber: finalJobNumber,
      coNumber: coNumber,
      pdfFileId: pdfFile.getId(),
      to: payload.emailTo || 'client',
      cc: payload.emailCc || '',
      bcc: payload.emailBcc || '',
      ccDash: Boolean(payload.ccDash),
      mode: requestedEmailMode === 'draft' ? 'draft' : 'send',
      subject: payload.emailSubject || '',
      customMessage: payload.emailNote || payload.customMessage || '',
    });
  }

  return response;
}

function emailChangeOrder_(rawPayload) {
  const payload = parsePayload_(rawPayload);
  const lastCtx = getLastGeneratedContext_();

  const mode = String(payload.mode || 'send').toLowerCase().trim() === 'draft' ? 'draft' : 'send';
  const lookupKey = String(
    payload.jobNumber || payload.customer || payload.query || (lastCtx ? lastCtx.jobNumber : '')
  ).trim();

  let dbJob = null;
  if (lookupKey) {
    const resolved = resolveSingleJob_(lookupKey);
    if (resolved.errorResponse) return resolved.errorResponse;
    dbJob = resolved.dbJob;
  }

  const jobNumber = String(payload.jobNumber || (dbJob ? dbJob.jobNumber : '') || (lastCtx ? lastCtx.jobNumber : '')).trim();
  const customer = String(payload.customer || (dbJob ? dbJob.customer : '') || (lastCtx ? lastCtx.customer : '')).trim();
  const address = dbJob ? dbJob.address : '';

  const requestedCo =
    payload.coNumber !== undefined && payload.coNumber !== null && payload.coNumber !== ''
      ? Number(payload.coNumber)
      : null;

  let pdfFile = null;
  if (payload.pdfFileId) {
    try { pdfFile = DriveApp.getFileById(String(payload.pdfFileId).trim()); } catch (e) { pdfFile = null; }
  }

  if (!pdfFile && dbJob && dbJob.existingPdfs && dbJob.existingPdfs.length > 0) {
    if (requestedCo && Number.isInteger(requestedCo)) {
      const coTag = ('co-0' + requestedCo).toLowerCase();
      const matched = dbJob.existingPdfs.find(function (f) {
        return f.name.toLowerCase().indexOf(coTag) !== -1;
      });
      if (matched) pdfFile = DriveApp.getFileById(matched.fileId);
    } else {
      pdfFile = DriveApp.getFileById(dbJob.existingPdfs[0].fileId);
    }
  }

  if (!pdfFile && lastCtx && lastCtx.pdfFileId && (!jobNumber || normalizeText_(lastCtx.jobNumber) === normalizeText_(jobNumber))) {
    try { pdfFile = DriveApp.getFileById(lastCtx.pdfFileId); } catch (e) { pdfFile = null; }
  }

  if (!pdfFile) {
    return {
      ok: false,
      error:
        'Could not find a generated Change Order PDF for "' +
        (jobNumber || customer || 'this job') +
        '"' +
        (requestedCo ? ' (CO-0' + requestedCo + ')' : '') +
        '. Generate the change order first, then send it.',
    };
  }

  const pdfName = pdfFile.getName();
  const coMatch = pdfName.match(/CO-0?(\d)/i);
  const targetTab = coMatch ? 'CO-0' + coMatch[1] : (requestedCo ? 'CO-0' + requestedCo : 'Change Order');
  const coNumForLookup = coMatch ? Number(coMatch[1]) : requestedCo;

  let coSummary = null;
  if (dbJob && dbJob.existingJobWorkbooks && dbJob.existingJobWorkbooks.length > 0 && coNumForLookup) {
    try { coSummary = readCoTabSummary_(dbJob.existingJobWorkbooks[0].fileId, coNumForLookup); } catch (e) { coSummary = null; }
  }

  const includeSecondary = payload.includeSecondaryEmail !== false;
  const toInput = payload.to !== undefined && payload.to !== null && String(payload.to).trim() !== '' ? payload.to : 'client';
  const toList = resolveRecipientList_(toInput, dbJob, includeSecondary);
  const ccList = resolveRecipientList_(payload.cc, dbJob, false);
  const bccList = resolveRecipientList_(payload.bcc, dbJob, false);

  if (payload.ccDash === true && ccList.indexOf(CONFIG.DASH_EMAIL) === -1 && toList.indexOf(CONFIG.DASH_EMAIL) === -1) {
    ccList.push(CONFIG.DASH_EMAIL);
  }

  if (toList.length === 0) {
    return {
      ok: false,
      error: 'No recipient email address found for "' + (customer || jobNumber) + '" (Customer Email in Open Jobs is blank). Provide an email address to send to.',
    };
  }

  const defaultSubject = (jobNumber ? jobNumber + ': ' : '') + 'Change Order ' + targetTab + (customer ? ' - ' + customer : '');
  const subject = String(payload.subject || '').trim() || defaultSubject;
  const greetingName = formatFriendlyCustomerName_(customer);
  const customNote = String(payload.customMessage || payload.note || '').trim();

  const bodyLines = [
    'Hello' + (greetingName ? ' ' + greetingName : '') + ',',
    '',
    'Please find attached Change Order ' + targetTab + ' for ' + (address ? address : 'your project') + (jobNumber ? ' (Job #' + jobNumber + ')' : '') + '.',
  ];

  if (customNote) bodyLines.push('', customNote);

  if (coSummary) {
    bodyLines.push(
      '',
      'Change Order Summary:',
      '- Change Order (' + targetTab + '): ' + formatSignedCurrency_(coSummary.thisChangeOrderAmount),
      '- New Contract Total: ' + formatSignedCurrency_(coSummary.newContractSum)
    );
    if (coSummary.insuranceRelated === false) {
      bodyLines.push(
        '',
        'Please note: As a non-insurance change order, approval signature and payment in full for the change order amount are required prior to starting the additional work.'
      );
    }
  }

  bodyLines.push(
    '',
    'Please review, sign, and return at your earliest convenience, or reply directly to this email with any questions.',
    '',
    'Thank you,',
    CONFIG.OFFICE_SIGNATURE
  );

  const plainBody = bodyLines.join('\n');
  const mailOptions = {
    attachments: [pdfFile.getAs(MimeType.PDF)],
    name: CONFIG.COMPANY_NAME,
  };
  if (ccList.length > 0) mailOptions.cc = ccList.join(', ');
  if (bccList.length > 0) mailOptions.bcc = bccList.join(', ');

  if (mode === 'draft') {
    const draft = GmailApp.createDraft(toList.join(', '), subject, plainBody, mailOptions);
    return {
      ok: true,
      mode: 'draft',
      status: 'GMAIL_DRAFT_CREATED',
      draftId: draft.getId(),
      to: toList,
      cc: ccList,
      bcc: bccList,
      subject: subject,
      attachedPdfName: pdfName,
      attachedPdfUrl: pdfFile.getUrl(),
      gmailDraftsUrl: 'https://mail.google.com/mail/u/0/#drafts',
    };
  }

  GmailApp.sendEmail(toList.join(', '), subject, plainBody, mailOptions);
  return {
    ok: true,
    mode: 'send',
    status: 'EMAIL_SENT',
    to: toList,
    cc: ccList,
    bcc: bccList,
    subject: subject,
    attachedPdfName: pdfName,
    attachedPdfUrl: pdfFile.getUrl(),
  };
}

function updateMasterInfo_(rawPayload) {
  const payload = parsePayload_(rawPayload);
  const lastCtx = getLastGeneratedContext_();
  const lookupKey = String(
    payload.jobNumber || payload.customer || payload.query || (lastCtx ? lastCtx.jobNumber : '')
  ).trim();

  const resolved = resolveSingleJob_(lookupKey);
  if (resolved.errorResponse) return resolved.errorResponse;
  const dbJob = resolved.dbJob;

  let workbookId = String(payload.existingWorkbookId || '').trim();
  if (!workbookId && dbJob && dbJob.existingJobWorkbooks && dbJob.existingJobWorkbooks.length > 0) {
    workbookId = dbJob.existingJobWorkbooks[0].fileId;
  }
  if (!workbookId && lastCtx && lastCtx.spreadsheetId) {
    workbookId = lastCtx.spreadsheetId;
  }

  if (!workbookId) {
    return { ok: false, error: 'No existing Change Order workbook found for "' + lookupKey + '". Generate CO-01 first.' };
  }
  if (workbookId === CONFIG.TEMPLATE_SPREADSHEET_ID || workbookId === CONFIG.OPEN_JOBS_SPREADSHEET_ID) {
    throw new Error('SAFETY BLOCK: Refusing to modify the original template or Open Jobs spreadsheet.');
  }

  const targetFile = DriveApp.getFileById(workbookId);
  const ss = SpreadsheetApp.openById(workbookId);
  const masterSheet = ss.getSheetByName('Master Project & CO Log');
  if (!masterSheet) throw new Error('Tab "Master Project & CO Log" not found.');

  const updatesApplied = [];
  if (payload.projectManager !== undefined && String(payload.projectManager).trim() !== '') {
    masterSheet.getRange('B7').setValue(String(payload.projectManager).trim());
    updatesApplied.push('Project Manager (B7) -> ' + String(payload.projectManager).trim());
  }
  if (
    payload.originalContractSum !== undefined &&
    payload.originalContractSum !== null &&
    payload.originalContractSum !== '' &&
    isFinite(Number(payload.originalContractSum))
  ) {
    const amt = Math.round(Number(payload.originalContractSum) * 100) / 100;
    masterSheet.getRange('B9').setValue(amt);
    updatesApplied.push('Original Contract Sum (B9) -> $' + formatMoneyNumber_(amt));
  }

  if (updatesApplied.length === 0) {
    return { ok: false, error: 'Provide projectManager and/or originalContractSum to update.' };
  }

  SpreadsheetApp.flush();

  const info = inspectExistingWorkbook_(workbookId);
  let coNumber =
    payload.coNumber !== undefined && payload.coNumber !== null && payload.coNumber !== ''
      ? Number(payload.coNumber)
      : (info.usedTabs.length > 0 ? info.usedTabs[info.usedTabs.length - 1].coNumber : 1);

  const targetTabName = 'CO-0' + coNumber;
  const coSheet = ss.getSheetByName(targetTabName);
  if (!coSheet) throw new Error('Tab "' + targetTabName + '" not found.');

  const savedMaster = info.savedMaster || {};
  const jobNumber = savedMaster.jobNumber || (dbJob ? dbJob.jobNumber : '');
  const customer = savedMaster.customer || (dbJob ? dbJob.customer : '');
  const safeLabel = (jobNumber + ' - ' + customer).replace(/[\\/:*?"<>|]/g, '').trim();

  const masterValues = masterSheet.getRange('A4:E19').getValues();
  const coValues = coSheet.getRange('A1:F45').getValues();
  const currentTabInfo = info.usedTabs.find(function (t) { return t.coNumber === coNumber; });
  const expectedCoTotal = currentTabInfo ? currentTabInfo.total : 0;
  const verifiedOriginal = savedMaster.originalContractSum !== null ? savedMaster.originalContractSum : 0;

  const verification = verifyWorkbookMath_(
    masterValues,
    coValues,
    coNumber,
    targetTabName,
    verifiedOriginal,
    expectedCoTotal
  );

  const destFolder = DriveApp.getFolderById(CONFIG.OUTPUT_FOLDER_ID);
  const pdfFileName = 'DRAFT - ' + targetTabName + ' - ' + safeLabel + '.pdf';
  const pdfFile = exportCoTabToPdf_(workbookId, coSheet.getSheetId(), pdfFileName, destFolder);

  saveLastGeneratedContext_({
    jobNumber: jobNumber,
    customer: customer,
    coNumber: coNumber,
    targetTab: targetTabName,
    spreadsheetId: workbookId,
    pdfFileId: pdfFile.getId(),
    pdfFileName: pdfFileName,
  });

  return {
    ok: true,
    status: verification.passed ? 'UPDATED_AND_REEXPORTED' : 'UPDATED_WITH_WARNINGS',
    jobNumber: jobNumber,
    customer: customer,
    targetTab: targetTabName,
    updatesApplied: updatesApplied,
    verificationPassed: verification.passed,
    discrepancies: verification.discrepancies,
    financialSummary: {
      originalContractSum: verification.originalContractSum,
      priorAuthorizedChanges: verification.priorAuthorizedChanges,
      contractSumPriorToChange: verification.contractSumPriorToChange,
      thisChangeOrderAmount: verification.thisChangeOrderAmount,
      newContractSum: verification.newContractSum,
    },
    links: {
      jobWorkbookGoogleSheet: targetFile.getUrl(),
      draftPdfGoogleDrive: pdfFile.getUrl(),
    },
    pdfFileId: pdfFile.getId(),
    pdfFileName: pdfFileName,
  };
}

// ==============================================================================
// HELPERS
// ==============================================================================

function parsePayload_(rawPayload) {
  if (rawPayload === null || rawPayload === undefined || rawPayload === '') return {};
  let payload = rawPayload;
  if (typeof payload === 'string') {
    const trimmed = payload.trim();
    if (!trimmed) return {};
    payload = JSON.parse(trimmed);
  }
  if (payload && typeof payload.payload_json === 'string') {
    payload = JSON.parse(payload.payload_json);
  }
  if (!payload || typeof payload !== 'object') {
    throw new Error('Missing or invalid payload.');
  }
  return payload;
}

function resolveSingleJob_(lookupKey) {
  if (!lookupKey) return { dbJob: null };
  const lookupRes = lookupOpenJob_(lookupKey);
  if (lookupRes.ok && lookupRes.matches && lookupRes.matches.length > 0) {
    const exactMatch = lookupRes.matches.find(function (m) {
      return normalizeText_(m.jobNumber) === normalizeText_(lookupKey);
    });
    const dbJob = exactMatch || (lookupRes.matches.length === 1 ? lookupRes.matches[0] : null);
    if (!dbJob && lookupRes.matches.length > 1) {
      return {
        errorResponse: {
          ok: false,
          needsDisambiguation: true,
          error: 'Multiple jobs matched "' + lookupKey + '". Specify the exact Job Number.',
          matches: lookupRes.matches.map(function (m) {
            return { jobNumber: m.jobNumber, customer: m.customer, address: m.address };
          }),
        },
      };
    }
    return { dbJob: dbJob };
  }
  return { dbJob: null };
}

function exportCoTabToPdf_(spreadsheetId, sheetGid, pdfFileName, destFolder) {
  const pdfUrl =
    'https://docs.google.com/spreadsheets/d/' +
    spreadsheetId +
    '/export?format=pdf' +
    '&gid=' +
    sheetGid +
    '&size=letter&portrait=true&fitw=true&gridlines=false&printtitle=false&sheetnames=false&fzr=false';

  const pdfResponse = UrlFetchApp.fetch(pdfUrl, {
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    muteHttpExceptions: true,
  });

  if (pdfResponse.getResponseCode() !== 200) {
    throw new Error('PDF export failed with HTTP ' + pdfResponse.getResponseCode() + '.');
  }

  const pdfBlob = pdfResponse.getBlob().setName(pdfFileName);
  return destFolder.createFile(pdfBlob);
}

function resolveRecipientList_(input, dbJob, includeSecondary) {
  if (!input) return [];
  const rawTokens = Array.isArray(input)
    ? input
    : String(input).split(/[,;]+/).map(function (x) { return x.trim(); }).filter(Boolean);

  const resolved = [];
  function pushUnique(addr) {
    const clean = String(addr || '').trim();
    if (clean && clean.indexOf('@') !== -1 && resolved.indexOf(clean) === -1) {
      resolved.push(clean);
    }
  }

  for (let i = 0; i < rawTokens.length; i++) {
    const tok = String(rawTokens[i] || '').trim();
    if (!tok) continue;
    const lower = tok.toLowerCase();

    if (tok.indexOf('@') !== -1) {
      pushUnique(tok);
    } else if (lower === 'client' || lower === 'customer' || lower === 'homeowner' || lower === 'owner' || lower === 'insured') {
      if (dbJob && dbJob.customerEmail) pushUnique(dbJob.customerEmail);
      if (includeSecondary && dbJob && dbJob.secondaryEmail) pushUnique(dbJob.secondaryEmail);
    } else if (lower === 'pm' || lower === 'project manager' || lower === 'foreperson') {
      const pmName = dbJob ? (dbJob.foreperson || dbJob.estimator || '') : '';
      const pmEmail = CONFIG.TEAM_EMAILS[pmName.toLowerCase()];
      if (pmEmail) pushUnique(pmEmail);
    } else if (lower === 'estimator') {
      const estName = dbJob ? (dbJob.estimator || '') : '';
      const estEmail = CONFIG.TEAM_EMAILS[estName.toLowerCase()];
      if (estEmail) pushUnique(estEmail);
    } else if (CONFIG.TEAM_EMAILS[lower]) {
      pushUnique(CONFIG.TEAM_EMAILS[lower]);
    }
  }

  return resolved;
}

function readCoTabSummary_(spreadsheetId, coNumber) {
  const ss = SpreadsheetApp.openById(spreadsheetId);
  const coSheet = ss.getSheetByName('CO-0' + coNumber);
  if (!coSheet) return null;
  const coValues = coSheet.getRange('A1:F45').getValues();
  const insuranceVal = coValues[9] ? coValues[9][5] : null;

  function findAmt(needle) {
    const lower = needle.toLowerCase();
    for (let r = 30; r < coValues.length; r++) {
      const row = coValues[r] || [];
      if (row.join(' ').toLowerCase().indexOf(lower) !== -1) {
        for (let c = row.length - 1; c >= 0; c--) {
          if (row[c] !== '' && row[c] !== null && row[c] !== undefined) {
            const n = toNumberOrNull_(row[c]);
            if (n !== null) return n;
          }
        }
        return 0;
      }
    }
    return null;
  }

  return {
    insuranceRelated: insuranceVal === true || String(insuranceVal).toUpperCase() === 'TRUE',
    thisChangeOrderAmount: findAmt('by this change order in the amount of'),
    newContractSum: findAmt('new contract sum including this change order'),
  };
}

function saveLastGeneratedContext_(ctx) {
  try {
    PropertiesService.getScriptProperties().setProperty('LAST_GENERATED_CO', JSON.stringify(ctx));
  } catch (e) {}
}

function getLastGeneratedContext_() {
  try {
    const raw = PropertiesService.getScriptProperties().getProperty('LAST_GENERATED_CO');
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

function listExistingDriveFiles_(mimeType) {
  const files = [];
  try {
    const folder = DriveApp.getFolderById(CONFIG.OUTPUT_FOLDER_ID);
    const fileIter = folder.getFilesByType(mimeType);
    while (fileIter.hasNext()) {
      const f = fileIter.next();
      const fid = f.getId();
      if (fid === CONFIG.TEMPLATE_SPREADSHEET_ID || fid === CONFIG.OPEN_JOBS_SPREADSHEET_ID) continue;
      files.push({
        fileId: fid,
        name: f.getName(),
        webViewLink: f.getUrl(),
        modifiedTime: f.getLastUpdated().toISOString(),
      });
    }
    files.sort(function (a, b) {
      return b.modifiedTime.localeCompare(a.modifiedTime);
    });
  } catch (err) {}
  return files;
}

function formatDateCell_(val) {
  if (!val) return '';
  if (val instanceof Date) {
    return Utilities.formatDate(val, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }
  return String(val).trim();
}

function buildJobRecord_(r, rowNumber, colMap, existingDriveWorkbooks, existingDrivePdfs) {
  const jobNumber = String(cellVal_(r, colMap.jobNumber) || '').trim();
  const customer = String(cellVal_(r, colMap.customer) || '').trim();
  const customerPhone = String(cellVal_(r, colMap.customerPhone) || '').trim();
  const customerEmail = String(cellVal_(r, colMap.customerEmail) || '').trim();
  const secondaryEmail = String(cellVal_(r, colMap.secondaryEmail) || '').trim();
  const address = String(cellVal_(r, colMap.address) || '').trim();
  const city = String(cellVal_(r, colMap.city) || '').trim();
  const state = String(cellVal_(r, colMap.state) || '').trim();
  const zip = String(cellVal_(r, colMap.zip) || '').trim();
  const cityStateZip = (city + (state ? ', ' + state : '') + (zip ? ', ' + zip : '')).replace(/^,\s*/, '');
  const jobNorm = normalizeText_(jobNumber);
  const custNorm = normalizeText_(customer);

  function matchFiles(fileList) {
    return (fileList || []).filter(function (f) {
      const fname = normalizeText_(f.name);
      return (jobNorm && fname.indexOf(jobNorm) !== -1) || (custNorm && fname.indexOf(custNorm) !== -1);
    });
  }

  const rec = {
    rowNumber: rowNumber,
    jobNumber: jobNumber,
    customer: customer,
    customerPhone: customerPhone,
    customerEmail: customerEmail,
    secondaryEmail: secondaryEmail,
    address: address,
    cityStateZip: cityStateZip,
    estimator: String(cellVal_(r, colMap.estimator) || '').trim(),
    foreperson: String(cellVal_(r, colMap.foreperson) || '').trim(),
    supervisor: String(cellVal_(r, colMap.supervisor) || '').trim(),
    dateOfWorkAuthorization: formatDateCell_(cellVal_(r, colMap.dateOfWorkAuth)),
    dateStarted: formatDateCell_(cellVal_(r, colMap.dateStarted)),
    estimateAmount_UNVERIFIED: toNumberOrNull_(cellVal_(r, colMap.estimateAmount)),
    existingJobWorkbooks: matchFiles(existingDriveWorkbooks),
    existingPdfs: matchFiles(existingDrivePdfs),
  };

  const rawStatus = String(cellVal_(r, colMap.status) || '').trim();
  const rawInvStatus = String(cellVal_(r, colMap.invoiceStatus) || '').trim();
  if (rawStatus) rec.status = rawStatus;
  if (rawInvStatus) rec.invoiceStatus = rawInvStatus;

  return rec;
}

function inspectExistingWorkbook_(spreadsheetId) {
  const ss = SpreadsheetApp.openById(spreadsheetId);
  const masterSheet = ss.getSheetByName('Master Project & CO Log');
  let savedMaster = null;
  if (masterSheet) {
    const b4b9 = masterSheet.getRange('B4:B9').getValues();
    savedMaster = {
      customer: String(b4b9[0][0] || '').trim(),
      address: String(b4b9[1][0] || '').trim(),
      cityStateZip: String(b4b9[2][0] || '').trim(),
      projectManager: String(b4b9[3][0] || '').trim(),
      jobNumber: String(b4b9[4][0] || '').trim(),
      originalContractSum: b4b9[5][0] !== '' && b4b9[5][0] !== null ? toNumberOrNull_(b4b9[5][0]) : null,
    };
  }

  const usedTabs = [];
  let nextAvailableCoNumber = null;

  for (let n = 1; n <= 5; n++) {
    const tabName = 'CO-0' + n;
    const tab = ss.getSheetByName(tabName);
    if (!tab) continue;

    const scopeVals = tab.getRange('A14:A30').getValues();
    const amtVals = tab.getRange('F14:F30').getValues();
    let hasContent = false;
    let tabTotal = 0;

    for (let r = 0; r < 17; r++) {
      const desc = String(scopeVals[r][0] || '').trim();
      const rawAmt = amtVals[r][0];
      const numAmt = rawAmt !== '' && rawAmt !== null && rawAmt !== undefined ? toNumberOrNull_(rawAmt) : null;
      if (desc !== '' || (numAmt !== null && numAmt !== 0)) hasContent = true;
      if (numAmt !== null) tabTotal += numAmt;
    }

    if (hasContent) {
      usedTabs.push({ coNumber: n, tabName: tabName, total: Math.round(tabTotal * 100) / 100 });
    } else if (nextAvailableCoNumber === null) {
      nextAvailableCoNumber = n;
    }
  }

  return {
    spreadsheetId: spreadsheetId,
    usedTabs: usedTabs,
    usedCount: usedTabs.length,
    nextAvailableCoNumber: nextAvailableCoNumber,
    savedMaster: savedMaster,
  };
}

function verifyWorkbookMath_(masterValues, coValues, coNumber, targetTabName, verifiedOriginal, expectedCoTotal) {
  const errorTokens = ['#REF!', '#VALUE!', '#NAME?', '#DIV/0!', '#N/A', '#ERROR!', '#NUM!'];
  const discrepancies = [];

  function scanErrors(sheetName, grid, rowOffset) {
    for (let r = 0; r < grid.length; r++) {
      for (let c = 0; c < grid[r].length; c++) {
        const s = String(grid[r][c] === null || grid[r][c] === undefined ? '' : grid[r][c]);
        for (let k = 0; k < errorTokens.length; k++) {
          if (s.indexOf(errorTokens[k]) !== -1) {
            discrepancies.push(sheetName + '!R' + (r + rowOffset) + 'C' + (c + 1) + ': ' + s);
            break;
          }
        }
      }
    }
  }

  scanErrors('Master Project & CO Log', masterValues, 4);
  scanErrors(targetTabName, coValues, 1);

  const masterB9 = toNumberOrNull_(masterValues[5] ? masterValues[5][1] : null);
  const masterLogRow = masterValues[9 + (coNumber - 1)] || [];
  const masterLogCoAmount = toNumberOrNull_(masterLogRow[3]);
  const masterLogRunningTotal = toNumberOrNull_(masterLogRow[4]);

  let readBackLineSum = 0;
  for (let r = 13; r <= 29; r++) {
    const val = toNumberOrNull_(coValues[r] ? coValues[r][5] : null);
    if (val !== null) readBackLineSum += val;
  }
  readBackLineSum = Math.round(readBackLineSum * 100) / 100;

  function findSummaryAmount(needle) {
    const targetLower = needle.toLowerCase();
    for (let r = 30; r < coValues.length; r++) {
      const row = coValues[r] || [];
      if (row.join(' ').toLowerCase().indexOf(targetLower) !== -1) {
        for (let c = row.length - 1; c >= 0; c--) {
          if (row[c] !== '' && row[c] !== null && row[c] !== undefined) {
            const n = toNumberOrNull_(row[c]);
            if (n !== null) return n;
          }
        }
        return 0;
      }
    }
    return null;
  }

  const coOriginal = findSummaryAmount('original contract sum was');
  const coPriorChanges = findSummaryAmount('net changes by previous authorized');
  const coPriorTotal = findSummaryAmount('contract sum prior to this change');
  const coThisAmount = findSummaryAmount('by this change order in the amount of');
  const coNewTotal = findSummaryAmount('new contract sum including this change order');

  function approxEq(a, b) {
    return a !== null && b !== null && Math.abs(a - b) <= 0.01;
  }

  if (!approxEq(masterB9, verifiedOriginal)) discrepancies.push('Master B9 (' + masterB9 + ') != Original Contract Sum (' + verifiedOriginal + ').');
  if (!approxEq(readBackLineSum, expectedCoTotal)) discrepancies.push('Line-item sum F14:F30 (' + readBackLineSum + ') != expected total (' + expectedCoTotal + ').');
  if (coThisAmount !== null && !approxEq(coThisAmount, expectedCoTotal)) discrepancies.push(targetTabName + ' CO amount (' + coThisAmount + ') != line-item sum (' + expectedCoTotal + ').');
  if (coOriginal !== null && !approxEq(coOriginal, verifiedOriginal)) discrepancies.push(targetTabName + ' Original Contract Sum (' + coOriginal + ') != Master B9 (' + verifiedOriginal + ').');
  if (coOriginal !== null && coPriorChanges !== null && coPriorTotal !== null) {
    const expectedPrior = Math.round((coOriginal + coPriorChanges) * 100) / 100;
    if (!approxEq(coPriorTotal, expectedPrior)) discrepancies.push('Prior contract sum (' + coPriorTotal + ') != Original (' + coOriginal + ') + Prior Changes (' + coPriorChanges + ').');
  }
  if (coPriorTotal !== null && coThisAmount !== null && coNewTotal !== null) {
    const expectedNew = Math.round((coPriorTotal + coThisAmount) * 100) / 100;
    if (!approxEq(coNewTotal, expectedNew)) discrepancies.push('New contract sum (' + coNewTotal + ') != Prior sum (' + coPriorTotal + ') + This CO (' + coThisAmount + ').');
  }
  if (masterLogCoAmount !== null && !approxEq(masterLogCoAmount, expectedCoTotal)) discrepancies.push('Master CO Log amount for ' + targetTabName + ' (' + masterLogCoAmount + ') != CO total (' + expectedCoTotal + ').');
  if (masterLogRunningTotal !== null && coNewTotal !== null && !approxEq(masterLogRunningTotal, coNewTotal)) discrepancies.push('Master CO Log running total (' + masterLogRunningTotal + ') != ' + targetTabName + ' New Contract Sum (' + coNewTotal + ').');

  return {
    passed: discrepancies.length === 0,
    discrepancies: discrepancies,
    originalContractSum: coOriginal !== null ? coOriginal : masterB9,
    priorAuthorizedChanges: coPriorChanges !== null ? coPriorChanges : 0,
    contractSumPriorToChange: coPriorTotal,
    thisChangeOrderAmount: coThisAmount !== null ? coThisAmount : readBackLineSum,
    newContractSum: coNewTotal !== null ? coNewTotal : masterLogRunningTotal,
  };
}

function isPlaceholderName_(s) {
  const v = String(s || '').trim().toUpperCase();
  return !v || v.indexOf('DETERMINED TO BE') !== -1 || v === 'TBD' || v === 'N/A' || v === 'NONE';
}

function formatFriendlyCustomerName_(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (s.indexOf(',') !== -1) {
    const parts = s.split(',').map(function (p) { return p.trim(); }).filter(Boolean);
    if (parts.length === 2) return parts[1] + ' ' + parts[0];
  }
  return s;
}

function formatMoneyNumber_(n) {
  return Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatSignedCurrency_(n) {
  if (n === null || n === undefined || !isFinite(Number(n))) return '$0.00';
  const v = Number(n);
  return (v < 0 ? '-$' : '$') + formatMoneyNumber_(Math.abs(v));
}

function normalizeText_(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').replace(/\s+/g, ' ').trim();
}

function toNumberOrNull_(v) {
  if (typeof v === 'number' && isFinite(v)) return v;
  if (v === '-' || v === '' || v === null || v === undefined) return 0;
  const cleaned = Number(String(v).replace(/[^0-9.-]/g, ''));
  return isFinite(cleaned) ? cleaned : null;
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// ==============================================================================
// ESTIMATING & SUPPLEMENT ENGINE (FULL IMPLEMENTATION — ZERO STUBS)
// ==============================================================================

const EstimatingEngine = {
  handle: function (action, rawPayload) {
    const payload = rawPayload ? parsePayload_(rawPayload) : {};
    switch (action) {
      case 'setup':
        return this.setup_(payload);
      case 'list_xactimate_files':
        return this.listXactimateFiles_(payload);
      case 'parse_xactimate_estimate':
        return this.parseXactimateEstimate_(payload);
      case 'audit_and_compare_estimates':
        return this.auditAndCompareEstimates_(payload);
      case 'generate_supplement_report':
        return this.generateSupplementReport_(payload);
      case 'email_supplement_pdf':
        return this.emailSupplementPdf_(payload);
      default:
        return { ok: false, error: 'Unsupported estimating action: "' + action + '".' };
    }
  },

  /**
   * Auto-creates or verifies `Xactimate Estimates` and `Supplement Reports` subfolders
   * and a `Supplement & Audit Tracker` Google Sheet inside CONFIG.OUTPUT_FOLDER_ID.
   */
  ensureWorkspace_: function (overrideFolderId) {
    const props = PropertiesService.getScriptProperties();
    const rootId = String(overrideFolderId || CONFIG.OUTPUT_FOLDER_ID).trim();
    const rootFolder = DriveApp.getFolderById(rootId);

    function getOrCreateSubfolder(propKey, folderName) {
      const savedId = props.getProperty(propKey);
      if (savedId) {
        try {
          const f = DriveApp.getFolderById(savedId);
          if (!f.isTrashed()) return f;
        } catch (_) {}
      }
      const existing = rootFolder.getFoldersByName(folderName);
      const folder = existing.hasNext() ? existing.next() : rootFolder.createFolder(folderName);
      props.setProperty(propKey, folder.getId());
      return folder;
    }

    const xactFolder = getOrCreateSubfolder('EST_XACTIMATE_FOLDER_ID', 'Xactimate Estimates');
    const suppFolder = getOrCreateSubfolder('EST_SUPPLEMENT_FOLDER_ID', 'Supplement Reports');

    let trackerSs = null;
    const savedTrackerId = props.getProperty('EST_TRACKER_SHEET_ID');
    if (savedTrackerId) {
      try {
        const f = DriveApp.getFileById(savedTrackerId);
        if (!f.isTrashed()) trackerSs = SpreadsheetApp.openById(savedTrackerId);
      } catch (_) {}
    }

    if (!trackerSs) {
      const existingTrackers = rootFolder.getFilesByName('Supplement & Audit Tracker');
      if (existingTrackers.hasNext()) {
        trackerSs = SpreadsheetApp.openById(existingTrackers.next().getId());
      } else {
        trackerSs = SpreadsheetApp.create('Supplement & Audit Tracker');
        const trackerFile = DriveApp.getFileById(trackerSs.getId());
        rootFolder.addFile(trackerFile);
        try { DriveApp.getRootFolder().removeFile(trackerFile); } catch (_) {}
        const sheet = trackerSs.getSheets()[0];
        sheet.setName('Supplements');
        sheet.getRange('A1:J1').setValues([[
          'Timestamp', 'Audit ID', 'Job #', 'Customer', 'Claim #',
          'Carrier RCV', 'Supplement Total', 'Items Count', 'Sheet URL', 'PDF URL'
        ]]).setFontWeight('bold').setBackground('#1a1a1a').setFontColor('#ffffff');
        sheet.setFrozenRows(1);
      }
      props.setProperty('EST_TRACKER_SHEET_ID', trackerSs.getId());
    }

    return {
      rootFolder: rootFolder,
      xactFolder: xactFolder,
      suppFolder: suppFolder,
      trackerSs: trackerSs,
    };
  },

  setup_: function (payload) {
    const ws = this.ensureWorkspace_(payload.folderId);
    return {
      ok: true,
      status: 'ESTIMATING_READY',
      rootFolder: { id: ws.rootFolder.getId(), name: ws.rootFolder.getName(), url: ws.rootFolder.getUrl() },
      xactimateFolder: { id: ws.xactFolder.getId(), name: ws.xactFolder.getName(), url: ws.xactFolder.getUrl() },
      supplementFolder: { id: ws.suppFolder.getId(), name: ws.suppFolder.getName(), url: ws.suppFolder.getUrl() },
      trackerSheet: { id: ws.trackerSs.getId(), name: ws.trackerSs.getName(), url: ws.trackerSs.getUrl() },
      note: 'Drop Xactimate PDFs, ESX, XML, CSV, or Sheets into the Xactimate Estimates folder (or root folder) to parse and audit.',
    };
  },

  /**
   * Lists Xactimate files across `Xactimate Estimates` AND `CONFIG.OUTPUT_FOLDER_ID`
   * (excluding Change Order drafts/templates).
   */
  listXactimateFiles_: function (payload) {
    const ws = this.ensureWorkspace_(payload.folderId);
    const queryFilter = normalizeText_(payload.query || payload.jobNumber || payload.customer || '');
    const limit = Math.min(Math.max(Number(payload.limit) || 50, 1), 150);

    const seen = {};
    const files = [];

    function scanFolder(folder, sourceLabel) {
      const iter = folder.getFiles();
      while (iter.hasNext()) {
        const f = iter.next();
        const fid = f.getId();
        if (seen[fid]) continue;
        if (fid === CONFIG.TEMPLATE_SPREADSHEET_ID || fid === CONFIG.OPEN_JOBS_SPREADSHEET_ID || fid === ws.trackerSs.getId()) continue;

        const name = f.getName();
        const lower = name.toLowerCase();
        // Skip Change Order draft PDFs/workbooks when scanning the shared root folder
        if (sourceLabel === 'root' && (/^draft\s*-\s*co-0?[1-5]/i.test(name) || /^co workbook/i.test(name))) continue;

        const mime = f.getMimeType();
        const isSupported =
          mime === MimeType.PDF ||
          mime === MimeType.GOOGLE_SHEETS ||
          mime === MimeType.CSV ||
          mime === 'application/xml' ||
          mime === 'text/xml' ||
          /\.(pdf|esx|xml|csv|xlsx|xls)$/i.test(lower);

        if (!isSupported) continue;
        if (queryFilter && normalizeText_(name).indexOf(queryFilter) === -1) continue;

        seen[fid] = true;
        files.push({
          fileId: fid,
          name: name,
          folder: sourceLabel,
          extension: (lower.match(/\.([a-z0-9]+)$/) || ['', mime === MimeType.GOOGLE_SHEETS ? 'gsheet' : 'file'])[1],
          mimeType: mime,
          url: f.getUrl(),
          modifiedTime: f.getLastUpdated().toISOString(),
        });
      }
    }

    scanFolder(ws.xactFolder, 'Xactimate Estimates');
    scanFolder(ws.rootFolder, 'root');

    files.sort(function (a, b) {
      return b.modifiedTime.localeCompare(a.modifiedTime);
    });

    return {
      ok: true,
      count: files.length,
      searchedFolders: [ws.xactFolder.getName(), ws.rootFolder.getName()],
      xactimateFolderUrl: ws.xactFolder.getUrl(),
      files: files.slice(0, limit),
    };
  },

  /**
   * Parses Xactimate files (.esx, .xml, .csv, Google Sheets, or .pdf) into
   * structured rooms, line items, and RCV/ACV/Tax/O&P totals.
   */
  parseXactimateEstimate_: function (payload) {
    let fileId = String(payload.fileId || '').trim();
    if (!fileId && payload.fileName) {
      const listed = this.listXactimateFiles_({ query: payload.fileName });
      if (listed.files && listed.files.length > 0) fileId = listed.files[0].fileId;
    }
    if (!fileId) {
      return { ok: false, error: 'Missing required fileId (run List Xactimate Files first).' };
    }

    const file = DriveApp.getFileById(fileId);
    const name = file.getName();
    const lower = name.toLowerCase();
    const mime = file.getMimeType();
    const estimateType = String(payload.estimateType || 'carrier').toLowerCase();

    let parsed;
    if (lower.endsWith('.esx')) {
      parsed = this.parseEsxBlob_(file.getBlob());
    } else if (lower.endsWith('.xml') || mime === 'application/xml' || mime === 'text/xml') {
      parsed = this.parseXactXmlText_(file.getBlob().getDataAsString());
    } else if (mime === MimeType.GOOGLE_SHEETS) {
      parsed = this.parseSpreadsheetEstimate_(fileId);
    } else if (lower.endsWith('.csv') || mime === MimeType.CSV) {
      parsed = this.parseCsvEstimate_(file.getBlob().getDataAsString());
    } else if (mime === MimeType.PDF || lower.endsWith('.pdf')) {
      parsed = this.parsePdfEstimate_(file);
    } else {
      return { ok: false, error: 'Unsupported file format for "' + name + '" (' + mime + '). Supported: PDF, ESX, XML, CSV, Google Sheets.' };
    }

    return {
      ok: true,
      fileId: fileId,
      fileName: name,
      fileUrl: file.getUrl(),
      estimateType: estimateType,
      jobNumber: payload.jobNumber || parsed.meta.jobNumber || '',
      claimNumber: parsed.meta.claimNumber || '',
      totals: parsed.totals,
      roomCount: parsed.rooms.length,
      rooms: parsed.rooms,
      lineItemCount: parsed.lineItems.length,
      lineItems: parsed.lineItems.slice(0, 150),
      warnings: parsed.warnings || [],
    };
  },

  parseEsxBlob_: function (blob) {
    const unzipped = Utilities.unzip(blob);
    for (let i = 0; i < unzipped.length; i++) {
      if (/xactdoc\.xml$/i.test(unzipped[i].getName())) {
        return this.parseXactXmlText_(unzipped[i].getDataAsString());
      }
    }
    throw new Error('ESX archive did not contain XACTDOC.XML.');
  },

  parseXactXmlText_: function (xmlText) {
    const doc = XmlService.parse(xmlText);
    const root = doc.getRootElement();
    const lineItems = [];
    const roomSet = {};
    const meta = { claimNumber: '', jobNumber: '' };
    let rcvSum = 0;

    function walk(el, currentRoom) {
      const tag = el.getName().toUpperCase();
      let room = currentRoom;
      if (tag === 'GROUP' || tag === 'ROOM' || tag === 'LEVEL') {
        const descAttr = el.getAttribute('desc') || el.getAttribute('name');
        if (descAttr && descAttr.getValue()) room = descAttr.getValue();
      }
      if (tag === 'ADM' || tag === 'COVERAGE_LOSS') {
        const clm = el.getAttribute('claimNumber');
        if (clm && clm.getValue()) meta.claimNumber = clm.getValue();
      }
      if (tag === 'ITEM') {
        const cat = (el.getAttribute('cat') && el.getAttribute('cat').getValue()) || '';
        const sel = (el.getAttribute('sel') && el.getAttribute('sel').getValue()) || '';
        const desc = (el.getAttribute('desc') && el.getAttribute('desc').getValue()) || '';
        const qty = toNumberOrNull_(el.getAttribute('qty') && el.getAttribute('qty').getValue()) || 0;
        const unit = (el.getAttribute('unit') && el.getAttribute('unit').getValue()) || 'EA';
        const unitPrice = toNumberOrNull_(el.getAttribute('unitPrice') && el.getAttribute('unitPrice').getValue()) || 0;
        const total = toNumberOrNull_(el.getAttribute('rcv') && el.getAttribute('rcv').getValue()) || Math.round(qty * unitPrice * 100) / 100;
        if (desc || sel) {
          roomSet[room || 'General'] = true;
          rcvSum += total;
          lineItems.push({
            room: room || 'General',
            selector: (cat + ' ' + sel).trim(),
            description: desc,
            quantity: qty,
            unit: unit,
            unitPrice: unitPrice,
            total: Math.round(total * 100) / 100,
          });
        }
      }
      const children = el.getChildren();
      for (let i = 0; i < children.length; i++) walk(children[i], room);
    }

    walk(root, 'General');
    return {
      meta: meta,
      rooms: Object.keys(roomSet),
      lineItems: lineItems,
      totals: {
        lineItemSubtotal: Math.round(rcvSum * 100) / 100,
        rcv: Math.round(rcvSum * 100) / 100,
        acv: null,
        tax: null,
        op: null,
      },
      warnings: [],
    };
  },

  parseSpreadsheetEstimate_: function (spreadsheetId) {
    const ss = SpreadsheetApp.openById(spreadsheetId);
    const sheet = ss.getSheets()[0];
    const rows = sheet.getDataRange().getValues();
    return this.parseTabularRows_(rows);
  },

  parseCsvEstimate_: function (csvText) {
    const rows = Utilities.parseCsv(csvText);
    return this.parseTabularRows_(rows);
  },

  parseTabularRows_: function (rows) {
    if (!rows || rows.length < 2) {
      return { meta: {}, rooms: [], lineItems: [], totals: { rcv: 0 }, warnings: ['No line items found in table.'] };
    }
    const headers = rows[0].map(function (h) { return String(h || '').toLowerCase().replace(/[^a-z0-9]/g, ''); });
    function idx(names, fb) {
      for (let i = 0; i < names.length; i++) {
        const pos = headers.indexOf(names[i]);
        if (pos !== -1) return pos;
      }
      return fb;
    }
    const iRoom = idx(['room', 'group', 'area', 'location'], -1);
    const iSel = idx(['selector', 'code', 'catsel', 'linecode'], -1);
    const iDesc = idx(['description', 'item', 'scope', 'lineitem'], 0);
    const iQty = idx(['qty', 'quantity'], 1);
    const iUnit = idx(['unit', 'uom'], 2);
    const iPrice = idx(['unitprice', 'price', 'rate'], 3);
    const iTotal = idx(['rcv', 'total', 'amount', 'linetotal'], 4);

    const lineItems = [];
    const roomSet = {};
    let totalSum = 0;

    for (let r = 1; r < rows.length; r++) {
      const row = rows[r];
      const desc = String(cellVal_(row, iDesc) || '').trim();
      if (!desc) continue;
      const room = iRoom >= 0 ? String(cellVal_(row, iRoom) || 'General').trim() : 'General';
      const qty = toNumberOrNull_(cellVal_(row, iQty)) || 1;
      const unitPrice = toNumberOrNull_(cellVal_(row, iPrice)) || 0;
      const total = toNumberOrNull_(cellVal_(row, iTotal)) || Math.round(qty * unitPrice * 100) / 100;
      roomSet[room] = true;
      totalSum += total;
      lineItems.push({
        room: room,
        selector: iSel >= 0 ? String(cellVal_(row, iSel) || '').trim() : '',
        description: desc,
        quantity: qty,
        unit: iUnit >= 0 ? String(cellVal_(row, iUnit) || 'EA').trim() : 'EA',
        unitPrice: unitPrice,
        total: Math.round(total * 100) / 100,
      });
    }

    return {
      meta: {},
      rooms: Object.keys(roomSet),
      lineItems: lineItems,
      totals: { lineItemSubtotal: Math.round(totalSum * 100) / 100, rcv: Math.round(totalSum * 100) / 100, acv: null, tax: null, op: null },
      warnings: [],
    };
  },

  parsePdfEstimate_: function (file) {
    const warnings = [];
    let rawText = '';

    // Attempt Google Drive OCR (works automatically when Drive API Advanced Service is enabled)
    if (typeof Drive !== 'undefined' && Drive.Files) {
      let tempDocId = null;
      try {
        const blob = file.getBlob();
        if (typeof Drive.Files.create === 'function') {
          const created = Drive.Files.create({ name: '_tmp_xact_ocr_' + Date.now(), mimeType: MimeType.GOOGLE_DOCS }, blob);
          tempDocId = created.id;
        } else if (typeof Drive.Files.insert === 'function') {
          const inserted = Drive.Files.insert({ title: '_tmp_xact_ocr_' + Date.now(), mimeType: MimeType.GOOGLE_DOCS }, blob, { ocr: true });
          tempDocId = inserted.id;
        }
        if (tempDocId) {
          rawText = DocumentApp.openById(tempDocId).getBody().getText();
          DriveApp.getFileById(tempDocId).setTrashed(true);
        }
      } catch (ocrErr) {
        warnings.push('Drive OCR warning: ' + (ocrErr.message || String(ocrErr)));
        if (tempDocId) { try { DriveApp.getFileById(tempDocId).setTrashed(true); } catch (_) {} }
      }
    } else {
      warnings.push('Enable the "Drive API" Advanced Service in Apps Script (+ next to Services) for full PDF line-item OCR extraction.');
    }

    const claimMatch = rawText.match(/Claim\s*(?:#|Number|No\.?)?\s*[:\-]?\s*([A-Z0-9-]{5,25})/i);
    const rcvMatch = rawText.match(/Replacement\s+Cost\s+Value\s*\$?\s*([\d,]+\.\d{2})/i);
    const acvMatch = rawText.match(/Actual\s+Cash\s+Value\s*\$?\s*([\d,]+\.\d{2})/i);
    const taxMatch = rawText.match(/Material\s+Sales\s+Tax\s*\$?\s*([\d,]+\.\d{2})/i);
    const opMatch = rawText.match(/(?:Overhead|Profit)\s*\$?\s*([\d,]+\.\d{2})/i);

    const lineItems = [];
    const lines = rawText.split(/\r?\n/);
    const lineRegex = /^\s*\d+\.\s+(.+?)\s+([\d,.]+)\s+(SF|LF|EA|SY|SQ|HR|DA|CF)\s+([\d,.]+)\s+.*?([\d,]+\.\d{2})\s*$/;
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].match(lineRegex);
      if (m) {
        lineItems.push({
          room: 'Parsed PDF',
          selector: '',
          description: m[1].trim(),
          quantity: toNumberOrNull_(m[2]) || 0,
          unit: m[3],
          unitPrice: toNumberOrNull_(m[4]) || 0,
          total: toNumberOrNull_(m[5]) || 0,
        });
      }
    }

    const sumItems = lineItems.reduce(function (s, x) { return s + x.total; }, 0);
    return {
      meta: { claimNumber: claimMatch ? claimMatch[1] : '' },
      rooms: lineItems.length ? ['Parsed PDF'] : [],
      lineItems: lineItems,
      totals: {
        lineItemSubtotal: Math.round(sumItems * 100) / 100,
        rcv: rcvMatch ? toNumberOrNull_(rcvMatch[1]) : Math.round(sumItems * 100) / 100,
        acv: acvMatch ? toNumberOrNull_(acvMatch[1]) : null,
        tax: taxMatch ? toNumberOrNull_(taxMatch[1]) : null,
        op: opMatch ? toNumberOrNull_(opMatch[1]) : null,
      },
      warnings: warnings,
    };
  },

  /**
   * Audits a carrier estimate for missed scope / O&P / common restoration omissions,
   * and compares line-by-line against a contractor estimate when provided.
   */
  auditAndCompareEstimates_: function (payload) {
    const carrierFileId = String(payload.carrierFileId || payload.fileId || '').trim();
    const contractorFileId = String(payload.contractorFileId || '').trim();
    if (!carrierFileId) {
      return { ok: false, error: 'Provide carrierFileId (or fileId) from List Xactimate Files.' };
    }

    const carrier = this.parseXactimateEstimate_({ fileId: carrierFileId, estimateType: 'carrier', jobNumber: payload.jobNumber });
    if (!carrier.ok) return carrier;

    let contractor = null;
    if (contractorFileId) {
      contractor = this.parseXactimateEstimate_({ fileId: contractorFileId, estimateType: 'contractor', jobNumber: payload.jobNumber });
      if (!contractor.ok) return contractor;
    }

    const findings = [];
    const recommendedItems = [];
    const carrierText = carrier.lineItems.map(function (i) { return (i.selector + ' ' + i.description).toLowerCase(); }).join(' | ');

    // 1. O&P check (3+ distinct trades)
    const tradesPresent = {};
    const tradeMatchers = {
      Drywall: /drywall|sheetrock|texture|dry\s/,
      Painting: /paint|prime|seal|pnt\s/,
      Flooring: /floor|carpet|lvp|vinyl|hardwood|tile|fcv|fcc|fcw/,
      Roofing: /roof|shingle|flashing|rfg\s/,
      Plumbing: /plumb|faucet|toilet|sink|plm\s/,
      Electrical: /electr|outlet|switch|fixture|ele\s/,
      Cabinetry: /cabinet|countertop|vanity|cab\s/,
      Trim: /baseboard|trim|casing|door|fnc\s/,
    };
    Object.keys(tradeMatchers).forEach(function (t) {
      if (tradeMatchers[t].test(carrierText)) tradesPresent[t] = true;
    });
    const tradeList = Object.keys(tradesPresent);
    if (tradeList.length >= 3 && (!carrier.totals.op || carrier.totals.op === 0)) {
      findings.push('O&P Omission: ' + tradeList.length + ' trades detected (' + tradeList.join(', ') + '), qualifying for 10% Overhead + 10% Profit, but O&P appears missing.');
    }

    // 2. Common restoration scope omissions
    const checks = [
      { test: /dumpster|debris|haul|dmo\s*pu/, label: 'Debris removal / dumpster haul-off', sel: 'DMO DUMP', note: 'No debris haul-off or dumpster line item found.' },
      { test: /floor\s*protect|ram\s*board|mask\s*the\s*floor/, label: 'Floor protection & masking', sel: 'PNT MASKFL', note: 'No floor protection / masking during work found.' },
      { test: /content|manipulat|move\s*out|con\s*room/, label: 'Contents manipulation (move out / reset)', sel: 'CON ROOM', note: 'No contents manipulation / reset included.' },
      { test: /final\s*clean|post\s*construct|cln\s*final/, label: 'Final post-construction cleaning', sel: 'CLN FINAL', note: 'No post-construction final cleaning line item found.' },
    ];
    checks.forEach(function (c) {
      if (carrier.lineItems.length > 0 && !c.test.test(carrierText)) {
        findings.push('Potential Omission — ' + c.label + ': ' + c.note);
      }
    });

    // 3. Side-by-side comparison if contractor estimate provided
    let varianceTotal = 0;
    if (contractor) {
      const carrierNormSet = {};
      carrier.lineItems.forEach(function (ci) {
        carrierNormSet[normalizeText_(ci.description)] = ci;
      });

      contractor.lineItems.forEach(function (item) {
        const key = normalizeText_(item.description);
        const matched = carrierNormSet[key];
        if (!matched) {
          recommendedItems.push({
            room: item.room,
            selector: item.selector,
            description: item.description,
            quantity: item.quantity,
            unit: item.unit,
            unitPrice: item.unitPrice,
            total: item.total,
            justification: 'Included in contractor scope; omitted from carrier estimate.',
          });
          varianceTotal += item.total;
        } else if (item.total - matched.total > 1) {
          const diff = Math.round((item.total - matched.total) * 100) / 100;
          recommendedItems.push({
            room: item.room,
            selector: item.selector,
            description: item.description + ' (Qty/Price Delta)',
            quantity: item.quantity,
            unit: item.unit,
            unitPrice: item.unitPrice,
            total: diff,
            justification: 'Carrier allowed $' + formatMoneyNumber_(matched.total) + ' vs contractor $' + formatMoneyNumber_(item.total) + '.',
          });
          varianceTotal += diff;
        }
      });
    }

    const auditId = 'AUD-' + Date.now().toString(36).toUpperCase();
    const auditRecord = {
      ok: true,
      auditId: auditId,
      jobNumber: payload.jobNumber || carrier.jobNumber || '',
      customer: payload.customer || '',
      claimNumber: payload.claimNumber || carrier.claimNumber || '',
      carrierFile: { fileId: carrier.fileId, name: carrier.fileName, rcv: carrier.totals.rcv },
      contractorFile: contractor ? { fileId: contractor.fileId, name: contractor.fileName, rcv: contractor.totals.rcv } : null,
      tradesDetected: tradeList,
      findings: findings,
      supplementItemCount: recommendedItems.length,
      estimatedSupplementTotal: Math.round(varianceTotal * 100) / 100,
      recommendedSupplementItems: recommendedItems.slice(0, 100),
      warnings: (carrier.warnings || []).concat(contractor ? (contractor.warnings || []) : []),
    };

    try {
      PropertiesService.getScriptProperties().setProperty('LAST_AUDIT_' + auditId, JSON.stringify(auditRecord).slice(0, 8500));
    } catch (_) {}

    return auditRecord;
  },

  /**
   * Generates a formatted Hays + Sons Supplement Report Google Sheet + Drive PDF
   * and logs it to the Supplement & Audit Tracker.
   */
  generateSupplementReport_: function (payload) {
    const ws = this.ensureWorkspace_(payload.folderId);
    let items = Array.isArray(payload.supplementItems) ? payload.supplementItems : [];
    let carrierRcv = 0;

    if (items.length === 0 && payload.auditId) {
      const saved = PropertiesService.getScriptProperties().getProperty('LAST_AUDIT_' + payload.auditId);
      if (saved) {
        const parsedAudit = JSON.parse(saved);
        items = parsedAudit.recommendedSupplementItems || [];
        carrierRcv = (parsedAudit.carrierFile && parsedAudit.carrierFile.rcv) || 0;
      }
    }

    if (items.length === 0 && payload.carrierFileId) {
      const autoAudit = this.auditAndCompareEstimates_(payload);
      if (autoAudit.ok) {
        items = autoAudit.recommendedSupplementItems || [];
        carrierRcv = (autoAudit.carrierFile && autoAudit.carrierFile.rcv) || 0;
      }
    }

    const jobNumber = String(payload.jobNumber || 'UNASSIGNED').trim();
    const customer = String(payload.customer || 'Customer').trim();
    const claimNumber = String(payload.claimNumber || '').trim();
    const safeLabel = (jobNumber + ' - ' + customer).replace(/[\\/:*?"<>|]/g, '').trim();
    const reportName = 'Supplement Report - ' + safeLabel;

    const ss = SpreadsheetApp.create(reportName);
    const ssFile = DriveApp.getFileById(ss.getId());
    ws.suppFolder.addFile(ssFile);
    try { DriveApp.getRootFolder().removeFile(ssFile); } catch (_) {}

    const sheet = ss.getSheets()[0];
    sheet.setName('Supplement Report');

    // Branded Hays + Sons Header
    sheet.getRange('A1:H1').merge()
      .setValue(CONFIG.COMPANY_NAME + ' — XACTIMATE SUPPLEMENT REPORT')
      .setBackground('#dc2626').setFontColor('#ffffff').setFontWeight('bold').setFontSize(13);
    sheet.setRowHeight(1, 32);

    sheet.getRange('A2:H5').setValues([
      ['Job Number:', jobNumber, 'Customer:', customer, 'Claim #:', claimNumber || 'N/A', 'Date:', formatDateCell_(new Date())],
      ['Carrier RCV:', carrierRcv, 'Notes:', String(payload.notes || '').slice(0, 180), '', '', '', ''],
      ['', '', '', '', '', '', '', ''],
      ['Room', 'Selector', 'Line Item Description', 'Qty', 'Unit', 'Unit Price', 'Total', 'Justification / Code Note'],
    ]);
    sheet.getRange('A5:H5').setBackground('#1a1a1a').setFontColor('#ffffff').setFontWeight('bold');
    sheet.getRange('B3').setNumberFormat('$#,##0.00');

    let supplementTotal = 0;
    if (items.length > 0) {
      const itemRows = items.map(function (it) {
        const qty = Number(it.quantity) || 1;
        const up = Number(it.unitPrice) || 0;
        const tot = isFinite(Number(it.total)) ? Number(it.total) : Math.round(qty * up * 100) / 100;
        supplementTotal += tot;
        return [
          String(it.room || 'General'),
          String(it.selector || ''),
          String(it.description || ''),
          qty,
          String(it.unit || 'EA'),
          up,
          tot,
          String(it.justification || ''),
        ];
      });
      sheet.getRange(6, 1, itemRows.length, 8).setValues(itemRows);
      sheet.getRange(6, 6, itemRows.length, 2).setNumberFormat('$#,##0.00');
    } else {
      sheet.getRange(6, 1, 1, 8).setValues([['General', '', 'Manual supplement items to be added', 1, 'EA', 0, 0, String(payload.notes || '')]]);
    }

    const totalRow = 6 + Math.max(items.length, 1);
    sheet.getRange(totalRow, 6).setValue('SUPPLEMENT TOTAL:').setFontWeight('bold');
    sheet.getRange(totalRow, 7).setFormula('=SUM(G6:G' + (totalRow - 1) + ')').setFontWeight('bold').setNumberFormat('$#,##0.00').setBackground('#fee2e2');
    sheet.autoResizeColumns(1, 8);
    SpreadsheetApp.flush();

    const pdfName = reportName + '.pdf';
    const pdfFile = exportCoTabToPdf_(ss.getId(), sheet.getSheetId(), pdfName, ws.suppFolder);

    // Log to Supplement & Audit Tracker
    try {
      const trackerSheet = ws.trackerSs.getSheets()[0];
      trackerSheet.appendRow([
        new Date(), payload.auditId || '', jobNumber, customer, claimNumber,
        carrierRcv, Math.round(supplementTotal * 100) / 100, items.length, ssFile.getUrl(), pdfFile.getUrl()
      ]);
    } catch (_) {}

    try {
      PropertiesService.getScriptProperties().setProperty('LAST_GENERATED_SUPPLEMENT', JSON.stringify({
        jobNumber: jobNumber,
        customer: customer,
        claimNumber: claimNumber,
        pdfFileId: pdfFile.getId(),
        pdfFileName: pdfName,
        sheetUrl: ssFile.getUrl(),
      }));
    } catch (_) {}

    return {
      ok: true,
      status: 'SUPPLEMENT_REPORT_READY',
      jobNumber: jobNumber,
      customer: customer,
      claimNumber: claimNumber,
      itemCount: items.length,
      supplementTotal: Math.round(supplementTotal * 100) / 100,
      pdfFileId: pdfFile.getId(),
      pdfFileName: pdfName,
      links: {
        supplementSheet: ssFile.getUrl(),
        supplementPdf: pdfFile.getUrl(),
        trackerSheet: ws.trackerSs.getUrl(),
      },
    };
  },

  /**
   * Emails or drafts a Supplement Report PDF via Gmail (defaults safely to "draft").
   */
  emailSupplementPdf_: function (payload) {
    const mode = String(payload.mode || 'draft').toLowerCase().trim() === 'send' ? 'send' : 'draft';
    let lastSupp = null;
    try {
      const raw = PropertiesService.getScriptProperties().getProperty('LAST_GENERATED_SUPPLEMENT');
      if (raw) lastSupp = JSON.parse(raw);
    } catch (_) {}

    const pdfFileId = String(payload.pdfFileId || (lastSupp ? lastSupp.pdfFileId : '')).trim();
    if (!pdfFileId) {
      return { ok: false, error: 'No Supplement PDF fileId found. Generate a Supplement Report first.' };
    }

    const pdfFile = DriveApp.getFileById(pdfFileId);
    const jobNumber = String(payload.jobNumber || (lastSupp ? lastSupp.jobNumber : '')).trim();
    const claimNumber = String(payload.claimNumber || (lastSupp ? lastSupp.claimNumber : '')).trim();
    const customer = String(payload.customer || (lastSupp ? lastSupp.customer : '')).trim();

    let dbJob = null;
    if (jobNumber || customer) {
      const resolved = resolveSingleJob_(jobNumber || customer);
      if (resolved && resolved.dbJob) dbJob = resolved.dbJob;
    }

    const toList = resolveRecipientList_(payload.to, dbJob, false);
    const ccList = resolveRecipientList_(payload.cc, dbJob, false);
    const bccList = resolveRecipientList_(payload.bcc, dbJob, false);
    if (payload.ccDash === true && ccList.indexOf(CONFIG.DASH_EMAIL) === -1) {
      ccList.push(CONFIG.DASH_EMAIL);
    }

    if (toList.length === 0) {
      return { ok: false, error: 'Provide a recipient email address (e.g. adjuster email or team shortcut) in "to".' };
    }

    const subject = String(payload.subject || '').trim() ||
      'Supplement Request' + (claimNumber ? ' | Claim #' + claimNumber : '') + (jobNumber ? ' | Job #' + jobNumber : '') + (customer ? ' - ' + customer : '');

    const bodyLines = [
      'Hello,',
      '',
      'Please find attached our Xactimate Supplement Report' +
        (claimNumber ? ' for Claim #' + claimNumber : '') +
        (customer ? ' (' + customer + ')' : '') + '.',
    ];
    if (payload.customMessage) bodyLines.push('', String(payload.customMessage).trim());
    bodyLines.push('', 'Please review and let us know if you need any supporting photos or documentation.', '', 'Thank you,', CONFIG.OFFICE_SIGNATURE);

    const mailOptions = { attachments: [pdfFile.getAs(MimeType.PDF)], name: CONFIG.COMPANY_NAME };
    if (ccList.length > 0) mailOptions.cc = ccList.join(', ');
    if (bccList.length > 0) mailOptions.bcc = bccList.join(', ');

    if (mode === 'draft') {
      const draft = GmailApp.createDraft(toList.join(', '), subject, bodyLines.join('\n'), mailOptions);
      return {
        ok: true,
        mode: 'draft',
        status: 'SUPPLEMENT_DRAFT_CREATED',
        draftId: draft.getId(),
        to: toList,
        cc: ccList,
        subject: subject,
        attachedPdfName: pdfFile.getName(),
        attachedPdfUrl: pdfFile.getUrl(),
        gmailDraftsUrl: 'https://mail.google.com/mail/u/0/#drafts',
      };
    }

    GmailApp.sendEmail(toList.join(', '), subject, bodyLines.join('\n'), mailOptions);
    return {
      ok: true,
      mode: 'send',
      status: 'SUPPLEMENT_EMAIL_SENT',
      to: toList,
      cc: ccList,
      subject: subject,
      attachedPdfName: pdfFile.getName(),
      attachedPdfUrl: pdfFile.getUrl(),
    };
  },
};