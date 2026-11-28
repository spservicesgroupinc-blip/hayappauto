import {
  DEFAULT_APPS_SCRIPT_URL,
  invokeAppsScriptAction,
  validateAllowedAppsScriptUrl,
} from '../server/agentEngine.ts';

interface ApiRequest {
  method?: string;
  query?: Record<string, string | string[] | undefined>;
}

interface ApiResponse {
  status: (code: number) => ApiResponse;
  json: (body: unknown) => unknown;
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method && req.method !== 'GET') {
    return res.status(405).json({ ok: false, message: 'Method not allowed. Use GET.' });
  }

  const hasOpenRouterKey = Boolean((process.env.OPENROUTER_API_KEY || '').trim());
  const envUrl = (process.env.APPS_SCRIPT_URL || '').trim();
  const hasAppsScriptUrl = Boolean(envUrl);
  const hasAppsScriptSecret = Boolean((process.env.APPS_SCRIPT_SECRET || '').trim());
  const serverConfigured = hasOpenRouterKey && hasAppsScriptSecret;

  const queryUrlRaw = req.query?.appsScriptUrl;
  const queryUrl = Array.isArray(queryUrlRaw) ? queryUrlRaw[0] : queryUrlRaw;
  let targetUrl = envUrl || DEFAULT_APPS_SCRIPT_URL;

  if (queryUrl && queryUrl.trim()) {
    try {
      targetUrl = validateAllowedAppsScriptUrl(queryUrl.trim());
    } catch (err) {
      return res.status(400).json({
        ok: false,
        serverConfigured,
        hasOpenRouterKey,
        hasAppsScriptUrl,
        hasAppsScriptSecret,
        supportedActions: [],
        message: err instanceof Error ? err.message : 'Invalid Apps Script URL.',
      });
    }
  }

  const ping = await invokeAppsScriptAction('health', {}, { url: targetUrl });
  const data = (ping.data && typeof ping.data === 'object' ? ping.data : {}) as Record<
    string,
    unknown
  >;

  const appsScriptVersion = data.version ? String(data.version) : undefined;
  const supportedActions = Array.isArray(data.supportedActions)
    ? data.supportedActions.map(String)
    : [];

  return res.status(200).json({
    ok: ping.ok,
    serverConfigured,
    hasOpenRouterKey,
    hasAppsScriptUrl,
    hasAppsScriptSecret,
    appsScriptVersion,
    supportedActions,
    message: ping.ok
      ? serverConfigured
        ? `Backend healthy · Apps Script ${appsScriptVersion || 'v9'} (${supportedActions.length || 12} tools ready).`
        : `Apps Script ${appsScriptVersion || 'v9'} online · Set Vercel env vars (OPENROUTER_API_KEY & APPS_SCRIPT_SECRET) for server-side execution.`
      : String(data.error || 'Could not reach Google Apps Script health endpoint.'),
  });
}
