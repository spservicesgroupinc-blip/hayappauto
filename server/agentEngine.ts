export const DEFAULT_APPS_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbyqe7YEOABFT2Hzfg0EeRTROfLiHWzkiLmXJT5LxDpZqTHHRkKQmY1eEdg4MdgEbSm_/exec';

export const DEFAULT_MODEL_CHAIN = [
  'anthropic/claude-sonnet-5.5',
  'google/gemini-4-carbon',
  'openai/gpt-6.1-sol',
];

const OPENROUTER_COMPLETIONS_URL = 'https://openrouter.ai/api/v1/chat/completions';
const MAX_TOOL_ITERATIONS = 12;

const ALLOWED_SERVICE_HOSTS = new Set([
  'script.google.com',
  'script.googleusercontent.com',
]);

export interface AgentChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface AgentToolTraceItem {
  tool: string;
  ok: boolean;
  durationMs: number;
  summary?: string;
}

export interface AgentUsageSummary {
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
}

export interface RunAgentOptions {
  apiKey: string;
  model?: string;
  fallbackModels?: string[];
  appsScriptUrl?: string;
  appsScriptSecret?: string;
  appUrl?: string;
  messages: AgentChatTurn[];
  browserCorsMode?: boolean;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}

export interface RunAgentResult {
  ok: boolean;
  aborted?: boolean;
  reply?: string;
  modelUsed?: string;
  toolTrace: AgentToolTraceItem[];
  usage?: AgentUsageSummary;
  errorCode?: 'AGENT_KEY_MISSING' | 'AUTH_REQUIRED' | 'SERVICE_ERROR' | 'UPSTREAM_ERROR' | 'ABORTED';
  errorTitle?: string;
  errorDetails?: string;
}

export const HAYS_SYSTEM_PROMPT = `You are the Hays + Sons Complete Restoration (Fort Wayne) Operations Assistant for Change Orders and Xactimate Estimate / Supplement Auditing.

CORE OPERATING RULES:
1. Act immediately when you have enough information. Do NOT ask unnecessary confirmation questions before calling read-only tools or generating drafts.
2. Autonomous Discovery: Whenever the user asks about "all customers", "all open jobs", broad sweeps, or matching estimates without giving a specific Job # or Drive File ID, ALWAYS call \`list_open_jobs\` and/or \`list_xactimate_files\` automatically first. NEVER ask the user for Google Drive File IDs.
3. Strict Error Honesty: If any tool returns an error (such as UNAUTHORIZED, missing file, or timeout), report the EXACT failing tool name and exact error message clearly. NEVER claim you completed an action that errored, and NEVER promise to run something later in the background.
4. Zero Fabrication: Never invent, guess, or alter Google Drive URLs, file IDs, dollar totals, email addresses, or Xactimate line items. Report ONLY exact data returned by your tools.
5. Chain tools autonomously up to 12 steps when a request requires multiple steps (e.g., \`list_open_jobs\` -> \`list_xactimate_files\` -> \`parse_xactimate_estimate\` -> \`audit_and_compare_estimates\` -> \`generate_supplement_report\`).

CHANGE ORDER WORKFLOW:
- Browse/filter open jobs -> call \`list_open_jobs\`.
- Inspect one job's contacts, workbook, and CO-01..CO-05 tabs -> call \`lookup_job\`.
- Create/add a change order -> call \`generate_change_order\` immediately with \`jobNumber\` (or \`customer\`) and \`lineItems\` (\`[{description, amount}]\`, negative numbers for credits, max 17 items). Omit \`coNumber\` unless the user specifies one so it auto-advances CO-01..CO-05. Include \`emailMode\` ("send" or "draft") if asked to email/draft in the same turn.
- Update Original Signed Contract Sum (Master B9) or PM (Master B7) -> call \`update_master_info\`.
- Email or draft an existing CO PDF -> call \`email_change_order\`. Respect explicit intent: \`mode: "draft"\` when user says "draft", \`mode: "send"\` when user says "send" or "email". Support shortcuts: "client", "dash", "pm", "estimator", or Fort Wayne team first names (Kenny, Lance, Rhnea, Jami, Mary, Russell, Scott, Angela, Tarreck, Ryan).

ESTIMATING & XACTIMATE SUPPLEMENT WORKFLOW:
- First-time folder/tracker setup or verification -> call \`setup\`.
- Discover Xactimate PDFs/ESX/XML/CSV/Sheets in Drive -> call \`list_xactimate_files\`.
- Parse an estimate -> call \`parse_xactimate_estimate\` with exact \`fileId\`.
- Audit/compare estimates for missed scope, O&P, and code items -> call \`audit_and_compare_estimates\`.
- Generate a Supplement Report PDF package -> call \`generate_supplement_report\` (pass \`auditId\` if returned by audit).
- Send or draft the Supplement PDF -> call \`email_supplement_pdf\` (default to \`mode: "draft"\` unless explicitly instructed to send).

RESPONSE FORMAT:
- Keep responses crisp, structured, and executive-ready.
- Include clear labeled fields when returned by tools (Job #, Customer, Project Manager, CO tab, Original Contract Sum, Prior Authorized Changes, This Change Order Amount, New Contract Sum, Claim #, Audit ID, Estimated Supplement Total) and clean Markdown tables for jobs, Xactimate files, and supplement items so the live visual boards sync automatically.
- Always include full clickable Google Drive PDF URLs, Google Sheets URLs, and Gmail Draft URLs returned by tools.
- Highlight any reviewNotes, discrepancies, or verification warnings returned by tools.`;

