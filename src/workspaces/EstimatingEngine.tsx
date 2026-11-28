import React, { useMemo } from 'react';
import {
  Briefcase,
  Calculator,
  CheckCircle2,
  ExternalLink,
  FileSearch,
  FileSpreadsheet,
  FileText,
  FolderCheck,
  Mail,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatCurrency } from '../services/appsScriptClient';
import { toDrivePreviewUrl } from '../services/artifactExtractor';

export const EstimatingEngine: React.FC = () => {
  const {
    liveEstimating,
    activeJobContext,
    activePreviewDoc,
    documents,
    busy,
    sendAgentCommand,
  } = useApp();

  const latestVaultSuppPdf = useMemo(
    () => documents.find((d) => d.type === 'supplement_pdf'),
    [documents]
  );

  const suppPdfUrl =
    (activePreviewDoc?.type === 'supplement_pdf' ? activePreviewDoc.url : undefined) ||
    liveEstimating.supplementPdfUrl ||
    latestVaultSuppPdf?.url;

  const suppPreviewUrl =
    (activePreviewDoc?.type === 'supplement_pdf' ? activePreviewDoc.previewUrl : undefined) ||
    liveEstimating.supplementPdfPreviewUrl ||
    (suppPdfUrl ? toDrivePreviewUrl(suppPdfUrl) ?? undefined : undefined);

  const activeJobLabel = liveEstimating.jobNumber || activeJobContext?.jobNumber || '';

  const topCommands = [
    {
      label: 'Scan all open jobs & match Xactimate files',
      prompt:
        'Scan all open Fort Wayne restoration jobs and match their Xactimate estimate files in Google Drive.',
      icon: FileSearch,
      primary: true,
    },
    {
      label: 'Setup / verify estimating workspace',
      prompt:
        'Setup and verify the Hays+Sons estimating workspace folders (Xactimate Estimates, Supplement Reports) and the Supplement & Audit Tracker sheet.',
      icon: FolderCheck,
      primary: false,
    },
    {
      label: 'List all Xactimate files in Drive',
      prompt:
        'List all Xactimate files (PDF, ESX, XML, CSV, Sheets) in Google Drive with exact file IDs, names, folders, and formats.',
      icon: Calculator,
      primary: false,
    },
  ];

  const hasResults =
    liveEstimating.xactimateFiles.length > 0 ||
    liveEstimating.openJobs.length > 0 ||
    liveEstimating.findings.length > 0 ||
    liveEstimating.recommendedItems.length > 0 ||
    Boolean(suppPreviewUrl);

  return (
    <div className="flex flex-1 flex-col overflow-y-auto bg-[var(--canvas)] px-4 py-5 sm:px-6">
      <div className="mx-auto flex w-full max-w-[960px] flex-1 flex-col gap-5">
        {/* Top Agent-Driven Command Header */}
        <section
          aria-labelledby="estimating-board-heading"
          className="rounded-xl border border-[var(--line)] bg-[var(--sidebar)] p-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="estimating-board-heading"
                  className="text-base font-semibold tracking-tight text-[var(--foreground)]"
                >
                  Live Estimating &amp; Supplement Board
                </h2>
                {liveEstimating.auditId && (
                  <span className="rounded-md bg-[var(--surface)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--muted)]">
                    {liveEstimating.auditId}
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-[var(--muted)]">
                Trigger scans with one tap or click any discovered job or Xactimate file to audit scope, O&amp;P, and code items automatically.
              </p>
            </div>

            {liveEstimating.status && (
              <span className="inline-flex items-center gap-1.5 rounded-md border border-[var(--line)] bg-[var(--canvas)] px-2.5 py-1 text-xs font-medium text-[var(--success)]">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>{liveEstimating.status}</span>
              </span>
            )}
          </div>

          {/* One-Tap Agent Commands */}
          <div className="mt-4 flex flex-wrap gap-2">
            {topCommands.map((cmd) => {
              const Icon = cmd.icon;
              return (
                <button
                  key={cmd.label}
                  type="button"
                  disabled={busy}
                  onClick={() => void sendAgentCommand(cmd.prompt, { autoAttachJobContext: false })}
                  className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition disabled:opacity-45 ${
                    cmd.primary
                      ? 'bg-[#dc2626] text-white hover:bg-[#b91c1c]'
                      : 'border border-[var(--line)] bg-[var(--surface)] text-[var(--foreground)] hover:border-[#dc2626] hover:bg-[var(--hover)]'
                  }`}
                >
                  <Icon
                    className={`h-3.5 w-3.5 shrink-0 ${
                      cmd.primary ? 'text-white' : 'text-[var(--brand)]'
                    }`}
                  />
                  <span>{cmd.label}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Discovered Xactimate Files (Clickable -> triggers instant audit command) */}
        {liveEstimating.xactimateFiles.length > 0 && (
          <section
            aria-labelledby="discovered-xact-heading"
            className="rounded-xl border border-[var(--line)] bg-[var(--sidebar)] p-5"
          >
            <div className="flex items-center justify-between gap-2">
              <h3
                id="discovered-xact-heading"
                className="text-sm font-semibold text-[var(--foreground)]"
              >
                Discovered Xactimate Files
              </h3>
              <span className="font-mono text-xs tabular-nums text-[var(--subtle)]">
                {liveEstimating.xactimateFiles.length} files · click to audit
              </span>
            </div>

            <div className="mt-3 divide-y divide-[var(--line)] overflow-hidden rounded-lg border border-[var(--line)] bg-[var(--canvas)]">
              {liveEstimating.xactimateFiles.map((file) => (
                <div
                  key={file.fileId}
                  className="flex flex-col justify-between gap-2 px-3.5 py-3 transition hover:bg-[var(--surface)] sm:flex-row sm:items-center"
                >
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void sendAgentCommand(
                        `Parse and audit ${file.name} (fileId: ${file.fileId}) for missed scope, O&P, and code items.`,
                        { autoAttachJobContext: false }
                      )
                    }
                    className="flex min-w-0 flex-1 items-start gap-2.5 text-left disabled:opacity-50"
                  >
                    <FileText className="mt-0.5 h-4 w-4 shrink-0 text-[var(--brand)]" />
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-[var(--foreground)]">
                        {file.name}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[var(--subtle)]">
                        <span className="font-mono font-semibold text-[var(--muted)]">
                          {file.fileType}
                        </span>
                        {file.folder && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{file.folder}</span>
                          </>
                        )}
                        {file.jobNumber && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono text-[var(--brand)]">{file.jobNumber}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </button>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void sendAgentCommand(
                          `Parse and audit ${file.name} (fileId: ${file.fileId}) for missed scope, O&P, and code items.`,
                          { autoAttachJobContext: false }
                        )
                      }
                      className="min-h-[32px] rounded-md border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--foreground)] transition hover:border-[#dc2626] hover:text-[var(--brand)] disabled:opacity-45"
                    >
                      Audit Scope
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void sendAgentCommand(
                          `Generate the Supplement Report PDF for ${file.jobNumber || file.name} based on ${file.name} (fileId: ${file.fileId}) and save a Gmail draft.`,
                          { autoAttachJobContext: false }
                        )
                      }
                      className="min-h-[32px] rounded-md bg-[#dc2626] px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-[#b91c1c] disabled:opacity-45"
                    >
                      Generate PDF
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Discovered Open Jobs (Clickable -> triggers job & Xactimate match command) */}
        {liveEstimating.openJobs.length > 0 && (
          <section
            aria-labelledby="discovered-jobs-heading"
            className="rounded-xl border border-[var(--line)] bg-[var(--sidebar)] p-5"
          >
            <div className="flex items-center justify-between gap-2">
              <h3
                id="discovered-jobs-heading"
                className="text-sm font-semibold text-[var(--foreground)]"
              >
                Open Restoration Jobs
              </h3>
              <span className="font-mono text-xs tabular-nums text-[var(--subtle)]">
                {liveEstimating.openJobs.length} jobs · click to inspect
              </span>
            </div>

            <div className="mt-3 divide-y divide-[var(--line)] overflow-hidden rounded-lg border border-[var(--line)] bg-[var(--canvas)]">
              {liveEstimating.openJobs.map((job) => (
                <div
                  key={job.jobNumber}
                  className="flex flex-col justify-between gap-2 px-3.5 py-3 transition hover:bg-[var(--surface)] sm:flex-row sm:items-center"
                >
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void sendAgentCommand(
                        `Look up job ${job.jobNumber} (${job.customer}) and check its existing Change Orders and matching Xactimate estimate files.`,
                        { autoAttachJobContext: false }
                      )
                    }
                    className="flex min-w-0 flex-1 items-start gap-2.5 text-left disabled:opacity-50"
                  >
                    <Briefcase className="mt-0.5 h-4 w-4 shrink-0 text-[var(--brand)]" />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-[var(--brand)]">
                          {job.jobNumber}
                        </span>
                        <span className="truncate text-xs font-semibold text-[var(--foreground)]">
                          {job.customer}
                        </span>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[var(--subtle)]">
                        {job.estimator && <span>Estimator: {job.estimator}</span>}
                        {job.foreperson && <span>· PM: {job.foreperson}</span>}
                        {job.estimateAmount !== undefined && (
                          <span className="font-mono tabular-nums text-[var(--muted)]">
                            · {formatCurrency(job.estimateAmount)}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void sendAgentCommand(
                        `Generate the Supplement Report PDF for ${job.jobNumber} (${job.customer}) and save a Gmail draft.`,
                        { autoAttachJobContext: false }
                      )
                    }
                    className="min-h-[30px] shrink-0 rounded-md border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--foreground)] transition hover:border-[#dc2626] hover:text-[var(--brand)] disabled:opacity-45"
                  >
                    Supplement PDF
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Audit Findings & Supplement Items Table */}
        {(liveEstimating.findings.length > 0 ||
          liveEstimating.recommendedItems.length > 0 ||
          liveEstimating.estimatedSupplementTotal !== undefined) && (
          <section
            aria-labelledby="audit-findings-heading"
            className="rounded-xl border border-[var(--line)] bg-[var(--sidebar)] p-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3
                  id="audit-findings-heading"
                  className="text-sm font-semibold text-[var(--foreground)]"
                >
                  Audit Findings &amp; Supplement Scope
                  {activeJobLabel ? ` · ${activeJobLabel}` : ''}
                </h3>
                {liveEstimating.claimNumber && (
                  <p className="mt-0.5 font-mono text-xs text-[var(--muted)]">
                    Claim #{liveEstimating.claimNumber}
                  </p>
                )}
              </div>

              {liveEstimating.estimatedSupplementTotal !== undefined && (
                <div className="rounded-lg border border-[#dc2626]/40 bg-[var(--brand-soft)] px-3 py-1.5 text-right">
                  <div className="text-[10.5px] font-medium text-[var(--muted)]">
                    Estimated Supplement
                  </div>
                  <div className="font-mono text-sm font-bold tabular-nums text-[var(--foreground)]">
                    {formatCurrency(liveEstimating.estimatedSupplementTotal, true)}
                  </div>
                </div>
              )}
            </div>

            {liveEstimating.tradesDetected.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
                <Wrench className="h-3.5 w-3.5 text-[var(--muted)]" />
                <span className="text-[var(--subtle)]">Trades:</span>
                <span className="font-medium text-[var(--foreground)]">
                  {liveEstimating.tradesDetected.join(', ')}
                </span>
              </div>
            )}

            {liveEstimating.findings.length > 0 && (
              <ul className="mt-3 list-disc space-y-1.5 pl-4 text-xs leading-relaxed text-[var(--foreground)]">
                {liveEstimating.findings.map((finding, idx) => (
                  <li key={idx}>{finding}</li>
                ))}
              </ul>
            )}

            {liveEstimating.recommendedItems.length > 0 && (
              <div className="mt-4 overflow-x-auto rounded-lg border border-[var(--line)] bg-[var(--canvas)]">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--line)] bg-[var(--surface)] text-[var(--muted)]">
                      <th className="px-3 py-2 font-semibold">Room</th>
                      <th className="px-3 py-2 font-semibold">Code</th>
                      <th className="px-3 py-2 font-semibold">Description</th>
                      <th className="px-3 py-2 text-right font-semibold">Qty</th>
                      <th className="px-3 py-2 text-right font-semibold">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--line)]">
                    {liveEstimating.recommendedItems.map((item, idx) => (
                      <tr key={idx}>
                        <td className="px-3 py-2 text-[var(--muted)]">{item.room}</td>
                        <td className="px-3 py-2 font-mono text-[var(--brand)]">
                          {item.selector || '—'}
                        </td>
                        <td className="px-3 py-2 text-[var(--foreground)]">
                          <div>{item.description}</div>
                          {item.justification && (
                            <div className="mt-0.5 text-[11px] text-[var(--subtle)]">
                              {item.justification}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-[var(--muted)]">
                          {item.quantity} {item.unit}
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-[var(--foreground)]">
                          {formatCurrency(item.total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="mt-4 flex flex-wrap gap-2 border-t border-[var(--line)] pt-3.5">
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void sendAgentCommand(
                    `Generate the Supplement Report PDF${activeJobLabel ? ` for ${activeJobLabel}` : ''}${liveEstimating.auditId ? ` using Audit ID ${liveEstimating.auditId}` : ''} and save a Gmail draft to the adjuster and CC DASH.`
                  )
                }
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#dc2626] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#b91c1c] disabled:opacity-45"
              >
                <FileText className="h-3.5 w-3.5" />
                <span>Generate Supplement PDF &amp; Save Gmail Draft</span>
              </button>
            </div>
          </section>
        )}

        {/* Live Supplement PDF Preview */}
        <section
          aria-labelledby="supp-pdf-preview-heading"
          className="flex min-h-[320px] flex-1 flex-col overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--sidebar)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] px-4 py-3">
            <div className="flex min-w-0 items-center gap-2">
              <FileText className="h-4 w-4 shrink-0 text-[var(--brand)]" />
              <h3
                id="supp-pdf-preview-heading"
                className="truncate text-xs font-semibold text-[var(--foreground)]"
              >
                Live Supplement PDF Preview
                {activeJobLabel ? ` · ${activeJobLabel}` : ''}
              </h3>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {liveEstimating.supplementSheetUrl && (
                <a
                  href={liveEstimating.supplementSheetUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-[var(--muted)] hover:text-[var(--foreground)]"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  <span>Supplement Sheet</span>
                </a>
              )}
              {suppPdfUrl && (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void sendAgentCommand(
                        `Save a Gmail draft attaching the Supplement Report PDF${activeJobLabel ? ` for ${activeJobLabel}` : ''} to the adjuster and CC DASH.`
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--foreground)] transition hover:border-[#dc2626]"
                  >
                    <Mail className="h-3 w-3 text-[var(--brand)]" />
                    <span>Draft Adjuster Email</span>
                  </button>
                  <a
                    href={suppPdfUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--brand)] hover:underline"
                  >
                    <span>Open PDF</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </>
              )}
            </div>
          </div>

          {suppPreviewUrl ? (
            <div className="relative flex-1 bg-[var(--canvas)]">
              <iframe
                title={`Supplement Report PDF Preview${activeJobLabel ? ` for ${activeJobLabel}` : ''}`}
                src={suppPreviewUrl}
                className="h-full min-h-[400px] w-full border-0"
                allow="autoplay"
              />
            </div>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center px-6 py-10 text-center">
              <Sparkles className="h-7 w-7 text-[var(--subtle)] opacity-60" />
              <p className="mt-2.5 text-xs font-medium text-[var(--foreground)]">
                {hasResults
                  ? 'Generate a Supplement Report PDF to preview it live here'
                  : 'Run any one-tap scan above or ask the assistant to audit an estimate'}
              </p>
              <p className="mt-1 max-w-sm text-[11px] leading-relaxed text-[var(--muted)]">
                Discovered open jobs, Xactimate files, scope omissions, and generated Supplement PDFs sync here automatically from chat.
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
