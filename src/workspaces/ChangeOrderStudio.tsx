import React, { useMemo } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Mail,
  Send,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatCurrency } from '../services/appsScriptClient';
import { toDrivePreviewUrl } from '../services/artifactExtractor';

export const ChangeOrderStudio: React.FC = () => {
  const {
    liveChangeOrder,
    activeJobContext,
    activePreviewDoc,
    documents,
    busy,
    sendAgentCommand,
  } = useApp();

  // Fallback to most recent CO PDF in Document Vault if user switched threads or reloaded
  const latestVaultCoPdf = useMemo(
    () => documents.find((d) => d.type === 'co_pdf'),
    [documents]
  );

  const activePdfUrl =
    (activePreviewDoc?.type === 'co_pdf' ? activePreviewDoc.url : undefined) ||
    liveChangeOrder?.pdfUrl ||
    latestVaultCoPdf?.url;

  const activePreviewUrl =
    (activePreviewDoc?.type === 'co_pdf' ? activePreviewDoc.previewUrl : undefined) ||
    liveChangeOrder?.pdfPreviewUrl ||
    (activePdfUrl ? toDrivePreviewUrl(activePdfUrl) ?? undefined : undefined);

  const displayJobNumber =
    liveChangeOrder?.jobNumber || activeJobContext?.jobNumber || latestVaultCoPdf?.jobNumber;
  const displayCustomer = liveChangeOrder?.customer || activeJobContext?.customer;
  const displayCoTab = liveChangeOrder?.coTab || activeJobContext?.coTab || latestVaultCoPdf?.coTab;
  const fin = liveChangeOrder?.financialSummary;

  const jobQualifier = displayJobNumber ? ` for job ${displayJobNumber}` : ' on the active job';

  const quickActions = [
    {
      label: 'Draft email to client & CC DASH',
      prompt: `Draft an email of the change order${displayCoTab ? ` (${displayCoTab})` : ''}${jobQualifier} to the client and CC DASH.`,
      icon: Mail,
      emphasis: false,
    },
    {
      label: 'Send Change Order to client & CC DASH',
      prompt: `Send the change order${displayCoTab ? ` (${displayCoTab})` : ''}${jobQualifier} to the client and CC DASH now.`,
      icon: Send,
      emphasis: true,
    },
    {
      label: 'Check all existing COs on this job',
      prompt: displayJobNumber
        ? `Check all existing change orders (CO-01 through CO-05) and Master B9/B7 contract info on job ${displayJobNumber}.`
        : 'List open Fort Wayne jobs and check existing change orders.',
      icon: FileText,
      emphasis: false,
    },
    {
      label: 'Review contract math & warnings',
      prompt: `Review the contract sum math (Master B9, prior authorized COs, this CO, and new contract sum) and flag any warnings${jobQualifier}.`,
      icon: ShieldCheck,
      emphasis: false,
    },
  ];

  const hasLiveData = Boolean(liveChangeOrder || activePreviewUrl || displayJobNumber);

  return (
    <div className="flex flex-1 flex-col overflow-y-auto bg-[var(--canvas)] px-4 py-5 sm:px-6">
      <div className="mx-auto flex w-full max-w-[920px] flex-1 flex-col gap-5">
        {/* Active Job & CO Status Card */}
        <section
          aria-labelledby="co-board-heading"
          className="rounded-xl border border-[var(--line)] bg-[var(--sidebar)] p-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="co-board-heading"
                  className="text-base font-semibold tracking-tight text-[var(--foreground)]"
                >
                  Live Change Order Board
                </h2>
                {displayCoTab && (
                  <span className="rounded-md bg-[var(--brand-soft)] px-2 py-0.5 font-mono text-xs font-semibold text-[var(--brand)]">
                    {displayCoTab}
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-[var(--muted)]">
                Automatically synced from your conversation. Speak or type in chat to generate, revise, or email Change Orders.
              </p>
            </div>

            {liveChangeOrder?.status && (
              <span className="inline-flex items-center gap-1.5 rounded-md border border-[var(--line)] bg-[var(--canvas)] px-2.5 py-1 text-xs font-medium text-[var(--success)]">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>{liveChangeOrder.status}</span>
              </span>
            )}
          </div>

          {hasLiveData ? (
            <>
              {/* Active Job Identity */}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line)] pt-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono font-semibold text-[var(--brand)]">
                      {displayJobNumber || 'Job Context Pending'}
                    </span>
                    {liveChangeOrder?.projectManager && (
                      <>
                        <span aria-hidden="true" className="text-[var(--subtle)]">
                          ·
                        </span>
                        <span className="text-[var(--muted)]">
                          PM: {liveChangeOrder.projectManager}
                        </span>
                      </>
                    )}
                  </div>
                  <div className="mt-0.5 text-sm font-semibold text-[var(--foreground)]">
                    {displayCustomer || 'Waiting for customer details from assistant'}
                  </div>
                </div>

                {/* External Action Links */}
                <div className="flex flex-wrap items-center gap-2">
                  {activePdfUrl && (
                    <a
                      href={activePdfUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#dc2626] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#b91c1c]"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      <span>Open PDF</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                  {liveChangeOrder?.workbookUrl && (
                    <a
                      href={liveChangeOrder.workbookUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--foreground)] transition hover:bg-[var(--hover)]"
                    >
                      <FileSpreadsheet className="h-3.5 w-3.5" />
                      <span>Open Workbook</span>
                    </a>
                  )}
                  {liveChangeOrder?.gmailDraftUrl && (
                    <a
                      href={liveChangeOrder.gmailDraftUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--canvas)] px-3 py-1.5 text-xs font-semibold text-[var(--foreground)] transition hover:bg-[var(--surface)]"
                    >
                      <Mail className="h-3.5 w-3.5" />
                      <span>Open Gmail Draft</span>
                    </a>
                  )}
                </div>
              </div>

              {/* Financial Summary Cards */}
              {fin && (
                <dl className="mt-4 grid grid-cols-2 gap-2.5 border-t border-[var(--line)] pt-4 sm:grid-cols-4">
                  <div className="rounded-lg border border-[var(--line)] bg-[var(--canvas)] p-3">
                    <dt className="text-[11px] font-medium text-[var(--subtle)]">Original Contract</dt>
                    <dd className="mt-1 font-mono text-sm font-semibold tabular-nums text-[var(--foreground)]">
                      {fin.originalContractSum !== undefined
                        ? formatCurrency(fin.originalContractSum)
                        : '—'}
                    </dd>
                  </div>
                  <div className="rounded-lg border border-[var(--line)] bg-[var(--canvas)] p-3">
                    <dt className="text-[11px] font-medium text-[var(--subtle)]">Prior Changes</dt>
                    <dd className="mt-1 font-mono text-sm font-semibold tabular-nums text-[var(--foreground)]">
                      {fin.priorAuthorizedChanges !== undefined
                        ? formatCurrency(fin.priorAuthorizedChanges, true)
                        : '—'}
                    </dd>
                  </div>
                  <div className="rounded-lg border border-[var(--line)] bg-[var(--canvas)] p-3">
                    <dt className="text-[11px] font-medium text-[var(--subtle)]">
                      This CO{displayCoTab ? ` (${displayCoTab})` : ''}
                    </dt>
                    <dd
                      className={`mt-1 font-mono text-sm font-semibold tabular-nums ${
                        (fin.thisChangeOrderAmount ?? 0) < 0
                          ? 'text-[var(--brand)]'
                          : 'text-[var(--foreground)]'
                      }`}
                    >
                      {fin.thisChangeOrderAmount !== undefined
                        ? formatCurrency(fin.thisChangeOrderAmount, true)
                        : '—'}
                    </dd>
                  </div>
                  <div className="rounded-lg border border-[#dc2626]/40 bg-[var(--brand-soft)] p-3">
                    <dt className="text-[11px] font-medium text-[var(--muted)]">New Contract Total</dt>
                    <dd className="mt-1 font-mono text-sm font-bold tabular-nums text-[var(--foreground)]">
                      {fin.newContractSum !== undefined ? formatCurrency(fin.newContractSum) : '—'}
                    </dd>
                  </div>
                </dl>
              )}

              {/* Warnings / Review Notes */}
              {liveChangeOrder && liveChangeOrder.warnings.length > 0 && (
                <div className="mt-4 rounded-lg border border-[var(--error-border)] bg-[var(--error-bg)] p-3.5 text-xs text-[var(--error-text)]">
                  <div className="flex items-center gap-1.5 font-semibold text-[var(--brand)]">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    <span>Contract Math &amp; Review Notes</span>
                  </div>
                  <ul className="mt-2 list-disc space-y-1 pl-4">
                    {liveChangeOrder.warnings.map((w, idx) => (
                      <li key={idx}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          ) : (
            <div className="mt-4 rounded-lg border border-dashed border-[var(--line)] bg-[var(--canvas)] px-5 py-8 text-center">
              <Sparkles className="mx-auto h-5 w-5 text-[var(--brand)]" />
              <p className="mt-2.5 text-sm font-semibold text-[var(--foreground)]">
                No active Change Order yet
              </p>
              <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-[var(--muted)]">
                Dictate or type in chat—for example: &ldquo;Create a change order for Jeff Hamilton for plus 2500 LVP flooring upgrade and draft the email to the client and CC DASH.&rdquo;
              </p>
            </div>
          )}

          {/* One-Tap Conversational Trigger Chips (Zero Typing) */}
          <div className="mt-4 border-t border-[var(--line)] pt-4">
            <p className="mb-2.5 text-[11px] font-medium text-[var(--subtle)]">
              One-Tap Assistant Actions
            </p>
            <div className="flex flex-wrap gap-2">
              {quickActions.map((action) => {
                const Icon = action.icon;
                return (
                  <button
                    key={action.label}
                    type="button"
                    disabled={busy}
                    onClick={() => void sendAgentCommand(action.prompt)}
                    className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition disabled:opacity-45 ${
                      action.emphasis
                        ? 'border-[#dc2626] bg-[var(--brand-soft)] text-[var(--foreground)] hover:bg-[#dc2626] hover:text-white'
                        : 'border-[var(--line)] bg-[var(--surface)] text-[var(--foreground)] hover:border-[#dc2626] hover:bg-[var(--hover)]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0 text-[var(--brand)]" />
                    <span>{action.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Live Embedded Google Drive PDF Preview */}
        <section
          aria-labelledby="co-pdf-preview-heading"
          className="flex min-h-[360px] flex-1 flex-col overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--sidebar)]"
        >
          <div className="flex items-center justify-between gap-3 border-b border-[var(--line)] px-4 py-3">
            <div className="flex min-w-0 items-center gap-2">
              <FileText className="h-4 w-4 shrink-0 text-[var(--brand)]" />
              <h3
                id="co-pdf-preview-heading"
                className="truncate text-xs font-semibold text-[var(--foreground)]"
              >
                Live Change Order PDF Preview
                {displayJobNumber ? ` · ${displayJobNumber}` : ''}
                {displayCoTab ? ` (${displayCoTab})` : ''}
              </h3>
            </div>
            {activePdfUrl && (
              <a
                href={activePdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--brand)] hover:underline whitespace-nowrap"
              >
                <span>Open in Drive</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>

          {activePreviewUrl ? (
            <div className="relative flex-1 bg-[var(--canvas)]">
              <iframe
                title={`Change Order PDF Preview${displayJobNumber ? ` for ${displayJobNumber}` : ''}`}
                src={activePreviewUrl}
                className="h-full min-h-[420px] w-full border-0"
                allow="autoplay"
              />
            </div>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center px-6 py-12 text-center">
              <FileText className="h-8 w-8 text-[var(--subtle)] opacity-60" />
              <p className="mt-3 text-xs font-medium text-[var(--foreground)]">
                PDF preview appears automatically when a Change Order is generated
              </p>
              <p className="mt-1 max-w-sm text-[11px] leading-relaxed text-[var(--muted)]">
                Every Google Drive PDF returned by the assistant renders inline here with instant access to the underlying workbook and Gmail draft.
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
