import React, { useMemo, useState } from 'react';
import {
  Copy,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  Mail,
  MessageSquare,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { toDrivePreviewUrl } from '../services/artifactExtractor';
import type { DocumentType, SavedDocument } from '../types/operations';

type VaultFilter = 'all' | DocumentType;

const FILTER_TABS: { id: VaultFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'co_pdf', label: 'CO PDF' },
  { id: 'supplement_pdf', label: 'Supplement PDF' },
  { id: 'workbook', label: 'Workbook' },
  { id: 'gmail_draft', label: 'Gmail Draft' },
];

const DOC_TYPE_LABELS: Record<DocumentType, string> = {
  co_pdf: 'CO PDF',
  supplement_pdf: 'Supplement PDF',
  workbook: 'Workbook',
  gmail_draft: 'Gmail Draft',
};

export const DocumentVault: React.FC = () => {
  const {
    documents,
    removeDocument,
    activePreviewDoc,
    openDocumentPreview,
    closeDocumentPreview,
    prefillChatCommand,
    sendAgentCommand,
    busy,
    showToast,
  } = useApp();

  const [docFilter, setDocFilter] = useState<VaultFilter>('all');

  const filteredDocs = useMemo(() => {
    return documents.filter((doc) => docFilter === 'all' || doc.type === docFilter);
  }, [documents, docFilter]);

  const countsByFilter = useMemo(() => {
    const counts: Record<VaultFilter, number> = {
      all: documents.length,
      co_pdf: 0,
      supplement_pdf: 0,
      workbook: 0,
      gmail_draft: 0,
    };
    documents.forEach((d) => {
      counts[d.type] += 1;
    });
    return counts;
  }, [documents]);

  const handleCopyUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      showToast('Link copied to clipboard.', 'success');
    } catch {
      showToast('Clipboard access unavailable in this browser context.', 'error');
    }
  };

  const handleAskAssistant = (doc: SavedDocument) => {
    if (doc.type === 'co_pdf' || doc.type === 'supplement_pdf') {
      prefillChatCommand(`Draft an email attaching "${doc.label}" and CC DASH`);
    } else if (doc.type === 'workbook') {
      prefillChatCommand(
        `Check the latest Change Orders and Master B9 contract total in "${doc.label}"`
      );
    } else {
      prefillChatCommand(`Review or send the Gmail draft for "${doc.label}"`);
    }
  };

  return (
    <div className="flex flex-1 flex-col overflow-y-auto bg-[var(--canvas)] px-4 py-5 sm:px-6">
      <div className="mx-auto flex w-full max-w-[960px] flex-1 flex-col gap-5">
        {/* Live Inline PDF Preview Pane (when user clicks Preview on any Drive PDF) */}
        {activePreviewDoc && (
          <section
            aria-labelledby="vault-live-preview-heading"
            className="overflow-hidden rounded-xl border border-[#dc2626]/40 bg-[var(--sidebar)]"
          >
            <div className="flex items-center justify-between gap-3 border-b border-[var(--line)] px-4 py-2.5">
              <div className="flex min-w-0 items-center gap-2">
                <Eye className="h-4 w-4 shrink-0 text-[var(--brand)]" />
                <h2
                  id="vault-live-preview-heading"
                  className="truncate text-xs font-semibold text-[var(--foreground)]"
                >
                  Preview: {activePreviewDoc.label}
                </h2>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <a
                  href={activePreviewDoc.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--brand)] hover:underline"
                >
                  <span>Open in Drive</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
                <button
                  type="button"
                  onClick={closeDocumentPreview}
                  aria-label="Close document preview"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--muted)] transition hover:bg-[var(--surface)] hover:text-[var(--foreground)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="bg-[var(--canvas)]">
              <iframe
                title={`Document Preview: ${activePreviewDoc.label}`}
                src={activePreviewDoc.previewUrl}
                className="h-[380px] w-full border-0"
                allow="autoplay"
              />
            </div>
          </section>
        )}

        {/* Interactive Document Vault */}
        <section
          aria-labelledby="document-vault-heading"
          className="flex flex-1 flex-col rounded-xl border border-[var(--line)] bg-[var(--sidebar)] p-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2
                id="document-vault-heading"
                className="text-base font-semibold tracking-tight text-[var(--foreground)]"
              >
                Interactive Document Vault
              </h2>
              <p className="mt-1 text-xs text-[var(--muted)]">
                Every Change Order PDF, Supplement Report, Job Workbook, and Gmail Draft returned in chat is captured here automatically.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs tabular-nums text-[var(--subtle)]">
                {filteredDocs.length} of {documents.length}
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void sendAgentCommand(
                    'List all open Fort Wayne restoration jobs and their existing Change Order workbooks and PDFs.',
                    { autoAttachJobContext: false }
                  )
                }
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-1 text-xs font-semibold text-[var(--foreground)] transition hover:border-[#dc2626] hover:bg-[var(--hover)] disabled:opacity-45"
              >
                <Sparkles className="h-3.5 w-3.5 text-[var(--brand)]" />
                <span>Refresh Jobs via Chat</span>
              </button>
            </div>
          </div>

          {/* Filter Tabs */}
          <div
            role="tablist"
            aria-label="Filter documents by type"
            className="mt-4 flex flex-wrap items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--canvas)] p-1"
          >
            {FILTER_TABS.map((tab) => {
              const active = docFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setDocFilter(tab.id)}
                  className={`min-h-[32px] rounded-md px-2.5 py-1 text-xs font-semibold transition whitespace-nowrap ${
                    active
                      ? 'bg-[var(--surface)] text-[var(--foreground)]'
                      : 'text-[var(--muted)] hover:text-[var(--foreground)]'
                  }`}
                >
                  {tab.label}{' '}
                  <span className="ml-1 font-mono text-[11px] tabular-nums text-[var(--subtle)]">
                    {countsByFilter[tab.id]}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Documents List */}
          <div className="mt-4 flex-1">
            {filteredDocs.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[var(--line)] bg-[var(--canvas)] px-4 py-10 text-center">
                <p className="text-sm font-medium text-[var(--foreground)]">
                  {documents.length === 0
                    ? 'No documents captured yet'
                    : 'No documents in this category'}
                </p>
                <p className="mx-auto mt-1 max-w-md text-xs text-[var(--muted)]">
                  {documents.length === 0
                    ? 'Ask the assistant to look up a job, generate a Change Order PDF, or run a Supplement Report — every link will appear here with instant preview and one-tap follow-up.'
                    : 'Switch back to the All tab to see all captured documents.'}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[var(--line)] overflow-hidden rounded-lg border border-[var(--line)] bg-[var(--canvas)]">
                {filteredDocs.map((doc) => {
                  const Icon =
                    doc.type === 'workbook'
                      ? FileSpreadsheet
                      : doc.type === 'gmail_draft'
                        ? Mail
                        : FileText;
                  const canPreview = Boolean(doc.previewUrl || toDrivePreviewUrl(doc.url));
                  const dateLabel = new Date(doc.createdAt).toLocaleString([], {
                    month: 'short',
                    day: 'numeric',
                    hour: 'numeric',
                    minute: '2-digit',
                  });

                  return (
                    <div
                      key={doc.id}
                      className="flex flex-col justify-between gap-3 px-4 py-3.5 transition hover:bg-[var(--surface)]"
                    >
                      <div className="flex min-w-0 items-start gap-3">
                        <Icon
                          className={`mt-0.5 h-4 w-4 shrink-0 ${
                            doc.type === 'co_pdf' || doc.type === 'supplement_pdf'
                              ? 'text-[var(--brand)]'
                              : 'text-[var(--muted)]'
                          }`}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-medium text-[var(--foreground)]">
                            {doc.label}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[var(--subtle)]">
                            <span>{DOC_TYPE_LABELS[doc.type]}</span>
                            {doc.jobNumber && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono">{doc.jobNumber}</span>
                              </>
                            )}
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">{dateLabel}</span>
                          </div>
                        </div>
                      </div>

                      {/* One-Tap Card Actions: Preview, Ask Assistant, Open, Copy, Remove */}
                      <div className="flex flex-wrap items-center gap-1.5 pl-7">
                        {canPreview && (
                          <button
                            type="button"
                            onClick={() => openDocumentPreview(doc)}
                            className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-[#dc2626] bg-[var(--brand-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--foreground)] transition hover:bg-[#dc2626] hover:text-white"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>Preview</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleAskAssistant(doc)}
                          className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--sidebar)] px-2.5 py-1 text-xs font-semibold text-[var(--foreground)] transition hover:border-[#dc2626] hover:text-[var(--brand)]"
                        >
                          <MessageSquare className="h-3.5 w-3.5 text-[var(--brand)]" />
                          <span>Ask Agent</span>
                        </button>
                        <a
                          href={doc.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg bg-[#dc2626] px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-[#b91c1c]"
                        >
                          <span>Open</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                        <button
                          type="button"
                          onClick={() => void handleCopyUrl(doc.url)}
                          aria-label={`Copy link for ${doc.label}`}
                          className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[var(--line)] bg-[var(--sidebar)] px-2.5 py-1 text-xs font-medium text-[var(--muted)] transition hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
                        >
                          <Copy className="h-3 w-3" />
                          <span>Copy</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            removeDocument(doc.id);
                            showToast('Removed document from local vault.', 'info');
                          }}
                          aria-label={`Remove ${doc.label} from vault`}
                          className="inline-flex h-[32px] w-[32px] items-center justify-center rounded-lg text-[var(--subtle)] transition hover:bg-[var(--sidebar)] hover:text-[var(--brand)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
