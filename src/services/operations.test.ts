import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_APPS_SCRIPT_URL,
  DEFAULT_MODEL_CHAIN,
  buildModelChain,
  runOperationsAgent,
  validateAllowedAppsScriptUrl,
} from '../../server/agentEngine';
import { formatShortModelName } from './agentClient';
import {
  buildChangeOrderPayload,
  calculateLineItemsNetTotal,
  compileAuditComparePrompt,
  compileChangeOrderPrompt,
  compileEmailSupplementPrompt,
  formatCurrency,
  normalizeAuditResult,
  normalizeChangeOrderResult,
  normalizeCoNumber,
  normalizeJobRecord,
  normalizeOpenJobsList,
  normalizeXactimateFiles,
} from './appsScriptClient';
import { extractDocumentsFromText, renderRichMarkdown } from './markdownParser';
import {
  extractConversationArtifacts,
  extractDriveFileId,
  toDrivePreviewUrl,
} from './artifactExtractor';

test('validateAllowedAppsScriptUrl allows Google Apps Script HTTPS URLs and blocks unsafe hosts', () => {
  const valid = validateAllowedAppsScriptUrl(DEFAULT_APPS_SCRIPT_URL);
  assert.equal(valid, DEFAULT_APPS_SCRIPT_URL);

  const validRedirectHost = validateAllowedAppsScriptUrl(
    'https://script.googleusercontent.com/macros/echo?user_content_key=abc'
  );
  assert.ok(validRedirectHost.startsWith('https://script.googleusercontent.com/'));

  assert.throws(() => validateAllowedAppsScriptUrl('http://script.google.com/macros/s/test/exec'));
  assert.throws(() => validateAllowedAppsScriptUrl('https://localhost:3000/api/health'));
  assert.throws(() => validateAllowedAppsScriptUrl('https://127.0.0.1/secret'));
  assert.throws(() => validateAllowedAppsScriptUrl('https://169.254.169.254/latest/meta-data/'));
  assert.throws(() => validateAllowedAppsScriptUrl('https://evil.example.com/exec'));
});

test('buildModelChain constructs deduplicated primary + fallback arrays and formatShortModelName cleans IDs', () => {
  assert.deepEqual(buildModelChain(), DEFAULT_MODEL_CHAIN);
  assert.deepEqual(
    buildModelChain('google/gemini-4-carbon', [
      'google/gemini-4-carbon',
      'anthropic/claude-sonnet-5.5',
      'openai/gpt-6.1-sol',
    ]),
    ['google/gemini-4-carbon', 'anthropic/claude-sonnet-5.5', 'openai/gpt-6.1-sol']
  );

  assert.equal(formatShortModelName('anthropic/claude-sonnet-5.5'), 'claude-sonnet-5.5');
  assert.equal(formatShortModelName('google/gemini-4-carbon'), 'gemini-4-carbon');
  assert.equal(formatShortModelName(undefined), '');
});

