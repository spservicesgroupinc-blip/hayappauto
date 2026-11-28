import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUp,
  Briefcase,
  Calculator,
  Check,
  ChevronDown,
  ChevronUp,
  Cpu,
  Eye,
  FileSpreadsheet,
  FileText,
  Mail,
  Mic,
  MicOff,
  Search,
  Sparkles,
  Square,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { HaysLogo } from '../components/HaysLogo';
import { renderRichMarkdown } from '../services/markdownParser';
import { extractDriveFileId, toDrivePreviewUrl } from '../services/artifactExtractor';
import { formatShortModelName } from '../services/agentClient';
import { useVoiceDictation } from '../hooks/useVoiceDictation';
import type { ChatMessage, DocumentType, ToolTraceItem } from '../types/operations';

interface StarterAction {
  label: string;
  mode: 'prefill' | 'send';
  text: string;
  icon: React.ComponentType<{ className?: string }>;
}

const STARTER_CHIPS: StarterAction[] = [
  {
    label: 'List Open Jobs',
    mode: 'send',
    text: 'List all open Fort Wayne restoration jobs with Job #, Customer, Estimator, PM, and Estimate Amount.',
    icon: Search,
  },
  {
    label: 'New Change Order',
    mode: 'prefill',
    text: 'Create a change order for ',
    icon: FileText,
  },
  {
    label: 'List Xactimate Files',
    mode: 'send',
    text: 'List all Xactimate files in Google Drive with exact file IDs and formats.',
    icon: Calculator,
  },
  {
    label: 'Scan & Audit Scope',
    mode: 'send',
    text: 'Scan all open jobs and match Xactimate estimate files for potential supplement audits.',
    icon: Sparkles,
  },
];

const SLASH_COMMANDS = [
  {
    cmd: '/jobs',
    label: 'List all open Fort Wayne jobs',
    insert: 'List all open restoration jobs with Job #, Customer, Estimator, and Estimate Amount.',
  },
  { cmd: '/lookup', label: 'Look up a specific job & CO tabs', insert: 'Look up job ' },
  {
    cmd: '/co',
    label: 'Create Change Order PDF',
    insert:
      'Create a change order for [JOB # or Customer] for +$[AMOUNT] — [SCOPE] and draft the email to the client and CC DASH',
  },
  {
    cmd: '/b9',
    label: 'Update Original Contract Sum (Master B9)',
    insert: 'Update the original signed contract sum (Master B9) to $',
  },
  {
    cmd: '/draft-co',
    label: 'Save Gmail Draft of Change Order (CC DASH)',
    insert: 'Draft email of the change order to the client and CC DASH',
  },
  {
    cmd: '/xact-files',
    label: 'List Xactimate Drive files',
    insert: 'List all Xactimate files in Drive',
  },
  {
    cmd: '/xact-audit',
    label: 'Audit & compare estimates for missed scope',
    insert:
      'Parse and audit the Xactimate estimate for missed scope, O&P, and code items for ',
  },
  {
    cmd: '/supplement',
    label: 'Generate Supplement Report PDF',
    insert:
      'Generate the Supplement Report PDF and save a Gmail draft to the adjuster and CC DASH',
  },
];

function formatDurationSeconds(ms: number): string {
  return `${(Math.max(0, ms) / 1000).toFixed(1)}s`;
}