interface OpenRouterToolDef {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export const OPERATIONS_TOOLS: OpenRouterToolDef[] = [
  {
    type: 'function',
    function: {
      name: 'health_check',
      description: 'Verify connectivity, version, and supported actions of the Hays+Sons Operations Data Service.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_open_jobs',
      description:
        'List open Fort Wayne restoration jobs with Job #, Customer, Address, Estimator, Foreperson, Estimate Amount, and Status.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Optional search filter by job number or customer name.' },
          estimator: { type: 'string', description: 'Optional filter by estimator name.' },
          pm: { type: 'string', description: 'Optional filter by PM or foreperson name.' },
          limit: { type: 'number', description: 'Optional max number of jobs to return.' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'lookup_job',
      description:
        'Look up a specific job in Open Jobs (contacts, address, Estimator/PM, Estimate Amount, existing CO-01..CO-05 tabs, workbook, and PDFs).',
      parameters: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: 'Job Number (e.g. F-26-0366-R) or Customer Name (e.g. Jeff Hamilton).',
          },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'generate_change_order',
      description:
        'Generate or update a Change Order workbook, auto-advance CO-01..CO-05 with carryover math, verify formulas, export Draft PDF, and optionally save a Gmail draft or send email.',
      parameters: {
        type: 'object',
        properties: {
          jobNumber: { type: 'string' },
          customer: { type: 'string' },
          lineItems: {
            type: 'array',
            description: 'Up to 17 change order line items (negative numbers for credits).',
            items: {
              type: 'object',
              properties: {
                description: { type: 'string' },
                amount: { type: 'number' },
              },
              required: ['description', 'amount'],
            },
          },
          coNumber: { type: 'number', description: 'Optional CO tab 1-5; omit to auto-advance.' },
          projectManager: { type: 'string' },
          originalContractSum: { type: 'number' },
          insuranceRelated: { type: 'boolean' },
          priorCosAuthorized: { type: 'boolean' },
          briefDescription: { type: 'string' },
          emailMode: { type: 'string', enum: ['draft', 'send'] },
          emailTo: { type: 'string' },
          emailCc: { type: 'string' },
          ccDash: { type: 'boolean' },
          emailNote: { type: 'string' },
        },
        required: ['lineItems'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_master_info',
      description:
        'Update Original Signed Contract Sum (Master B9) and/or Project Manager (Master B7) on an existing job workbook, recalculate formulas, and re-export the updated CO PDF.',
      parameters: {
        type: 'object',
        properties: {
          jobNumber: { type: 'string' },
          customer: { type: 'string' },
          originalContractSum: { type: 'number' },
          projectManager: { type: 'string' },
          coNumber: { type: 'number' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'email_change_order',
      description: 'Email a generated Change Order PDF as a Gmail attachment or save it as a Gmail Draft.',
      parameters: {
        type: 'object',
        properties: {
          mode: { type: 'string', enum: ['draft', 'send'] },
          to: { type: 'string' },
          cc: { type: 'string' },
          bcc: { type: 'string' },
          ccDash: { type: 'boolean' },
          jobNumber: { type: 'string' },
          coNumber: { type: 'number' },
          pdfFileId: { type: 'string' },
          subject: { type: 'string' },
          customMessage: { type: 'string' },
        },
        required: ['mode'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'setup',
      description:
        'Initialize or verify the Estimating Engine workspace (Xactimate Estimates folder, Supplement Reports folder, and Supplement & Audit Tracker sheet).',
      parameters: {
        type: 'object',
        properties: {
          folderId: { type: 'string', description: 'Optional Drive folder ID override.' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_xactimate_files',
      description:
        'List available Xactimate estimate files (PDF, ESX, XML, CSV, Sheets) in Google Drive with exact fileId, file name, folder, and format.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string' },
          jobNumber: { type: 'string' },
          customer: { type: 'string' },
          folderId: { type: 'string' },
          limit: { type: 'number' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'parse_xactimate_estimate',
      description:
        'Parse an Xactimate estimate file from Google Drive into structured rooms, line items, O&P, tax, RCV, and ACV totals.',
      parameters: {
        type: 'object',
        properties: {
          fileId: { type: 'string' },
          fileName: { type: 'string' },
          jobNumber: { type: 'string' },
          estimateType: { type: 'string', enum: ['carrier', 'contractor'] },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'audit_and_compare_estimates',
      description:
        'Audit an Xactimate estimate for missed scope, code/O&P omissions, and pricing discrepancies, or compare a carrier estimate against a contractor estimate.',
      parameters: {
        type: 'object',
        properties: {
          carrierFileId: { type: 'string' },
          contractorFileId: { type: 'string' },
          fileId: { type: 'string' },
          jobNumber: { type: 'string' },
          claimNumber: { type: 'string' },
          customer: { type: 'string' },
          focusNotes: { type: 'string' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'generate_supplement_report',
      description:
        'Generate a formatted Xactimate Supplement Report (Google Sheet + Drive PDF) summarizing missed line items, variance totals, and justification notes.',
      parameters: {
        type: 'object',
        properties: {
          jobNumber: { type: 'string' },
          customer: { type: 'string' },
          claimNumber: { type: 'string' },
          carrierFileId: { type: 'string' },
          contractorFileId: { type: 'string' },
          auditId: { type: 'string' },
          supplementItems: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                room: { type: 'string' },
                selector: { type: 'string' },
                description: { type: 'string' },
                quantity: { type: 'number' },
                unit: { type: 'string' },
                unitPrice: { type: 'number' },
                total: { type: 'number' },
                justification: { type: 'string' },
              },
            },
          },
          notes: { type: 'string' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'email_supplement_pdf',
      description:
        'Email a generated Supplement Report PDF as a Gmail attachment or save it as a Gmail Draft.',
      parameters: {
        type: 'object',
        properties: {
          mode: { type: 'string', enum: ['draft', 'send'] },
          to: { type: 'string' },
          cc: { type: 'string' },
          bcc: { type: 'string' },
          ccDash: { type: 'boolean' },
          pdfFileId: { type: 'string' },
          jobNumber: { type: 'string' },
          claimNumber: { type: 'string' },
          customer: { type: 'string' },
          subject: { type: 'string' },
          customMessage: { type: 'string' },
        },
        required: ['mode', 'to'],
      },
    },
  },
];

/**
 * Strictly validates that any Apps Script endpoint uses HTTPS and belongs to
 * Google Apps Script hosts to prevent SSRF attacks.
 */
export function validateAllowedAppsScriptUrl(rawUrl: string): string {
  const candidate = (rawUrl || DEFAULT_APPS_SCRIPT_URL).trim();
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error('Invalid Google Apps Script URL format.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('Google Apps Script URL must use https://.');
  }
  if (!ALLOWED_SERVICE_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new Error(`Unsupported host for Apps Script service: ${parsed.hostname}`);
  }
  return parsed.toString();
}

function summarizeToolResult(tool: string, ok: boolean, data: unknown): string {
  if (!data || typeof data !== 'object') return ok ? 'Completed' : 'Failed';
  const obj = data as Record<string, unknown>;
  if (!ok && typeof obj.error === 'string') return obj.error.slice(0, 90);
  if (tool === 'list_open_jobs' && Array.isArray(obj.jobs)) {
    return `${obj.jobs.length} open jobs`;
  }
  if (tool === 'list_xactimate_files' && Array.isArray(obj.files)) {
    return `${obj.files.length} files`;
  }
  if (tool === 'lookup_job' && typeof obj.matchCount === 'number') {
    return `${obj.matchCount} match${obj.matchCount === 1 ? '' : 'es'}`;
  }
  if (typeof obj.status === 'string') return obj.status;
  if (typeof obj.version === 'string') return obj.version;
  return ok ? 'OK' : 'Error';
}

export async function invokeAppsScriptAction(
  action: string,
  payload: Record<string, unknown>,
  config: {
    url?: string;
    secret?: string;
    browserCorsMode?: boolean;
    signal?: AbortSignal;
    fetchImpl?: typeof fetch;
  }
): Promise<{ ok: boolean; durationMs: number; data: unknown; summary: string }> {
  const started = Date.now();
  const fetcher = config.fetchImpl ?? fetch;
  const serviceUrl = validateAllowedAppsScriptUrl(config.url || DEFAULT_APPS_SCRIPT_URL);
  const secret = (config.secret || '').trim();

  if (config.signal?.aborted) {
    return {
      ok: false,
      durationMs: 0,
      data: { ok: false, error: 'Aborted by user' },
      summary: 'Stopped',
    };
  }

  try {
    let response: Response;
    if (action === 'health' || action === 'health_check') {
      response = await fetcher(`${serviceUrl}?action=health`, {
        method: 'GET',
        redirect: 'follow',
        signal: config.signal,
      });
    } else {
      // Server-side uses application/json; browser fallback uses text/plain so Google Apps Script avoids CORS preflight
      const contentType = config.browserCorsMode
        ? 'text/plain;charset=utf-8'
        : 'application/json';
      response = await fetcher(serviceUrl, {
        method: 'POST',
        redirect: 'follow',
        headers: { 'Content-Type': contentType },
        signal: config.signal,
        body: JSON.stringify({
          secret,
          action,
          payload: payload ?? {},
        }),
      });
    }

    const rawText = await response.text();
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = { ok: response.ok, rawText: rawText.slice(0, 4000) };
    }

    const isObjOk =
      parsed && typeof parsed === 'object' && 'ok' in parsed
        ? Boolean((parsed as Record<string, unknown>).ok)
        : response.ok;
    const ok = response.ok && isObjOk;
    return {
      ok,
      durationMs: Date.now() - started,
      data: parsed,
      summary: summarizeToolResult(action, ok, parsed),
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      durationMs: Date.now() - started,
      data: { ok: false, error: message },
      summary: message.slice(0, 90),
    };
  }
}

interface OpenRouterMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content?: string | null;
  tool_call_id?: string;
  name?: string;
  tool_calls?: {
    id: string;
    type: 'function';
    function: { name: string; arguments: string };
  }[];
}

export function buildModelChain(model?: string, fallbackModels?: string[]): string[] {
  const list: string[] = [];
  const pushUnique = (m?: string) => {
    const clean = (m || '').trim();
    if (clean && !list.includes(clean)) list.push(clean);
  };
  pushUnique(model);
  if (Array.isArray(fallbackModels)) {
    for (const fm of fallbackModels) pushUnique(fm);
  }
  if (list.length === 0) {
    for (const def of DEFAULT_MODEL_CHAIN) pushUnique(def);
  }
  return list;
}

/**
 * Executes the Hays+Sons autonomous OpenRouter tool-calling loop (up to 12 iterations)
 * with native OpenRouter `models` failover and live toolTrace telemetry.
 */
export async function runOperationsAgent(options: RunAgentOptions): Promise<RunAgentResult> {
  const apiKey = (options.apiKey || '').trim();
  if (!apiKey) {
    return {
      ok: false,
      toolTrace: [],
      errorCode: 'AGENT_KEY_MISSING',
      errorTitle: 'OpenRouter API Key Not Configured',
      errorDetails:
        'Set OPENROUTER_API_KEY in Vercel Environment Variables (or enter a Local Preview Override in Settings) to activate the Hays+Sons AI Agent.',
    };
  }

  const fetcher = options.fetchImpl ?? fetch;
  const modelChain = buildModelChain(options.model, options.fallbackModels);

  const sanitizedTurns: OpenRouterMessage[] = (options.messages ?? [])
    .filter(
      (m) =>
        (m.role === 'user' || m.role === 'assistant') &&
        typeof m.content === 'string' &&
        m.content.trim().length > 0
    )
    .slice(-24)
    .map((m) => ({
      role: m.role,
      content: m.content.trim().slice(0, 12000),
    }));

  if (sanitizedTurns.length === 0) {
    return {
      ok: false,
      toolTrace: [],
      errorCode: 'SERVICE_ERROR',
      errorTitle: 'Empty Conversation',
      errorDetails: 'Please send at least one message to the assistant.',
    };
  }

  const messages: OpenRouterMessage[] = [
    { role: 'system', content: HAYS_SYSTEM_PROMPT },
    ...sanitizedTurns,
  ];

  const toolTrace: AgentToolTraceItem[] = [];
  let modelUsed = modelChain[0];
  let totalPrompt = 0;
  let totalCompletion = 0;

  for (let iteration = 0; iteration < MAX_TOOL_ITERATIONS; iteration++) {
    if (options.signal?.aborted) {
      return {
        ok: false,
        aborted: true,
        toolTrace,
        errorCode: 'ABORTED',
        errorTitle: 'Generation Stopped',
        errorDetails: 'Stopped by user.',
      };
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
      'X-Title': 'Hays+Sons Operations Suite',
    };
    if (options.appUrl) {
      headers['HTTP-Referer'] = options.appUrl;
    }

    let response: Response;
    try {
      response = await fetcher(OPENROUTER_COMPLETIONS_URL, {
        method: 'POST',
        headers,
        signal: options.signal,
        body: JSON.stringify({
          model: modelChain[0],
          models: modelChain,
          temperature: 0.1,
          max_tokens: 4096,
          messages,
          tools: OPERATIONS_TOOLS,
          tool_choice: 'auto',
        }),
      });
    } catch (err) {
      if (options.signal?.aborted || (err instanceof Error && err.name === 'AbortError')) {
        return {
          ok: false,
          aborted: true,
          toolTrace,
          errorCode: 'ABORTED',
          errorTitle: 'Generation Stopped',
          errorDetails: 'Stopped by user.',
        };
      }
      return {
        ok: false,
        toolTrace,
        errorCode: 'UPSTREAM_ERROR',
        errorTitle: 'OpenRouter Connection Failed',
        errorDetails: err instanceof Error ? err.message : 'Network error calling OpenRouter.',
      };
    }

    const rawText = await response.text();
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        return {
          ok: false,
          toolTrace,
          errorCode: 'AUTH_REQUIRED',
          errorTitle: 'OpenRouter Authentication Failed',
          errorDetails:
            'OpenRouter rejected the API key (HTTP 401/403). Verify OPENROUTER_API_KEY and available credits.',
        };
      }
      return {
        ok: false,
        toolTrace,
        errorCode: 'UPSTREAM_ERROR',
        errorTitle: `OpenRouter Error (HTTP ${response.status})`,
        errorDetails: rawText.slice(0, 420),
      };
    }

    let json: {
      model?: string;
      choices?: { message?: OpenRouterMessage }[];
      usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
      error?: { message?: string };
    };
    try {
      json = JSON.parse(rawText);
    } catch {
      return {
        ok: false,
        toolTrace,
        errorCode: 'UPSTREAM_ERROR',
        errorTitle: 'Invalid OpenRouter Response',
        errorDetails: 'OpenRouter returned non-JSON data.',
      };
    }

    if (json.error?.message) {
      return {
        ok: false,
        toolTrace,
        errorCode: 'UPSTREAM_ERROR',
        errorTitle: 'OpenRouter Model Error',
        errorDetails: json.error.message,
      };
    }

    if (json.model) modelUsed = json.model;
    if (json.usage) {
      totalPrompt += json.usage.prompt_tokens ?? 0;
      totalCompletion += json.usage.completion_tokens ?? 0;
    }

    const assistantMsg = json.choices?.[0]?.message;
    if (!assistantMsg) {
      return {
        ok: false,
        toolTrace,
        errorCode: 'UPSTREAM_ERROR',
        errorTitle: 'Empty Model Response',
        errorDetails: 'OpenRouter returned no assistant choices.',
      };
    }

    messages.push(assistantMsg);

    const pendingTools = assistantMsg.tool_calls ?? [];
    if (pendingTools.length === 0) {
      return {
        ok: true,
        reply: (assistantMsg.content || '').trim() || 'Action completed.',
        modelUsed,
        toolTrace,
        usage: {
          promptTokens: totalPrompt,
          completionTokens: totalCompletion,
          totalTokens: totalPrompt + totalCompletion,
        },
      };
    }

    for (const call of pendingTools) {
      if (options.signal?.aborted) {
        return {
          ok: false,
          aborted: true,
          toolTrace,
          errorCode: 'ABORTED',
          errorTitle: 'Generation Stopped',
          errorDetails: 'Stopped by user.',
        };
      }

      let parsedArgs: Record<string, unknown> = {};
      try {
        const rawArgs = call.function.arguments?.trim();
        if (rawArgs) {
          const decoded = JSON.parse(rawArgs);
          if (decoded && typeof decoded === 'object') {
            parsedArgs = decoded as Record<string, unknown>;
          }
        }
      } catch {
        parsedArgs = {};
      }

      const outcome = await invokeAppsScriptAction(call.function.name, parsedArgs, {
        url: options.appsScriptUrl,
        secret: options.appsScriptSecret,
        browserCorsMode: options.browserCorsMode,
        signal: options.signal,
        fetchImpl: fetcher,
      });

      if (options.signal?.aborted) {
        return {
          ok: false,
          aborted: true,
          toolTrace,
          errorCode: 'ABORTED',
          errorTitle: 'Generation Stopped',
          errorDetails: 'Stopped by user.',
        };
      }

      toolTrace.push({
        tool: call.function.name,
        ok: outcome.ok,
        durationMs: outcome.durationMs,
        summary: outcome.summary,
      });

      const serialized = JSON.stringify(outcome.data ?? {});
      messages.push({
        role: 'tool',
        tool_call_id: call.id,
        name: call.function.name,
        content:
          serialized.length > 26000 ? serialized.slice(0, 26000) + '…(truncated)' : serialized,
      });
    }
  }

  return {
    ok: true,
    reply:
      'Reached the maximum 12 tool-execution steps for this turn. Review the completed actions above and send a follow-up to continue.',
    modelUsed,
    toolTrace,
    usage: {
      promptTokens: totalPrompt,
      completionTokens: totalCompletion,
      totalTokens: totalPrompt + totalCompletion,
    },
  };
}
