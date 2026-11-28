import {
  DEFAULT_APPS_SCRIPT_URL,
  runOperationsAgent,
  type AgentChatTurn,
} from '../../server/agentEngine';
import type {
  AgentUsageInfo,
  BackendHealthStatus,
  MessageErrorInfo,
  ToolTraceItem,
} from '../types/operations';

export interface AgentClientRequest {
  messages: AgentChatTurn[];
  model: string;
  fallbackModels: string[];
  signal?: AbortSignal;
  clientConfig?: {
    openRouterApiKey?: string;
    appsScriptUrl?: string;
    appsScriptSecret?: string;
  };
}

export interface AgentClientResponse {
  ok: boolean;
  aborted?: boolean;
  reply?: string;
  modelUsed?: string;
  toolTrace: ToolTraceItem[];
  usage?: AgentUsageInfo;
  usedBrowserFallback?: boolean;
  error?: MessageErrorInfo;
}

/**
 * Checks /api/health on Vercel (or local dev server) to verify OPENROUTER_API_KEY,
 * APPS_SCRIPT_URL, APPS_SCRIPT_SECRET, and live Google Apps Script v9 version.
 */
export async function checkBackendHealth(appsScriptUrl?: string): Promise<BackendHealthStatus> {
  try {
    const qs = appsScriptUrl ? `?appsScriptUrl=${encodeURIComponent(appsScriptUrl)}` : '';
    const response = await fetch(`/api/health${qs}`, { method: 'GET' });
    if (response.ok) {
      const data = (await response.json()) as Partial<BackendHealthStatus>;
      return {
        ok: Boolean(data.ok),
        serverConfigured: Boolean(data.serverConfigured),
        hasOpenRouterKey: Boolean(data.hasOpenRouterKey),
        hasAppsScriptUrl: Boolean(data.hasAppsScriptUrl),
        hasAppsScriptSecret: Boolean(data.hasAppsScriptSecret),
        appsScriptVersion: data.appsScriptVersion,
        supportedActions: Array.isArray(data.supportedActions) ? data.supportedActions : [],
        message: data.message || 'Backend health check completed.',
      };
    }

    // If /api/health is unavailable (static preview), ping Apps Script directly as a read-only fallback
    if (response.status === 404) {
      const target = (appsScriptUrl || DEFAULT_APPS_SCRIPT_URL).trim();
      const ping = await fetch(`${target}?action=health`, { method: 'GET', redirect: 'follow' });
      const raw = await ping.text();
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      return {
        ok: Boolean(parsed.ok),
        serverConfigured: false,
        hasOpenRouterKey: false,
        hasAppsScriptUrl: true,
        hasAppsScriptSecret: false,
        appsScriptVersion: parsed.version ? String(parsed.version) : undefined,
        supportedActions: Array.isArray(parsed.supportedActions)
          ? parsed.supportedActions.map(String)
          : [],
        message: parsed.ok
          ? `Static preview mode · Apps Script ${String(parsed.version || 'v9')} online (enter Local Preview Overrides in Settings or deploy to Vercel).`
          : 'Apps Script health check returned an error.',
      };
    }

    return {
      ok: false,
      serverConfigured: false,
      hasOpenRouterKey: false,
      hasAppsScriptUrl: false,
      hasAppsScriptSecret: false,
      supportedActions: [],
      message: `Health check returned HTTP ${response.status}.`,
    };
  } catch (err) {
    return {
      ok: false,
      serverConfigured: false,
      hasOpenRouterKey: false,
      hasAppsScriptUrl: false,
      hasAppsScriptSecret: false,
      supportedActions: [],
      message: err instanceof Error ? err.message : 'Could not reach backend health endpoint.',
    };
  }
}

/**
 * Sends the conversation history + selected model preset to POST /api/chat.
 * Preview Resilience: if /api/chat returns 404 on a static host AND the user provided
 * a Local Preview OpenRouter API key in Settings, seamlessly runs the OpenRouter +
 * Apps Script tool-calling loop directly from the browser (using text/plain for Apps Script CORS).
 */