test('runOperationsAgent handles missing API key, 401 auth errors, and multi-step OpenRouter tool loops', async () => {
  // Missing API key
  const missingKeyRes = await runOperationsAgent({
    apiKey: '',
    messages: [{ role: 'user', content: 'List open jobs' }],
  });
  assert.equal(missingKeyRes.ok, false);
  assert.equal(missingKeyRes.errorCode, 'AGENT_KEY_MISSING');

  // 401 Auth failure
  const mock401Fetch: typeof fetch = async () =>
    new Response(JSON.stringify({ error: { message: 'Invalid API key' } }), { status: 401 });
  const authErrRes = await runOperationsAgent({
    apiKey: 'test-key-invalid',
    messages: [{ role: 'user', content: 'List open jobs' }],
    fetchImpl: mock401Fetch,
  });
  assert.equal(authErrRes.ok, false);
  assert.equal(authErrRes.errorCode, 'AUTH_REQUIRED');

  // Full 2-step tool loop: OpenRouter calls list_open_jobs -> Apps Script responds -> OpenRouter returns final markdown
  let callIndex = 0;
  let capturedModels: string[] | undefined;
  const mockLoopFetch: typeof fetch = async (input, init) => {
    const url = String(input);
    if (url.includes('openrouter.ai')) {
      const body = JSON.parse(String(init?.body || '{}'));
      capturedModels = body.models;
      callIndex += 1;
      if (callIndex === 1) {
        return new Response(
          JSON.stringify({
            model: 'anthropic/claude-sonnet-5.5',
            usage: { prompt_tokens: 120, completion_tokens: 35, total_tokens: 155 },
            choices: [
              {
                message: {
                  role: 'assistant',
                  content: null,
                  tool_calls: [
                    {
                      id: 'call_1',
                      type: 'function',
                      function: { name: 'list_open_jobs', arguments: '{"limit":5}' },
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          model: 'anthropic/claude-sonnet-5.5',
          usage: { prompt_tokens: 240, completion_tokens: 80, total_tokens: 320 },
          choices: [
            {
              message: {
                role: 'assistant',
                content: 'Found 1 open job: **F-26-0366-R** (Hamilton, Jeff).',
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // Apps Script tool call
    assert.ok(url.startsWith('https://script.google.com/'));
    return new Response(
      JSON.stringify({
        ok: true,
        totalOpenJobs: 1,
        jobs: [{ jobNumber: 'F-26-0366-R', customer: 'Hamilton, Jeff' }],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  };

  const successRes = await runOperationsAgent({
    apiKey: 'test-key-ok',
    model: 'anthropic/claude-sonnet-5.5',
    fallbackModels: ['google/gemini-4-carbon', 'openai/gpt-6.1-sol'],
    appsScriptUrl: DEFAULT_APPS_SCRIPT_URL,
    appsScriptSecret: 'test-secret',
    messages: [{ role: 'user', content: 'List all open jobs' }],
    fetchImpl: mockLoopFetch,
  });

  assert.equal(successRes.ok, true);
  assert.equal(successRes.modelUsed, 'anthropic/claude-sonnet-5.5');
  assert.deepEqual(capturedModels, [
    'anthropic/claude-sonnet-5.5',
    'google/gemini-4-carbon',
    'openai/gpt-6.1-sol',
  ]);
  assert.equal(successRes.toolTrace.length, 1);
  assert.equal(successRes.toolTrace[0].tool, 'list_open_jobs');
  assert.equal(successRes.toolTrace[0].ok, true);
  assert.equal(successRes.toolTrace[0].summary, '1 open jobs');
  assert.equal(successRes.usage?.totalTokens, 475);
  assert.match(successRes.reply || '', /F-26-0366-R/);
});

test('runOperationsAgent stops cleanly when AbortSignal is triggered mid-request', async () => {
  const controller = new AbortController();
  let fetchCount = 0;

  const slowMockFetch: typeof fetch = async (_input, init) => {
    fetchCount += 1;
    return new Promise<Response>((_resolve, reject) => {
      const onAbort = () => {
        const err = new Error('The operation was aborted.');
        err.name = 'AbortError';
        reject(err);
      };
      if (init?.signal?.aborted) {
        onAbort();
        return;
      }
      init?.signal?.addEventListener('abort', onAbort, { once: true });
    });
  };

  const pending = runOperationsAgent({
    apiKey: 'test-key-ok',
    messages: [{ role: 'user', content: 'Audit all open jobs' }],
    signal: controller.signal,
    fetchImpl: slowMockFetch,
  });

  controller.abort();
  const result = await pending;

  assert.equal(fetchCount, 1);
  assert.equal(result.ok, false);
  assert.equal(result.aborted, true);
  assert.equal(result.errorCode, 'ABORTED');
});

test('renderRichMarkdown renders tables, headings, lists, links and escapes raw HTML', () => {
  const md = [
    '## Change Order Summary',
    '- **Job:** F-26-0366-R (CO-02)',
    '- Safe script check: <script>alert(1)</script>',
    '',
    '| Item | Amount |',
    '| --- | ---: |',
    '| LVP Flooring Upgrade | +$2,500.00 |',
    '| Carpet Credit | -$450.00 |',
    '',
    'PDF: https://drive.google.com/file/d/abc123XYZ/view',
    'Sheet: https://docs.google.com/spreadsheets/d/sheet987/edit',
    'Draft: https://mail.google.com/mail/u/0/#drafts/msg123',
  ].join('\n');

  const result = renderRichMarkdown(md);
  assert.ok(result.html.includes('<h2>Change Order Summary</h2>'));
  assert.ok(result.html.includes('<table>'));
  assert.ok(result.html.includes('LVP Flooring Upgrade'));
  assert.ok(!result.html.includes('<script>'));
  assert.ok(result.html.includes('&lt;script&gt;'));
  assert.deepEqual(result.pdfUrls, ['https://drive.google.com/file/d/abc123XYZ/view']);
  assert.deepEqual(result.sheetUrls, ['https://docs.google.com/spreadsheets/d/sheet987/edit']);
  assert.deepEqual(result.draftUrls, ['https://mail.google.com/mail/u/0/#drafts/msg123']);
});

test('extractDocumentsFromText classifies CO PDF vs Supplement PDF properly', () => {
  const suppDocs = extractDocumentsFromText(
    'Supplement Report for Claim 12345 on F-26-0412-R ready: https://drive.google.com/file/d/suppFile1/view'
  );
  assert.equal(suppDocs.length, 1);
  assert.equal(suppDocs[0].type, 'supplement_pdf');
  assert.equal(suppDocs[0].jobNumber, 'F-26-0412-R');

  const coDocs = extractDocumentsFromText(
    'Created CO-03 for F-26-0366-R: https://drive.google.com/file/d/coFile3/view'
  );
  assert.equal(coDocs.length, 1);
  assert.equal(coDocs[0].type, 'co_pdf');
  assert.equal(coDocs[0].coTab, 'CO-03');
});

test('Change order line items math, priorCosAuthorized, and compilers work accurately', () => {
  const items = [
    { id: '1', description: 'Upgrade hallway to LVP', amount: '2500.50' },
    { id: '2', description: 'Credit unused carpet allowance', amount: '-450.25' },
  ];
  assert.equal(calculateLineItemsNetTotal(items), 2050.25);
  assert.equal(formatCurrency(2050.25, true), '+$2,050.25');
  assert.equal(formatCurrency(-450.25, true), '-$450.25');
  assert.equal(normalizeCoNumber('CO-03'), 3);
  assert.equal(normalizeCoNumber(''), undefined);

  const input = {
    jobQuery: 'F-26-0366-R',
    coTab: 'CO-02' as const,
    projectManager: 'Lance',
    originalContractSum: '48500',
    insuranceRelated: true,
    priorCosAuthorized: true,
    briefDescription: 'Flooring revision',
    lineItems: items,
    includeEmail: true,
    emailMode: 'draft' as const,
    emailToPresets: ['client' as const],
    emailToCustom: '',
    emailCcTeam: ['Lance' as const, 'Kenny' as const],
    emailCcCustom: '',
    ccDash: true,
    emailNote: 'Please review attached.',
  };

  const prompt = compileChangeOrderPrompt(input);
  assert.match(prompt, /F-26-0366-R/);
  assert.match(prompt, /CO-02/);
  assert.match(prompt, /\+\$2,050\.25/);
  assert.match(prompt, /Prior COs Signed\/Authorized: Yes/);

  const payload = buildChangeOrderPayload(input);
  assert.equal(payload.jobNumber, 'F-26-0366-R');
  assert.equal(payload.coNumber, 2);
  assert.equal(payload.originalContractSum, 48500);
  assert.equal(payload.priorCosAuthorized, true);
  assert.equal(payload.emailMode, 'draft');
  assert.equal(payload.ccDash, true);
});

test('Backend v9 normalizers accurately parse lookup_job, list_open_jobs, generate_change_order, and audit_and_compare_estimates', () => {
  const lookupData = {
    ok: true,
    matchCount: 1,
    matches: [
      {
        jobNumber: 'F-26-0366-R',
        customer: 'Hamilton, Jeff',
        customerPhone: '260-555-0199',
        customerEmail: 'jeff@example.com',
        address: '909 Production Rd',
        cityStateZip: 'Fort Wayne, IN, 46808',
        estimator: 'Lance',
        foreperson: 'Russell',
        estimateAmount_UNVERIFIED: 48500,
        existingJobWorkbooks: [
          {
            fileId: 'wb1',
            name: 'CO Workbook - F-26-0366-R',
            webViewLink: 'https://docs.google.com/spreadsheets/d/wb1/edit',
          },
        ],
        existingPdfs: [
          {
            fileId: 'pdf1',
            name: 'DRAFT - CO-01 - F-26-0366-R.pdf',
            webViewLink: 'https://drive.google.com/file/d/pdf1/view',
          },
        ],
        existingCoProgress: {
          spreadsheetId: 'wb1',
          usedTabs: [{ coNumber: 1, tabName: 'CO-01', total: 2500 }],
          nextAvailableCoNumber: 2,
          savedMaster: { projectManager: 'Lance Stanley', originalContractSum: 51000 },
        },
      },
    ],
  };

  const job = normalizeJobRecord(lookupData, 'F-26-0366-R');
  assert.ok(job);
  assert.equal(job.jobNumber, 'F-26-0366-R');
  assert.equal(job.phone, '260-555-0199');
  assert.equal(job.email, 'jeff@example.com');
  assert.equal(job.originalContractSum, 51000);
  assert.equal(job.nextAvailableCoNumber, 2);
  assert.equal(job.coTabs[0].used, true);
  assert.equal(job.coTabs[0].amount, 2500);
  assert.equal(job.coTabs[0].pdfUrl, 'https://drive.google.com/file/d/pdf1/view');
  assert.equal(job.coTabs[1].used, false);

  const listRes = normalizeOpenJobsList({
    ok: true,
    totalOpenJobs: 2,
    jobs: [
      { jobNumber: 'F-26-0366-R', customer: 'Hamilton, Jeff', estimator: 'Lance', estimateAmount: 48500 },
      { jobNumber: 'F-26-0412-R', customer: 'Smith, Mary', estimator: 'Kenny', estimateAmount: 19200 },
    ],
  });
  assert.equal(listRes.totalOpenJobs, 2);
  assert.equal(listRes.jobs.length, 2);

  const coRes = normalizeChangeOrderResult(
    {
      ok: true,
      status: 'DRAFT_READY_VERIFIED',
      jobNumber: 'F-26-0366-R',
      targetTab: 'CO-02',
      verificationPassed: true,
      discrepancies: [],
      reviewNotes: ['Verified against Master B9'],
      financialSummary: { originalContractSum: 51000, thisChangeOrderAmount: 2050, newContractSum: 55550 },
      links: {
        jobWorkbookGoogleSheet: 'https://docs.google.com/spreadsheets/d/wb1/edit',
        draftPdfGoogleDrive: 'https://drive.google.com/file/d/pdf2/view',
      },
    },
    'generate'
  );
  assert.ok(coRes);
  assert.equal(coRes.verificationPassed, true);
  assert.equal(coRes.financialSummary?.newContractSum, 55550);
  assert.equal(coRes.pdfUrl, 'https://drive.google.com/file/d/pdf2/view');

  const files = normalizeXactimateFiles({
    ok: true,
    files: [
      { fileId: 'f1', name: 'carrier.esx', folder: 'Xactimate Estimates', extension: 'esx' },
      { fileId: 'f2', name: 'scope.xml', folder: 'Xactimate Estimates', extension: 'xml' },
      { fileId: 'f3', name: 'lines.csv', folder: 'root', extension: 'csv' },
    ],
  });
  assert.deepEqual(
    files.map((f) => f.fileType),
    ['ESX', 'XML', 'CSV']
  );

  const audit = normalizeAuditResult({
    ok: true,
    auditId: 'AUD-123',
    tradesDetected: ['Drywall', 'Painting', 'Flooring'],
    findings: ['O&P Omission: 3 trades detected'],
    supplementItemCount: 1,
    estimatedSupplementTotal: 1450.5,
    recommendedSupplementItems: [
      {
        room: 'Kitchen',
        selector: 'DMO DUMP',
        description: 'Dumpster load',
        quantity: 1,
        unit: 'EA',
        unitPrice: 1450.5,
        total: 1450.5,
        justification: 'Omitted from carrier scope',
      },
    ],
  });
  assert.ok(audit);
  assert.equal(audit.auditId, 'AUD-123');
  assert.equal(audit.estimatedSupplementTotal, 1450.5);
  assert.equal(audit.recommendedSupplementItems.length, 1);
});

test('Estimating prompt compilers produce clean unambiguous prompts', () => {
  const auditPrompt = compileAuditComparePrompt({
    mode: 'compare',
    carrierFileId: 'drive_carrier_1',
    contractorFileId: 'drive_contractor_2',
    jobNumber: 'F-26-0510-R',
    claimNumber: 'CLM-9921',
    customer: 'Jeff Hamilton',
    focusNotes: 'Check missing O&P and kitchen detach/reset',
  });
  assert.match(auditPrompt, /drive_carrier_1/);
  assert.match(auditPrompt, /drive_contractor_2/);
  assert.match(auditPrompt, /missing O&P/);

  const emailPrompt = compileEmailSupplementPrompt({
    mode: 'draft',
    to: 'adjuster@carrier.com',
    ccTeam: ['Lance'],
    ccCustom: '',
    ccDash: true,
    pdfFileId: 'pdf_supp_9',
    jobNumber: 'F-26-0510-R',
    claimNumber: 'CLM-9921',
    subject: 'Supplement Package - F-26-0510-R',
    customMessage: 'Attached for review.',
  });
  assert.match(emailPrompt, /Save a Gmail draft/);
  assert.match(emailPrompt, /pdf_supp_9/);
  assert.match(emailPrompt, /CC DASH: Yes/);
});

test('extractDriveFileId & toDrivePreviewUrl convert Drive links and IDs cleanly', () => {
  assert.equal(
    extractDriveFileId('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWx/view?usp=sharing'),
    '1AbCdEfGhIjKlMnOpQrStUvWx'
  );
  assert.equal(
    extractDriveFileId('https://drive.google.com/open?id=9ZyXwVuTsRqPoNmLkJiHg'),
    '9ZyXwVuTsRqPoNmLkJiHg'
  );
  assert.equal(
    toDrivePreviewUrl('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWx/view'),
    'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWx/preview'
  );
  assert.equal(toDrivePreviewUrl('https://example.com/not-drive'), null);
});

test('extractConversationArtifacts parses Change Order replies into live board state', () => {
  const reply = [
    '## Change Order CO-02 Draft Ready & Verified',
    '- **Job #:** F-26-0366-R',
    '- **Customer:** Jeff Hamilton',
    '- **Project Manager:** Lance Stanley',
    '- **Original Contract Sum:** $48,500.00',
    '- **Prior Authorized Changes:** +$1,200.00',
    '- **This Change Order Amount:** +$2,500.00',
    '- **New Contract Sum:** $52,200.00',
    '- Warning: Confirm signed copy of CO-01 before issuing invoice.',
    '',
    'Draft PDF: https://drive.google.com/file/d/1CoPdfFileIdExample12345/view',
    'Workbook: https://docs.google.com/spreadsheets/d/1WorkbookIdExample9876/edit',
    'Gmail Draft: https://mail.google.com/mail/u/0/#drafts/msg456',
  ].join('\n');

  const arts = extractConversationArtifacts(reply);
  assert.equal(arts.jobNumber, 'F-26-0366-R');
  assert.equal(arts.customer, 'Jeff Hamilton');
  assert.equal(arts.projectManager, 'Lance Stanley');
  assert.equal(arts.coTab, 'CO-02');
  assert.equal(arts.isChangeOrderContext, true);
  assert.equal(arts.financialSummary?.originalContractSum, 48500);
  assert.equal(arts.financialSummary?.priorAuthorizedChanges, 1200);
  assert.equal(arts.financialSummary?.thisChangeOrderAmount, 2500);
  assert.equal(arts.financialSummary?.newContractSum, 52200);
  assert.equal(arts.warnings.length, 1);
  assert.equal(arts.drivePdfs.length, 1);
  assert.equal(arts.drivePdfs[0].fileId, '1CoPdfFileIdExample12345');
  assert.equal(
    arts.drivePdfs[0].previewUrl,
    'https://drive.google.com/file/d/1CoPdfFileIdExample12345/preview'
  );
  assert.equal(arts.sheetUrls.length, 1);
  assert.equal(arts.gmailDraftUrls.length, 1);
});

test('extractConversationArtifacts parses Xactimate files, Open Jobs, and Supplement Audit tables', () => {
  const reply = [
    '## Estimating Audit Summary',
    '- **Job #:** F-26-0412-R',
    '- **Claim #:** CLM-88412',
    '- **Audit ID:** AUD-2026-09',
    '- **Estimated Supplement Total:** +$3,840.00',
    '- Missing O&P (10% + 10%) despite Drywall, Painting, and Flooring trades.',
    '',
    '| File Name | File ID | Folder |',
    '| --- | --- | --- |',
    '| F-26-0412-R_Carrier_Estimate.pdf | 1XactFileIdCarrier998877 | Xactimate Estimates |',
    '| F-26-0412-R_Contractor_Scope.esx | 1XactFileIdContr665544 | Xactimate Estimates |',
    '',
    '| Room | Selector | Description | Qty | Unit | Unit Price | Total | Justification |',
    '| --- | --- | --- | ---: | --- | ---: | ---: | --- |',
    '| Kitchen | DMO DUMP | Dumpster load 20yd | 1 | EA | $650.00 | $650.00 | Omitted debris haul |',
    '',
    'Supplement PDF: https://drive.google.com/file/d/1SuppPdfFileIdExample543/view',
  ].join('\n');

  const arts = extractConversationArtifacts(reply);
  assert.equal(arts.isEstimatingContext, true);
  assert.equal(arts.jobNumber, 'F-26-0412-R');
  assert.equal(arts.claimNumber, 'CLM-88412');
  assert.equal(arts.auditId, 'AUD-2026-09');
  assert.equal(arts.estimatedSupplementTotal, 3840);
  assert.equal(arts.xactimateFiles.length, 2);
  assert.equal(arts.xactimateFiles[0].fileType, 'PDF');
  assert.equal(arts.xactimateFiles[1].fileType, 'ESX');
  assert.equal(arts.recommendedItems.length, 1);
  assert.equal(arts.recommendedItems[0].selector, 'DMO DUMP');
  assert.equal(arts.recommendedItems[0].total, 650);
  assert.equal(arts.drivePdfs[0].type, 'supplement_pdf');
  assert.equal(
    arts.drivePdfs[0].previewUrl,
    'https://drive.google.com/file/d/1SuppPdfFileIdExample543/preview'
  );
});