const ToolTraceBar: React.FC<{
  toolTrace?: ToolTraceItem[];
  modelUsed?: string;
}> = ({ toolTrace, modelUsed }) => {
  const trace = toolTrace ?? [];
  const shortModel = formatShortModelName(modelUsed);
  const [expanded, setExpanded] = useState(false);

  if (trace.length === 0 && !shortModel) return null;

  const totalMs = trace.reduce((sum, item) => sum + (item.durationMs || 0), 0);
  const okCount = trace.filter((t) => t.ok).length;
  const failCount = trace.length - okCount;
  const showInlinePills = trace.length > 0 && trace.length <= 3;

  return (
    <div
      data-testid="tool-trace-bar"
      className="mt-2.5 flex flex-col gap-1.5"
    >
      <div className="flex flex-wrap items-center gap-1.5">
        {showInlinePills ? (
          trace.map((item, idx) => (
            <button
              key={`${item.tool}-${idx}`}
              type="button"
              onClick={() => setExpanded((v) => !v)}
              title={item.summary || `${item.tool} (${formatDurationSeconds(item.durationMs)})`}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[11px] tabular-nums transition ${
                item.ok
                  ? 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--foreground)]'
                  : 'border-[var(--error-border)] bg-[var(--error-bg)] text-[var(--brand)]'
              }`}
            >
              {item.ok ? (
                <Check className="h-3 w-3 shrink-0 text-[var(--success)]" />
              ) : (
                <X className="h-3 w-3 shrink-0 text-[var(--brand)]" />
              )}
              <span>{item.tool}</span>
              <span className="opacity-70">({formatDurationSeconds(item.durationMs)})</span>
            </button>
          ))
        ) : trace.length > 3 ? (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--line)] bg-[var(--surface)] px-2.5 py-0.5 font-mono text-[11px] tabular-nums text-[var(--muted)] transition hover:text-[var(--foreground)]"
          >
            <Wrench className="h-3 w-3 shrink-0 text-[var(--brand)]" />
            <span>
              {okCount}/{trace.length} tools ({formatDurationSeconds(totalMs)})
              {failCount > 0 ? ` · ${failCount} failed` : ''}
            </span>
            {expanded ? (
              <ChevronUp className="h-3 w-3 shrink-0" />
            ) : (
              <ChevronDown className="h-3 w-3 shrink-0" />
            )}
          </button>
        ) : null}

        {shortModel && (
          <span
            data-testid="model-badge"
            className="inline-flex items-center gap-1 rounded-md border border-[var(--line)] bg-transparent px-2 py-0.5 font-mono text-[10.5px] text-[var(--subtle)]"
          >
            <Cpu className="h-3 w-3 shrink-0" />
            <span>{shortModel}</span>
          </span>
        )}
      </div>

      {expanded && trace.length > 0 && (
        <div className="rounded-lg border border-[var(--line)] bg-[var(--sidebar)] px-3 py-2 text-[11px]">
          <div className="space-y-1">
            {trace.map((item, idx) => (
              <div
                key={`${item.tool}-detail-${idx}`}
                className="flex items-center justify-between gap-3 font-mono"
              >
                <div className="flex min-w-0 items-center gap-1.5">
                  {item.ok ? (
                    <Check className="h-3 w-3 shrink-0 text-[var(--success)]" />
                  ) : (
                    <X className="h-3 w-3 shrink-0 text-[var(--brand)]" />
                  )}
                  <span className="truncate font-semibold text-[var(--foreground)]">
                    {item.tool}
                  </span>
                  {item.summary && (
                    <span className="truncate text-[var(--muted)]">— {item.summary}</span>
                  )}
                </div>
                <span className="shrink-0 tabular-nums text-[var(--subtle)]">
                  {formatDurationSeconds(item.durationMs)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

const MessageRow: React.FC<{
  message: ChatMessage;
  onQuickSend: (text: string) => void;
  onPreviewPdf: (url: string, type: DocumentType, label: string) => void;
  onOpenSettings: () => void;
  onOpenHelp: () => void;
}> = React.memo(({ message, onQuickSend, onPreviewPdf, onOpenSettings, onOpenHelp }) => {
  const parsed = useMemo(
    () => (message.role === 'assistant' ? renderRichMarkdown(message.text) : null),
    [message.role, message.text]
  );

  if (message.role === 'user') {
    return (
      <div className="flex w-full flex-col items-end">
        <div className="max-w-[90%] rounded-2xl rounded-br-sm bg-[var(--surface)] px-4 py-2.5 text-sm leading-relaxed text-[var(--foreground)] sm:max-w-[82%]">
          <div className="whitespace-pre-wrap break-words">{message.text}</div>
        </div>
        <span className="mt-1 px-1 text-[11px] tabular-nums text-[var(--subtle)]">
          {message.timestamp}
        </span>
      </div>
    );
  }

  if (message.role === 'error') {
    const info = message.errorInfo;
    return (
      <div className="flex w-full items-start gap-3">
        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--error-bg)] text-[var(--brand)]">
          <AlertCircle className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1 rounded-xl border border-[var(--error-border)] bg-[var(--error-bg)] p-4 text-xs leading-relaxed text-[var(--error-text)]">
          <div className="text-sm font-semibold text-[var(--brand)]">
            {info?.title || 'Connection Error'}
          </div>
          <p className="mt-1 opacity-95">{info?.details || message.text}</p>
          <ToolTraceBar toolTrace={message.toolTrace} />
          <div className="mt-3.5 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onOpenSettings}
              className="min-h-[34px] rounded-lg bg-[var(--foreground)] px-3 py-1.5 text-xs font-semibold text-[var(--canvas)] transition hover:opacity-90"
            >
              Open Settings
            </button>
            <button
              type="button"
              onClick={onOpenHelp}
              className="min-h-[34px] rounded-lg bg-[#dc2626] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#b91c1c]"
            >
              Deployment &amp; Env Setup
            </button>
          </div>
        </div>
      </div>
    );
  }

  const allPdfs = [...(parsed?.pdfUrls ?? []), ...(parsed?.supplementPdfUrls ?? [])];
  const hasActions =
    allPdfs.length > 0 || (parsed?.sheetUrls.length ?? 0) > 0 || (parsed?.draftUrls.length ?? 0) > 0;
  const hasCoPdf = (parsed?.pdfUrls.length ?? 0) > 0;
  const hasSupplementPdf = (parsed?.supplementPdfUrls.length ?? 0) > 0;

  return (
    <div className="flex w-full items-start gap-3">
      <div className="mt-1 flex h-7 w-7 shrink-0 items-center justify-center text-[var(--foreground)]">
        <HaysLogo width={22} height={15} />
      </div>

      <div className="min-w-0 flex-1">
        <div
          className="hs-markdown"
          dangerouslySetInnerHTML={{ __html: parsed?.html ?? '' }}
        />

        {hasActions && (
          <div className="mt-3 flex flex-wrap gap-2 border-t border-[var(--line)] pt-3">
            {parsed?.pdfUrls.map((url, idx) => (
              <React.Fragment key={url}>
                {toDrivePreviewUrl(url) && (
                  <button
                    type="button"
                    onClick={() =>
                      onPreviewPdf(
                        url,
                        'co_pdf',
                        `Change Order PDF${parsed.pdfUrls.length > 1 ? ` #${idx + 1}` : ''}`
                      )
                    }
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#dc2626] bg-[var(--brand-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--foreground)] transition hover:bg-[#dc2626] hover:text-white"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>Preview PDF</span>
                  </button>
                )}
                <a
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#dc2626] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#b91c1c]"
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>Open Draft PDF{parsed.pdfUrls.length > 1 ? ` #${idx + 1}` : ''}</span>
                </a>
              </React.Fragment>
            ))}
            {parsed?.supplementPdfUrls.map((url, idx) => (
              <React.Fragment key={url}>
                {toDrivePreviewUrl(url) && (
                  <button
                    type="button"
                    onClick={() =>
                      onPreviewPdf(
                        url,
                        'supplement_pdf',
                        `Supplement Report PDF${parsed.supplementPdfUrls.length > 1 ? ` #${idx + 1}` : ''}`
                      )
                    }
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#dc2626] bg-[var(--brand-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--foreground)] transition hover:bg-[#dc2626] hover:text-white"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>Preview Supplement</span>
                  </button>
                )}
                <a
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[#dc2626] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#b91c1c]"
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>
                    Open Supplement PDF
                    {parsed.supplementPdfUrls.length > 1 ? ` #${idx + 1}` : ''}
                  </span>
                </a>
              </React.Fragment>
            ))}
            {parsed?.sheetUrls.map((url) => (
              <a
                key={url}
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--foreground)] transition hover:bg-[var(--hover)]"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>Open Workbook</span>
              </a>
            ))}
            {parsed?.draftUrls.map((url) => (
              <a
                key={url}
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[var(--line)] bg-transparent px-3 py-1.5 text-xs font-semibold text-[var(--foreground)] transition hover:bg-[var(--surface)]"
              >
                <Mail className="h-3.5 w-3.5" />
                <span>Open Gmail Drafts</span>
              </a>
            ))}
          </div>
        )}

        {hasCoPdf && (
          <div className="mt-2.5 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                onQuickSend('Draft email of that change order to the client and CC DASH')
              }
              className="min-h-[32px] rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--foreground)] transition hover:border-[#dc2626] hover:text-[var(--brand)]"
            >
              Draft Email to Client (CC DASH)
            </button>
            <button
              type="button"
              onClick={() => onQuickSend('Send that change order to the client and CC DASH')}
              className="min-h-[32px] rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--foreground)] transition hover:border-[#dc2626] hover:text-[var(--brand)]"
            >
              Send Email Now (CC DASH)
            </button>
          </div>
        )}

        {hasSupplementPdf && (
          <div className="mt-2.5 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                onQuickSend(
                  'Save a Gmail draft of that Supplement Report PDF to the adjuster and CC DASH'
                )
              }
              className="min-h-[32px] rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--foreground)] transition hover:border-[#dc2626] hover:text-[var(--brand)]"
            >
              Draft Supplement Email to Adjuster (CC DASH)
            </button>
          </div>
        )}

        {/* Live Tool Execution Badges & Model Badge */}
        <ToolTraceBar toolTrace={message.toolTrace} modelUsed={message.modelUsed} />

        <span className="mt-1.5 inline-block text-[11px] tabular-nums text-[var(--subtle)]">
          {message.timestamp}
        </span>
      </div>
    </div>
  );
});

