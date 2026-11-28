import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Cpu,
  Download,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { DEFAULT_APPS_SCRIPT_URL } from '../services/appsScriptClient';
import {
  MODEL_PRESETS,
  type BackendHealthStatus,
  type ModelPresetId,
} from '../types/operations';

const PRESET_ICONS: Record<ModelPresetId, React.ComponentType<{ className?: string }>> = {
  balanced: Sparkles,
  estimating: Cpu,
  fast: Zap,
};

export const SettingsModal: React.FC = () => {
  const {
    settingsOpen,
    setSettingsOpen,
    settings,
    updateSettings,
    checkServiceHealth,
    showToast,
    exportWorkspaceJson,
    importWorkspaceJson,
  } = useApp();

  const [modelPreset, setModelPreset] = useState<ModelPresetId>(settings.modelPreset);
  const [openRouterApiKey, setOpenRouterApiKey] = useState(settings.openRouterApiKey);
  const [appsScriptUrl, setAppsScriptUrl] = useState(settings.appsScriptUrl);
  const [appsScriptSecret, setAppsScriptSecret] = useState(settings.appsScriptSecret);
  const [testingHealth, setTestingHealth] = useState(false);
  const [healthStatus, setHealthStatus] = useState<BackendHealthStatus | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (settingsOpen) {
      setModelPreset(settings.modelPreset);
      setOpenRouterApiKey(settings.openRouterApiKey);
      setAppsScriptUrl(settings.appsScriptUrl);
      setAppsScriptSecret(settings.appsScriptSecret);
      setHealthStatus(null);
    }
  }, [settingsOpen, settings]);

  if (!settingsOpen) return null;

  const handleTestBackendHealth = async () => {
    setTestingHealth(true);
    setHealthStatus(null);
    const res = await checkServiceHealth(appsScriptUrl.trim() || DEFAULT_APPS_SCRIPT_URL);
    setTestingHealth(false);
    setHealthStatus(res);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedService = appsScriptUrl.trim();
    if (trimmedService && !/^https:\/\/script\.google(usercontent)?\.com\//i.test(trimmedService)) {
      showToast('Apps Script URL must be an https://script.google.com/ deployment URL.', 'error');
      return;
    }

    updateSettings({
      modelPreset,
      openRouterApiKey: openRouterApiKey.trim(),
      appsScriptUrl: trimmedService || DEFAULT_APPS_SCRIPT_URL,
      appsScriptSecret: appsScriptSecret.trim(),
    });
    setSettingsOpen(false);
    showToast('AI model preset and workspace settings saved.', 'success');
  };

  const handleExport = () => {
    const json = exportWorkspaceJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `hays-sons-ops-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Workspace backup exported.', 'success');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const res = importWorkspaceJson(text);
      showToast(res.message, res.ok ? 'success' : 'error');
    } catch {
      showToast('Failed to read backup file.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) setSettingsOpen(false);
      }}
    >
      <div className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--canvas)] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--line)] px-6 py-4">
          <div>
            <h2
              id="settings-modal-title"
              className="text-base font-semibold text-[var(--foreground)]"
            >
              AI Agent &amp; Workspace Settings
            </h2>
            <p className="mt-0.5 text-xs text-[var(--muted)]">
              Select your OpenRouter model preset, verify backend health, or manage local JSON backups.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSettingsOpen(false)}
            aria-label="Close settings"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[var(--muted)] transition hover:bg-[var(--surface)] hover:text-[var(--foreground)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {/* Model Preset Selector */}
          <div>
            <label className="block text-xs font-semibold text-[var(--foreground)]">
              OpenRouter Model Preset (Automatic Failover Enabled)
            </label>
            <p className="mt-0.5 text-xs text-[var(--muted)]">
              If the primary model is rate-limited or busy, OpenRouter automatically fails over to the next model in the chain.
            </p>
            <div className="mt-3 space-y-2">
              {MODEL_PRESETS.map((preset) => {
                const Icon = PRESET_ICONS[preset.id];
                const selected = modelPreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`model-preset-${preset.id}`}
                    onClick={() => setModelPreset(preset.id)}
                    className={`flex w-full items-start gap-3 rounded-lg border p-3.5 text-left transition ${
                      selected
                        ? 'border-[#dc2626] bg-[var(--brand-soft)]'
                        : 'border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--hover)]'
                    }`}
                  >
                    <Icon
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        selected ? 'text-[var(--brand)]' : 'text-[var(--muted)]'
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[var(--foreground)]">
                          {preset.label}
                        </span>
                        <span className="rounded bg-[var(--canvas)] px-1.5 py-0.5 font-mono text-[10.5px] text-[var(--muted)]">
                          {preset.model}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-[var(--muted)]">
                        {preset.description}
                      </p>
                      <div className="mt-1.5 font-mono text-[10px] text-[var(--subtle)]">
                        Failover: {preset.fallbackModels.join(' → ')}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Backend Health Verification */}
          <div className="space-y-3 border-t border-[var(--line)] pt-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-xs font-semibold text-[var(--foreground)]">
                  Vercel Backend &amp; Apps Script Health
                </h3>
                <p className="mt-0.5 text-xs text-[var(--muted)]">
                  Verifies server environment variables and live Google Apps Script tool readiness.
                </p>
              </div>
              <button
                type="button"
                data-testid="test-backend-health-btn"
                onClick={() => void handleTestBackendHealth()}
                disabled={testingHealth}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--foreground)] transition hover:bg-[var(--hover)] disabled:opacity-50"
              >
                <Activity className="h-3.5 w-3.5 text-[var(--brand)]" />
                <span>{testingHealth ? 'Testing Health…' : 'Test Backend Health'}</span>
              </button>
            </div>

            {healthStatus && (
              <div
                data-testid="health-status-panel"
                className={`rounded-lg border p-3.5 text-xs ${
                  healthStatus.ok
                    ? 'border-[var(--line)] bg-[var(--surface)]'
                    : 'border-[var(--error-border)] bg-[var(--error-bg)]'
                }`}
              >
                <div
                  className={`flex items-center gap-2 font-semibold ${
                    healthStatus.ok ? 'text-[var(--success)]' : 'text-[var(--brand)]'
                  }`}
                >
                  {healthStatus.ok ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                  ) : (
                    <AlertCircle className="h-4 w-4 shrink-0" />
                  )}
                  <span>{healthStatus.message}</span>
                </div>

                <div className="mt-2.5 flex flex-wrap gap-2 font-mono text-[11px]">
                  <span className="rounded border border-[var(--line)] bg-[var(--canvas)] px-2 py-0.5 text-[var(--foreground)]">
                    Apps Script: {healthStatus.appsScriptVersion || 'Unknown'}
                  </span>
                  <span className="rounded border border-[var(--line)] bg-[var(--canvas)] px-2 py-0.5 text-[var(--foreground)]">
                    Tools: {healthStatus.supportedActions.length} connected
                  </span>
                  <span
                    className={`rounded border border-[var(--line)] bg-[var(--canvas)] px-2 py-0.5 ${
                      healthStatus.hasOpenRouterKey
                        ? 'text-[var(--success)]'
                        : 'text-[var(--muted)]'
                    }`}
                  >
                    OPENROUTER_API_KEY: {healthStatus.hasOpenRouterKey ? 'Set' : 'Not on server'}
                  </span>
                  <span
                    className={`rounded border border-[var(--line)] bg-[var(--canvas)] px-2 py-0.5 ${
                      healthStatus.hasAppsScriptSecret
                        ? 'text-[var(--success)]'
                        : 'text-[var(--muted)]'
                    }`}
                  >
                    APPS_SCRIPT_SECRET: {healthStatus.hasAppsScriptSecret ? 'Set' : 'Not on server'}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Collapsible Local Preview Overrides */}
          <details className="group rounded-lg border border-[var(--line)] bg-[var(--surface)]">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-xs font-semibold text-[var(--foreground)] select-none">
              <span className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[var(--muted)]" />
                <span>Local Preview Overrides — leave blank when using Vercel Env Vars</span>
              </span>
              <ChevronDown className="h-4 w-4 shrink-0 text-[var(--muted)] transition-transform group-open:rotate-180" />
            </summary>

            <div className="space-y-4 border-t border-[var(--line)] px-4 py-4">
              <p className="text-[11px] leading-relaxed text-[var(--muted)]">
                In production on Vercel, keys live securely in server environment variables. Only enter overrides below for temporary local testing — keys are held in{' '}
                <code className="font-mono">sessionStorage</code> only and clear when you close this tab.
              </p>

              <div>
                <label
                  htmlFor="cfg-openrouter-key"
                  className="mb-1 block text-xs font-medium text-[var(--foreground)]"
                >
                  OpenRouter API Key (Optional Local Override)
                </label>
                <input
                  id="cfg-openrouter-key"
                  type="password"
                  autoComplete="off"
                  placeholder="sk-or-v1-... (leave blank to use Vercel OPENROUTER_API_KEY)"
                  value={openRouterApiKey}
                  onChange={(e) => setOpenRouterApiKey(e.target.value)}
                  className="w-full rounded-lg border border-[var(--control-line)] bg-[var(--canvas)] px-3.5 py-2 font-mono text-xs text-[var(--foreground)] outline-none focus:border-[#dc2626]"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <label
                    htmlFor="cfg-apps-script-url"
                    className="text-xs font-medium text-[var(--foreground)]"
                  >
                    Google Apps Script Web App URL
                  </label>
                  <button
                    type="button"
                    onClick={() => setAppsScriptUrl(DEFAULT_APPS_SCRIPT_URL)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--muted)] transition hover:text-[var(--foreground)]"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Reset Default</span>
                  </button>
                </div>
                <input
                  id="cfg-apps-script-url"
                  type="url"
                  value={appsScriptUrl}
                  onChange={(e) => setAppsScriptUrl(e.target.value)}
                  className="w-full rounded-lg border border-[var(--control-line)] bg-[var(--canvas)] px-3.5 py-2 font-mono text-xs text-[var(--foreground)] outline-none focus:border-[#dc2626]"
                />
              </div>

              <div>
                <label
                  htmlFor="cfg-apps-script-secret"
                  className="mb-1 block text-xs font-medium text-[var(--foreground)]"
                >
                  Apps Script Bridge Secret (Optional Local Override)
                </label>
                <input
                  id="cfg-apps-script-secret"
                  type="password"
                  autoComplete="off"
                  placeholder="Leave blank to use Vercel APPS_SCRIPT_SECRET"
                  value={appsScriptSecret}
                  onChange={(e) => setAppsScriptSecret(e.target.value)}
                  className="w-full rounded-lg border border-[var(--control-line)] bg-[var(--canvas)] px-3.5 py-2 font-mono text-xs text-[var(--foreground)] outline-none focus:border-[#dc2626]"
                />
              </div>
            </div>
          </details>

          {/* Export / Import Workspace Backup */}
          <div className="border-t border-[var(--line)] pt-5">
            <h3 className="text-xs font-semibold text-[var(--foreground)]">
              Local Workspace History Backup
            </h3>
            <p className="mt-0.5 text-xs text-[var(--muted)]">
              Export or restore your chat sessions, saved document vault, and job cache as JSON. API keys and Bridge Secrets are never included in exports.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleExport}
                className="inline-flex min-h-[38px] items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold text-[var(--foreground)] transition hover:bg-[var(--hover)]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export JSON Backup</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-[38px] items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold text-[var(--foreground)] transition hover:bg-[var(--hover)]"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Import JSON Backup</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={handleImportFile}
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-[var(--line)] pt-4">
            <button
              type="button"
              onClick={() => setSettingsOpen(false)}
              className="min-h-[40px] rounded-lg border border-[var(--line)] px-4 py-2 text-xs font-semibold text-[var(--foreground)] transition hover:bg-[var(--surface)]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[40px] rounded-lg bg-[#dc2626] px-5 py-2 text-xs font-semibold text-white transition hover:bg-[#b91c1c]"
            >
              Save Settings
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