export async function sendAgentMessage(req: AgentClientRequest): Promise<AgentClientResponse> {
  try {
    const cleanClientConfig =
      req.clientConfig &&
      (req.clientConfig.openRouterApiKey ||
        req.clientConfig.appsScriptUrl ||
        req.clientConfig.appsScriptSecret)
        ? {
            openRouterApiKey: req.clientConfig.openRouterApiKey?.trim() || undefined,
            appsScriptUrl: req.clientConfig.appsScriptUrl?.trim() || undefined,
            appsScriptSecret: req.clientConfig.appsScriptSecret?.trim() || undefined,
          }
        : undefined;

    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: req.signal,
      body: JSON.stringify({
        messages: req.messages,
        model: req.model,
        fallbackModels: req.fallbackModels,
        clientConfig: cleanClientConfig,
      }),
    });

    // Static-preview resilience fallback when /api/chat is not mounted
    if (response.status === 404 && cleanClientConfig?.openRouterApiKey) {
      const browserResult = await runOperationsAgent({
        apiKey: cleanClientConfig.openRouterApiKey,
        model: req.model,
        fallbackModels: req.fallbackModels,
        appsScriptUrl: cleanClientConfig.appsScriptUrl || DEFAULT_APPS_SCRIPT_URL,
        appsScriptSecret: cleanClientConfig.appsScriptSecret || '',
        messages: req.messages,
        browserCorsMode: true,
        signal: req.signal,
      });

      if (browserResult.aborted) {
        return {
          ok: false,
          aborted: true,
          toolTrace: browserResult.toolTrace,
          usedBrowserFallback: true,
        };
      }

      if (!browserResult.ok || !browserResult.reply) {
        return {
          ok: false,
          toolTrace: browserResult.toolTrace,
          usedBrowserFallback: true,
          error: {
            code: browserResult.errorCode === 'AUTH_REQUIRED' ? 'AUTH_REQUIRED' : 'SERVICE_ERROR',
            title: browserResult.errorTitle || 'Assistant Request Failed',
            details: browserResult.errorDetails || 'Direct OpenRouter execution failed.',
          },
        };
      }

      return {
        ok: true,
        reply: browserResult.reply,
        modelUsed: browserResult.modelUsed,
        toolTrace: browserResult.toolTrace,
        usage: browserResult.usage,
        usedBrowserFallback: true,
      };
    }

    let data: {
      ok?: boolean;
      reply?: string;
      modelUsed?: string;
      toolTrace?: ToolTraceItem[];
      usage?: AgentUsageInfo;
      errorCode?: string;
      errorTitle?: string;
      errorDetails?: string;
    };
    try {
      data = await response.json();
    } catch {
      return {
        ok: false,
        toolTrace: [],
        error: {
          code: response.status === 404 ? 'SERVICE_NOT_FOUND' : 'SERVICE_ERROR',
          httpStatus: response.status,
          title:
            response.status === 404
              ? 'Serverless API Route Unavailable'
              : `Backend Error (HTTP ${response.status})`,
          details:
            response.status === 404
              ? 'The /api/chat endpoint is not mounted on this static host. Deploy to Vercel with OPENROUTER_API_KEY, or enter a Local Preview Override in Settings.'
              : 'The backend returned an unreadable response.',
        },
      };
    }

    if (!response.ok || !data.ok || !data.reply) {
      const code: MessageErrorInfo['code'] =
        data.errorCode === 'AUTH_REQUIRED' || data.errorCode === 'AGENT_KEY_MISSING'
          ? 'AUTH_REQUIRED'
          : response.status === 404
            ? 'SERVICE_NOT_FOUND'
            : 'SERVICE_ERROR';
      return {
        ok: false,
        toolTrace: Array.isArray(data.toolTrace) ? data.toolTrace : [],
        error: {
          code,
          httpStatus: response.status,
          title: data.errorTitle || 'Operations Assistant Unavailable',
          details:
            data.errorDetails ||
            `Request failed (HTTP ${response.status}). Check Vercel env vars or Local Preview Overrides in Settings.`,
        },
      };
    }

    return {
      ok: true,
      reply: data.reply,
      modelUsed: data.modelUsed,
      toolTrace: Array.isArray(data.toolTrace) ? data.toolTrace : [],
      usage: data.usage,
    };
  } catch (err) {
    if (req.signal?.aborted || (err instanceof Error && err.name === 'AbortError')) {
      return {
        ok: false,
        aborted: true,
        toolTrace: [],
      };
    }
    return {
      ok: false,
      toolTrace: [],
      error: {
        code: 'CORS_OR_NETWORK',
        title: 'Network Connection Error',
        details:
          err instanceof Error
            ? err.message
            : 'Could not reach the Hays+Sons Operations API.',
      },
    };
  }
}

export function formatShortModelName(modelId?: string): string {
  if (!modelId) return '';
  const parts = modelId.split('/');
  return parts[parts.length - 1] || modelId;
}