MessageRow.displayName = 'MessageRow';

interface ChatWorkspaceProps {
  isSplitView?: boolean;
}

export const ChatWorkspace: React.FC<ChatWorkspaceProps> = ({ isSplitView = false }) => {
  const {
    activeSession,
    chatDraft,
    setChatDraft,
    chatFocusTick,
    busy,
    workingStep,
    sendAgentCommand,
    stopAgentCommand,
    clearActiveSessionMessages,
    activeJobContext,
    dismissActiveJobContext,
    openDocumentPreview,
    setActiveBoard,
    setActiveWorkspace,
    openConfirm,
    setSettingsOpen,
    setHelpOpen,
    showToast,
  } = useApp();

  const feedRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [slashMenuOpen, setSlashMenuOpen] = useState(false);

  const { isListening, interimText, toggleListening, stopListening } = useVoiceDictation({
    onTranscript: (spoken) => {
      setChatDraft((prev) => {
        const trimmed = prev.trim();
        return trimmed ? `${trimmed} ${spoken}` : spoken;
      });
    },
    onError: (msg) => showToast(msg, 'error'),
  });

  const messages = activeSession?.messages ?? [];
  const isEmpty = messages.length === 0 && !busy;

  useEffect(() => {
    if (feedRef.current) {
      feedRef.current.scrollTop = feedRef.current.scrollHeight;
    }
  }, [messages.length, busy, workingStep]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [chatDraft]);

  useEffect(() => {
    if (chatFocusTick > 0) {
      textareaRef.current?.focus();
    }
  }, [chatFocusTick]);

  const filteredSlashCommands = useMemo(() => {
    if (!chatDraft.startsWith('/')) return [];
    const needle = chatDraft.trim().toLowerCase();
    return SLASH_COMMANDS.filter(
      (c) => c.cmd.startsWith(needle) || c.label.toLowerCase().includes(needle.slice(1))
    );
  }, [chatDraft]);

  useEffect(() => {
    setSlashMenuOpen(chatDraft.startsWith('/') && filteredSlashCommands.length > 0);
  }, [chatDraft, filteredSlashCommands.length]);

  const handleSubmit = async () => {
    const text = chatDraft.trim();
    if (!text || busy) return;
    if (isListening) stopListening();
    setChatDraft('');
    setSlashMenuOpen(false);
    await sendAgentCommand(text, { autoAttachJobContext: true, focusChatOnMobile: true });
  };

  const handleStarter = (chip: StarterAction) => {
    if (chip.mode === 'send') {
      void sendAgentCommand(chip.text, { autoAttachJobContext: false });
    } else {
      setChatDraft(chip.text);
      textareaRef.current?.focus();
    }
  };

  const handlePreviewFromChat = (url: string, type: DocumentType, label: string) => {
    const fileId = extractDriveFileId(url) || undefined;
    const previewUrl = toDrivePreviewUrl(url) || undefined;
    openDocumentPreview({ label, url, fileId, previewUrl, type });
    if (type === 'co_pdf') {
      setActiveBoard('change-orders');
      setActiveWorkspace('change-orders');
    } else if (type === 'supplement_pdf') {
      setActiveBoard('estimating');
      setActiveWorkspace('estimating');
    } else {
      setActiveBoard('vault');
      setActiveWorkspace('vault');
    }
  };

  const handleClearThread = () => {
    openConfirm({
      title: 'Reset Current Thread?',
      description:
        'Clears visible messages in this thread and starts a fresh conversation session. Saved Drive workbooks, PDFs, and Document Vault items remain untouched.',
      confirmLabel: 'Reset Thread',
      destructive: true,
      onConfirm: () => clearActiveSessionMessages(),
    });
  };

  const maxContainerClass = isSplitView ? 'max-w-[640px]' : 'max-w-[780px]';

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-[var(--canvas)]">
      {/* Subtle Session Context Bar when messages exist */}
      {!isEmpty && (
        <div className="flex h-[46px] shrink-0 items-center justify-between gap-3 border-b border-[var(--line)] px-4 sm:px-5">
          <div className="flex min-w-0 items-center gap-2 text-xs text-[var(--subtle)]">
            <span className="truncate font-medium text-[var(--foreground)]">
              {activeSession?.title}
            </span>
          </div>
          <button
            type="button"
            onClick={handleClearThread}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium text-[var(--muted)] transition hover:bg-[var(--surface)] hover:text-[var(--foreground)]"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Reset Thread</span>
          </button>
        </div>
      )}

      {/* Conversation Stage */}
      <div className={`flex min-h-0 flex-1 flex-col ${isEmpty ? 'justify-center pb-[4vh]' : ''}`}>
        <div
          ref={feedRef}
          className={`overflow-y-auto px-4 sm:px-6 ${isEmpty ? 'py-5' : 'flex-1 py-5'}`}
        >
          <div
            role="log"
            aria-label="Operations conversation"
            aria-live="polite"
            className={`mx-auto flex w-full flex-col gap-6 ${maxContainerClass}`}
          >
            {isEmpty ? (
              <div className="flex flex-col items-center text-center">
                <div className="mb-4 text-[var(--foreground)]">
                  <HaysLogo width={54} height={35} />
                </div>
                <p className="text-[11px] font-semibold tracking-[0.16em] text-[var(--subtle)]">
                  HAYS+SONS · FORT WAYNE
                </p>
                <h2 className="mt-2 max-w-md text-balance text-xl font-semibold tracking-tight text-[var(--foreground)] sm:text-[26px]">
                  Speak or type any restoration workflow
                </h2>
                <p className="mt-2 max-w-md text-xs leading-relaxed text-[var(--muted)] sm:text-sm">
                  Create change orders, preview PDFs, audit Xactimate estimates, generate supplements, and draft client or adjuster emails — all from one conversation.
                </p>
              </div>
            ) : (
              <>
                {messages.map((msg) => (
                  <MessageRow
                    key={msg.id}
                    message={msg}
                    onQuickSend={(text) => void sendAgentCommand(text)}
                    onPreviewPdf={handlePreviewFromChat}
                    onOpenSettings={() => setSettingsOpen(true)}
                    onOpenHelp={() => setHelpOpen(true)}
                  />
                ))}

                {busy && (
                  <div
                    className="flex w-full items-center justify-between gap-3 rounded-xl border border-[var(--line)] bg-[var(--surface)]/70 px-3.5 py-2.5"
                    role="status"
                    aria-live="polite"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-6 w-6 shrink-0 items-center justify-center">
                        <span className="h-4 w-4 animate-spin rounded-full border-2 border-[var(--line)] border-t-[#dc2626]" />
                      </div>
                      <div className="truncate text-xs font-medium text-[var(--muted)] sm:text-sm">
                        {workingStep}
                      </div>
                    </div>
                    <button
                      type="button"
                      data-testid="inline-stop-btn"
                      onClick={stopAgentCommand}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#dc2626]/60 bg-[var(--brand-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--foreground)] transition hover:bg-[#dc2626] hover:text-white"
                    >
                      <Square className="h-3 w-3 fill-current" />
                      <span>Stop</span>
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* Composer Area */}
        <div className="shrink-0 px-4 pt-2 pb-[max(14px,env(safe-area-inset-bottom))] sm:px-6">
          <div className={`relative mx-auto w-full ${maxContainerClass}`}>
            {/* Slash Command Menu */}
            {slashMenuOpen && (
              <div
                role="listbox"
                aria-label="Slash command shortcuts"
                className="absolute right-0 bottom-full left-0 z-20 mb-2 overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--canvas)] shadow-xl"
              >
                <div className="border-b border-[var(--line)] px-3.5 py-2 text-[11px] font-medium text-[var(--subtle)]">
                  Quick Slash Commands
                </div>
                <div className="max-h-56 overflow-y-auto py-1">
                  {filteredSlashCommands.map((item) => (
                    <button
                      key={item.cmd}
                      type="button"
                      role="option"
                      aria-selected={false}
                      onClick={() => {
                        setChatDraft(item.insert);
                        setSlashMenuOpen(false);
                        textareaRef.current?.focus();
                      }}
                      className="flex w-full items-center justify-between gap-3 px-3.5 py-2 text-left text-xs transition hover:bg-[var(--surface)]"
                    >
                      <span className="font-mono font-semibold text-[var(--brand)]">{item.cmd}</span>
                      <span className="truncate text-[var(--muted)]">{item.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Composer Box */}
            <div
              className={`rounded-2xl border bg-[var(--surface)] px-3.5 pt-2.5 pb-2.5 transition-colors ${
                isListening
                  ? 'border-[#dc2626]'
                  : 'border-[var(--line)] focus-within:border-[var(--control-line)]'
              }`}
            >
              {/* Auto-Tracked Active Job Context Pill + Live Voice Recording Status */}
              {(activeJobContext || isListening) && (
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] pb-2">
                  {activeJobContext ? (
                    <div
                      data-testid="active-job-pill"
                      className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-[#dc2626]/40 bg-[var(--brand-soft)] px-2.5 py-0.5 text-xs text-[var(--foreground)]"
                    >
                      <Briefcase className="h-3 w-3 shrink-0 text-[var(--brand)]" />
                      <span className="font-mono font-semibold text-[var(--brand)]">
                        {activeJobContext.jobNumber}
                      </span>
                      {activeJobContext.customer && (
                        <span className="truncate text-[var(--muted)]">
                          · {activeJobContext.customer}
                        </span>
                      )}
                      {activeJobContext.coTab && (
                        <span className="font-mono text-[10.5px] text-[var(--subtle)]">
                          ({activeJobContext.coTab})
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={dismissActiveJobContext}
                        aria-label={`Dismiss active job ${activeJobContext.jobNumber}`}
                        className="ml-0.5 inline-flex h-4 w-4 items-center justify-center rounded-full text-[var(--muted)] transition hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ) : (
                    <span />
                  )}

                  {isListening && (
                    <div
                      role="status"
                      aria-live="polite"
                      className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--brand)]"
                    >
                      <span className="relative flex h-2.5 w-2.5">
                        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#ef4444] opacity-75" />
                        <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#dc2626]" />
                      </span>
                      <span>
                        Listening{interimText ? `: "${interimText}"` : '… speak command'}
                      </span>
                    </div>
                  )}
                </div>
              )}

              <label htmlFor="ops-chat-input" className="sr-only">
                Message Hays+Sons Operations Assistant
              </label>
              <textarea
                id="ops-chat-input"
                ref={textareaRef}
                rows={2}
                value={chatDraft}
                onChange={(e) => setChatDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSubmit();
                  }
                  if (e.key === 'Escape' && slashMenuOpen) {
                    setSlashMenuOpen(false);
                  }
                }}
                placeholder={
                  activeJobContext
                    ? `Follow up on ${activeJobContext.jobNumber} — or tap the mic to dictate…`
                    : 'Tell Hays Assistant what to do — or tap the mic to dictate hands-free'
                }
                className="block max-h-[140px] min-h-[44px] w-full resize-none bg-transparent text-sm leading-relaxed text-[var(--foreground)] placeholder:text-[var(--subtle)] outline-none sm:text-[15px]"
              />

              <div className="mt-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setChatDraft('/');
                      textareaRef.current?.focus();
                    }}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[var(--line)] px-2.5 py-1 text-xs font-medium text-[var(--muted)] transition hover:bg-[var(--hover)] hover:text-[var(--foreground)]"
                  >
                    <span className="font-mono font-semibold text-[var(--brand)]">/</span>
                    <span>Commands</span>
                  </button>

                  <span className="hidden text-[11px] text-[var(--subtle)] xl:inline">
                    Enter to send · Shift+Enter for newline
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  {/* Web Speech API Voice Dictation Button */}
                  <button
                    type="button"
                    onClick={toggleListening}
                    aria-label={isListening ? 'Stop voice dictation' : 'Start voice dictation'}
                    aria-pressed={isListening}
                    title={isListening ? 'Stop recording' : 'Dictate command with microphone'}
                    className={`relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition ${
                      isListening
                        ? 'border-[#dc2626] bg-[#dc2626] text-white'
                        : 'border-[var(--line)] bg-[var(--canvas)] text-[var(--muted)] hover:border-[#dc2626] hover:text-[var(--foreground)]'
                    }`}
                  >
                    {isListening && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-0 animate-ping rounded-full bg-[#ef4444] opacity-40"
                      />
                    )}
                    {isListening ? (
                      <MicOff className="relative h-4 w-4" />
                    ) : (
                      <Mic className="relative h-4 w-4" />
                    )}
                  </button>

                  {/* Send or Stop Button */}
                  {busy ? (
                    <button
                      key="stop-btn"
                      type="button"
                      data-testid="stop-generation-btn"
                      onClick={stopAgentCommand}
                      aria-label="Stop AI response"
                      title="Stop AI response (Esc)"
                      className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full bg-[#dc2626] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#b91c1c]"
                    >
                      <Square className="h-3 w-3 fill-current" />
                      <span>Stop</span>
                    </button>
                  ) : (
                    <button
                      key="send-btn"
                      type="button"
                      onClick={() => void handleSubmit()}
                      disabled={chatDraft.trim().length === 0}
                      aria-label="Send message"
                      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--foreground)] text-[var(--canvas)] transition-colors hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      <ArrowUp className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Starter Chips on Empty Thread */}
            {isEmpty && (
              <div className="mt-3.5 flex flex-wrap justify-center gap-2">
                {STARTER_CHIPS.map((chip) => {
                  const Icon = chip.icon;
                  return (
                    <button
                      key={chip.label}
                      type="button"
                      onClick={() => handleStarter(chip)}
                      className="inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--line)] bg-transparent px-3 py-1.5 text-xs font-medium text-[var(--muted)] transition hover:bg-[var(--surface)] hover:text-[var(--foreground)]"
                    >
                      <Icon className="h-3.5 w-3.5 text-[var(--brand)]" />
                      <span>{chip.label}</span>
                    </button>
                  );
                })}
              </div>
            )}

            <p className="mt-2.5 text-center text-[11px] text-[var(--subtle)]">
              Verify generated PDFs, contract totals, and recipients before sending to clients or adjusters.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
