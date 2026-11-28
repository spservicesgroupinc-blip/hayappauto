import React, { useState } from 'react';
import { Activity, AlertCircle, CheckCircle2, Cloud, KeyRound, Server, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { DEFAULT_APPS_SCRIPT_URL } from '../services/appsScriptClient';
import type { BackendHealthStatus } from '../types/operations';

const VERCEL_ENV_VARS = [
  {
    name: 'OPENROUTER_API_KEY',
    description:
      'Your OpenRouter API key used server-side by /api/chat for autonomous tool calling and automatic model failover.',
    example: 'sk-or-v1-••••••••••••••••',
  },
  {
    name: 'APPS_SCRIPT_URL',
    description:
      'Your published Google Apps Script v9 unified web app URL for Change Orders and Xactimate Estimating.',
    example: DEFAULT_APPS_SCRIPT_URL,
  },
  {
    name: 'APPS_SCRIPT_SECRET',
    description:
      'The shared bridge secret configured in your Google Apps Script project properties so only your server can invoke tools.',
    example: 'Set in Vercel Project Settings → Environment Variables',
  },
];

export const ConnectionHelpModal: React.FC = () => {
  const { helpOpen, setHelpOpen, setSettingsOpen, checkServiceHealth } = useApp();
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<BackendHealthStatus | null>(null);

  if (!helpOpen) return null;

  const handleRunTest = async () => {
    setTesting(true);
    setResult(null);
    const res = await checkServiceHealth();
    setTesting(false);
    setResult(res);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="connection-help-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) setHelpOpen(false);
      }}
    >
      <div className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--canvas)] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--line)] px-6 py-4">
          <div>
            <h2
              id="connection-help-title"
              className="text-base font-semibold text-[var(--foreground)]"
            >
              Deployment &amp; Env Setup Guide
            </h2>
            <p className="mt-0.5 text-xs text-[var(--muted)]">
              Hays+Sons Operations Suite runs on Vercel Serverless Functions + OpenRouter + Google Apps Script v9.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setHelpOpen(false)}
            aria-label="Close deployment setup guide"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[var(--muted)] transition hover:bg-[var(--surface)] hover:text-[var(--foreground)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5 text-sm leading-relaxed text-[var(--muted)]">
          {/* 3 Vercel Environment Variables */}
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--foreground)]">
              <KeyRound className="h-4 w-4 text-[var(--brand)]" />
              <span>Required Vercel Environment Variables</span>
            </div>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Add these 3 variables in <strong className="text-[var(--foreground)]">Vercel → Project Settings → Environment Variables</strong> (Production &amp; Preview), then redeploy. Keys stay private on the server with zero browser CORS issues.
            </p>

            <div className="mt-3 space-y-2.5">
              {VERCEL_ENV_VARS.map((item) => (
                <div
                  key={item.name}
                  className="rounded-lg border border-[var(--line)] bg-[var(--surface)] p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <code className="font-mono text-xs font-bold text-[var(--brand)]">
                      {item.name}
                    </code>
                    <span className="font-mono text-[10px] text-[var(--subtle)]">Server-only</span>
                  </div>
                  <p className="mt-1 text-xs text-[var(--muted)]">{item.description}</p>
                  <div className="mt-1.5 truncate rounded bg-[var(--canvas)] px-2.5 py-1 font-mono text-[10.5px] text-[var(--subtle)]">
                    {item.example}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Architecture Summary */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="rounded-lg border border-[var(--line)] bg-[var(--surface)] p-3.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--foreground)]">
                <Server className="h-3.5 w-3.5 text-[var(--brand)]" />
                <span>Serverless Routes</span>
              </div>
              <ul className="mt-2 space-y-1 font-mono text-[11px] text-[var(--muted)]">
                <li>POST /api/chat (300s timeout · 12 tool loops)</li>
                <li>GET /api/health (Env + Apps Script check)</li>
              </ul>
            </div>

            <div className="rounded-lg border border-[var(--line)] bg-[var(--surface)] p-3.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--foreground)]">
                <Cloud className="h-3.5 w-3.5 text-[var(--brand)]" />
                <span>Google Drive PDF Previews</span>
              </div>
              <p className="mt-2 text-[11px] leading-relaxed text-[var(--muted)]">
                Inline Change Order and Supplement PDF previews use your active Hays+Sons Google Workspace browser session.
              </p>
            </div>
          </div>

          {/* Live Backend Health Check */}
          <div className="rounded-lg border border-[var(--line)] bg-[var(--sidebar)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-xs font-semibold text-[var(--foreground)]">
                  Live Backend Health Check
                </h3>
                <p className="mt-0.5 text-[11px] text-[var(--muted)]">
                  Pings <code className="font-mono">GET /api/health</code> and your Google Apps Script v9 deployment.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleRunTest()}
                disabled={testing}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--foreground)] transition hover:bg-[var(--hover)] disabled:opacity-50"
              >
                <Activity className="h-3.5 w-3.5 text-[var(--brand)]" />
                <span>{testing ? 'Testing…' : 'Test Backend Health'}</span>
              </button>
            </div>

            {result && (
              <div
                className={`mt-3 rounded-lg border px-3 py-2.5 text-xs ${
                  result.ok
                    ? 'border-[var(--line)] bg-[var(--canvas)]'
                    : 'border-[var(--error-border)] bg-[var(--error-bg)]'
                }`}
              >
                <div
                  className={`flex items-center gap-2 font-semibold ${
                    result.ok ? 'text-[var(--success)]' : 'text-[var(--brand)]'
                  }`}
                >
                  {result.ok ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                  ) : (
                    <AlertCircle className="h-4 w-4 shrink-0" />
                  )}
                  <span>{result.message}</span>
                </div>
                <div className="mt-2 flex flex-wrap gap-2 font-mono text-[10.5px] text-[var(--muted)]">
                  <span>Version: {result.appsScriptVersion || 'Unknown'}</span>
                  <span>·</span>
                  <span>Connected tools: {result.supportedActions.length}</span>
                  <span>·</span>
                  <span>Server env ready: {result.serverConfigured ? 'Yes' : 'No'}</span>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--line)] px-6 py-4">
          <button
            type="button"
            onClick={() => {
              setHelpOpen(false);
              setSettingsOpen(true);
            }}
            className="min-h-[38px] rounded-lg border border-[var(--line)] px-3.5 py-2 text-xs font-semibold text-[var(--foreground)] transition hover:bg-[var(--surface)]"
          >
            Open Settings
          </button>
          <button
            type="button"
            onClick={() => setHelpOpen(false)}
            className="min-h-[38px] rounded-lg bg-[#dc2626] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#b91c1c]"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
