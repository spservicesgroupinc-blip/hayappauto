import {
  DEFAULT_APPS_SCRIPT_URL,
  runOperationsAgent,
  validateAllowedAppsScriptUrl,
  type AgentChatTurn,
} from '../server/agentEngine.ts';

interface ApiRequest {
  method?: string;
  body?: unknown;
  headers?: Record<string, string | string[] | undefined>;
  on?: (event: string, listener: () => void) => void;
}

interface ApiResponse {
  status: (code: number) => ApiResponse;
  json: (body: unknown) => unknown;
  writableEnded?: boolean;
  on?: (event: string, listener: () => void) => void;
}

interface ChatRequestBody {
  messages?: { role?: string; content?: string; text?: string }[];
  model?: string;
  fallbackModels?: string[];
  clientConfig?: {
    openRouterApiKey?: string;
    appsScriptUrl?: string;
    appsScriptSecret?: string;
  };
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method && req.method !== 'POST') {
    return res.status(405).json({
      ok: false,
      toolTrace: [],
      errorCode: 'SERVICE_ERROR',
      errorTitle: 'Method Not Allowed',
      errorDetails: 'Use POST /api/chat.',
    });
  }

  try {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as ChatRequestBody;
    const rawMessages = Array.isArray(body.messages) ? body.messages : [];
    const normalizedMessages: AgentChatTurn[] = rawMessages
      .filter(
        (m) =>
          m &&
          (m.role === 'user' || m.role === 'assistant') &&
          typeof (m.content ?? m.text) === 'string' &&
          String(m.content ?? m.text).trim().length > 0
      )
      .map((m) => ({
        role: m.role as 'user' | 'assistant',
        content: String(m.content ?? m.text).trim(),
      }));

    if (normalizedMessages.length === 0) {
      return res.status(400).json({
        ok: false,
        toolTrace: [],
        errorCode: 'SERVICE_ERROR',
        errorTitle: 'Empty Message',
        errorDetails: 'Provide at least one chat message in `messages`.',
      });
    }

    const clientCfg =
      body.clientConfig && typeof body.clientConfig === 'object' ? body.clientConfig : {};

    // Prefer Vercel/server environment variables; fall back to clientConfig only for local/preview testing
    const apiKey = (
      process.env.OPENROUTER_API_KEY ||
      clientCfg.openRouterApiKey ||
      ''
    ).trim();

    const appsScriptSecret = (
      process.env.APPS_SCRIPT_SECRET ||
      clientCfg.appsScriptSecret ||
      ''
    ).trim();

    const rawUrl = (
      process.env.APPS_SCRIPT_URL ||
      clientCfg.appsScriptUrl ||
      DEFAULT_APPS_SCRIPT_URL
    ).trim();

    let appsScriptUrl: string;
    try {
      appsScriptUrl = validateAllowedAppsScriptUrl(rawUrl);
    } catch (err) {
      return res.status(400).json({
        ok: false,
        toolTrace: [],
        errorCode: 'SERVICE_ERROR',
        errorTitle: 'Invalid Apps Script URL',
        errorDetails: err instanceof Error ? err.message : 'Apps Script URL is not allowlisted.',
      });
    }

    const abortController = new AbortController();
    const handleClientDisconnect = () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    };
    req.on?.('aborted', handleClientDisconnect);
    res.on?.('close', handleClientDisconnect);

    const result = await runOperationsAgent({
      apiKey,
      model: typeof body.model === 'string' ? body.model : undefined,
      fallbackModels: Array.isArray(body.fallbackModels)
        ? body.fallbackModels.filter((x): x is string => typeof x === 'string')
        : undefined,
      appsScriptUrl,
      appsScriptSecret,
      appUrl: process.env.APP_URL,
      messages: normalizedMessages,
      signal: abortController.signal,
    });

    if (abortController.signal.aborted || res.writableEnded) {
      return;
    }

    const status = result.ok
      ? 200
      : result.errorCode === 'AGENT_KEY_MISSING'
        ? 503
        : result.errorCode === 'AUTH_REQUIRED'
          ? 401
          : 502;

    return res.status(status).json(result);
  } catch (err) {
    return res.status(500).json({
      ok: false,
      toolTrace: [],
      errorCode: 'UPSTREAM_ERROR',
      errorTitle: 'Server Execution Error',
      errorDetails: err instanceof Error ? err.message : 'Unexpected server error.',
    });
  }
}
