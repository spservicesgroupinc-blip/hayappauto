import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { DEFAULT_APPS_SCRIPT_URL } from '../services/appsScriptClient';
import { checkBackendHealth, sendAgentMessage } from '../services/agentClient';
import {
  extractConversationArtifacts,
  extractDriveFileId,
  toDrivePreviewUrl,
} from '../services/artifactExtractor';
import {
  MODEL_PRESETS,
  type ActiveJobContext,
  type AppSettings,
  type BackendHealthStatus,
  type BoardId,
  type ChatMessage,
  type ChatSession,
  type ConfirmDialogState,
  type ConnectionState,
  type ExportBackupPayload,
  type JobRecord,
  type LiveChangeOrderState,
  type LiveEstimatingState,
  type ModelPresetId,
  type ParsedEstimateSummary,
  type PreviewDocumentState,
  type SavedDocument,
  type ThemeMode,
  type ToastItem,
  type WorkspaceId,
  type XactimateFile,
} from '../types/operations';

const STORAGE_KEYS = {
  THEME: 'hs_chat_theme_v1',
  SESSIONS: 'hs_ops_sessions_v1',
  ACTIVE_SESSION: 'hs_ops_active_session_v1',
  DOCS: 'hs_ops_documents_v1',
  JOBS: 'hs_ops_jobs_v1',
  MODEL_PRESET: 'hs_ops_model_preset_v1',
  APPS_SCRIPT_URL: 'hs_ops_apps_script_url_v1',
  OPENROUTER_API_KEY: 'hs_ops_or_key_v1',
  APPS_SCRIPT_SECRET: 'hs_ops_as_secret_v1',
} as const;

const RETIRED_APPS_SCRIPT_URLS = new Set([
  'https://script.google.com/macros/s/AKfycbykvrKzj8jlGx9KMkRMgXpnX5-af6jhwmTteoWlhwTvNOArKmuRFTVzUoDwBYjd0UQ/exec',
]);

function safeGet(store: Storage | undefined, key: string, fallback = ''): string {
  try {
    const value = store?.getItem(key);
    return value !== null && value !== undefined ? value : fallback;
  } catch {
    return fallback;
  }
}

function safeSet(store: Storage | undefined, key: string, value: string): void {
  try {
    store?.setItem(key, value);
  } catch {
    // Ignore storage quota / private mode issues
  }
}

function normalizeModelPreset(value: string): ModelPresetId {
  if (value === 'balanced' || value === 'estimating' || value === 'fast') {
    return value;
  }
  return 'balanced';
}

export function createSessionId(): string {
  return 'hs-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
}

function createUid(): string {
  return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
}

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function createEmptySession(title = 'New Operations Chat'): ChatSession {
  const now = new Date().toISOString();
  const id = createUid();
  return {
    id,
    sessionId: createSessionId(),
    title,
    createdAt: now,
    updatedAt: now,
    messages: [],
  };
}

function deriveSessionTitle(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return 'Operations Chat';
  const jobMatch = clean.match(/\b[A-Z]-\d{2}-\d{4}-[A-Z0-9]+\b/i);
  if (jobMatch) {
    const rest = clean.replace(jobMatch[0], '').replace(/^[\s:,-]+/, '').slice(0, 28);
    return rest ? `${jobMatch[0].toUpperCase()} · ${rest}` : jobMatch[0].toUpperCase();
  }
  return clean.length > 38 ? `${clean.slice(0, 38)}…` : clean;
}

const WORKING_STEPS = [
  'Connecting to Hays+Sons Operations Assistant…',
  'Running autonomous Drive & Workbook tools…',
  'Verifying contract math & scope items…',
  'Preparing PDF preview & links…',
];

const INITIAL_ESTIMATING_STATE: LiveEstimatingState = {
  openJobs: [],
  xactimateFiles: [],
  tradesDetected: [],
  findings: [],
  recommendedItems: [],
  updatedAt: '',
};

export interface SendCommandOptions {
  autoAttachJobContext?: boolean;
  focusChatOnMobile?: boolean;
  switchBoard?: BoardId;
  targetSessionInternalId?: string;
}

export interface AppContextValue {
  // Navigation & persistent split-workspace layout
  activeWorkspace: WorkspaceId;
  setActiveWorkspace: (ws: WorkspaceId) => void;
  activeBoard: BoardId;
  setActiveBoard: (board: BoardId) => void;
  chatExpanded: boolean;
  setChatExpanded: React.Dispatch<React.SetStateAction<boolean>>;
  sidebarOpen: boolean;
  setSidebarOpen: React.Dispatch<React.SetStateAction<boolean>>;

  // Theme
  theme: ThemeMode;
  toggleTheme: () => void;

  // Modals
  settingsOpen: boolean;
  setSettingsOpen: (open: boolean) => void;
  helpOpen: boolean;
  setHelpOpen: (open: boolean) => void;
  confirmDialog: ConfirmDialogState;
  openConfirm: (opts: Omit<ConfirmDialogState, 'open'>) => void;
  closeConfirm: () => void;

  // Settings & Connection
  settings: AppSettings;
  updateSettings: (next: AppSettings) => void;
  connectionState: ConnectionState;
  connectionLabel: string;
  checkServiceHealth: (overrideUrl?: string) => Promise<BackendHealthStatus>;

  // Multi-session Chat & Master Controller
  sessions: ChatSession[];
  activeSession: ChatSession;
  createNewSession: (switchToChat?: boolean) => ChatSession;
  selectSession: (id: string) => void;
  renameSession: (id: string, title: string) => void;
  deleteSession: (id: string) => void;
  clearActiveSessionMessages: () => void;
  chatDraft: string;
  setChatDraft: React.Dispatch<React.SetStateAction<string>>;
  chatFocusTick: number;
  prefillChatCommand: (text: string) => void;
  busy: boolean;
  workingStep: string;
  sendChatMessage: (text: string, targetSessionId?: string) => Promise<void>;
  sendAgentCommand: (prompt: string, options?: SendCommandOptions) => Promise<void>;
  stopAgentCommand: () => void;

  // Auto-Tracked Active Job Context
  activeJobContext: ActiveJobContext | null;
  setActiveJobContext: (ctx: ActiveJobContext | null) => void;
  dismissActiveJobContext: () => void;

  // Live Synced Boards
  liveChangeOrder: LiveChangeOrderState | null;
  liveEstimating: LiveEstimatingState;
  activePreviewDoc: PreviewDocumentState | null;
  openDocumentPreview: (
    doc: Pick<SavedDocument, 'label' | 'url' | 'fileId' | 'previewUrl' | 'type' | 'jobNumber'>
  ) => void;
  closeDocumentPreview: () => void;

  // Document Vault
  documents: SavedDocument[];
  addDocumentsFromText: (text: string, sourceSessionId?: string) => void;
  addManualDocument: (doc: Omit<SavedDocument, 'id' | 'createdAt'>) => void;
  removeDocument: (id: string) => void;

  // Job Lookup & Shared Estimating State
  jobHistory: JobRecord[];
  saveJobRecord: (job: JobRecord) => void;
  xactimateFiles: XactimateFile[];
  setXactimateFiles: React.Dispatch<React.SetStateAction<XactimateFile[]>>;
  parsedEstimates: ParsedEstimateSummary[];
  addParsedEstimate: (summary: ParsedEstimateSummary) => void;

  // Toasts
  toasts: ToastItem[];
  showToast: (message: string, variant?: ToastItem['variant']) => void;
  dismissToast: (id: string) => void;

  // Backup Export/Import
  exportWorkspaceJson: () => string;
  importWorkspaceJson: (jsonText: string) => { ok: boolean; message: string };
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeWorkspace, setActiveWorkspaceState] = useState<WorkspaceId>('chat');
  const [activeBoard, setActiveBoardState] = useState<BoardId>('change-orders');
  const [chatExpanded, setChatExpanded] = useState<boolean>(false);

  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );

  const [theme, setTheme] = useState<ThemeMode>(() =>
    safeGet(typeof window !== 'undefined' ? localStorage : undefined, STORAGE_KEYS.THEME, 'dark') ===
    'light'
      ? 'light'
      : 'dark'
  );

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState>({
    open: false,
    title: '',
    description: '',
    confirmLabel: 'Confirm',
    onConfirm: null,
  });

  const [settings, setSettings] = useState<AppSettings>(() => {
    const ls = typeof window !== 'undefined' ? localStorage : undefined;
    const ss = typeof window !== 'undefined' ? sessionStorage : undefined;
    const storedUrl = safeGet(ls, STORAGE_KEYS.APPS_SCRIPT_URL, '').trim();
    const resolvedUrl =
      storedUrl && !RETIRED_APPS_SCRIPT_URLS.has(storedUrl) ? storedUrl : DEFAULT_APPS_SCRIPT_URL;
    return {
      modelPreset: normalizeModelPreset(safeGet(ls, STORAGE_KEYS.MODEL_PRESET, 'balanced')),
      openRouterApiKey: safeGet(ss, STORAGE_KEYS.OPENROUTER_API_KEY, ''),
      appsScriptUrl: resolvedUrl,
      appsScriptSecret: safeGet(ss, STORAGE_KEYS.APPS_SCRIPT_SECRET, ''),
    };
  });

  const [sessions, setSessions] = useState<ChatSession[]>(() => {
    try {
      const raw = safeGet(
        typeof window !== 'undefined' ? localStorage : undefined,
        STORAGE_KEYS.SESSIONS,
        ''
      );
      if (raw) {
        const parsed = JSON.parse(raw) as ChatSession[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore corrupted storage
    }
    return [createEmptySession('Operations Thread')];
  });

  const [activeSessionId, setActiveSessionId] = useState<string>(() =>
    safeGet(typeof window !== 'undefined' ? localStorage : undefined, STORAGE_KEYS.ACTIVE_SESSION, '')
  );

  const activeSession = useMemo(() => {
    return sessions.find((s) => s.id === activeSessionId) ?? sessions[0];
  }, [sessions, activeSessionId]);

  useEffect(() => {
    if (activeSession && activeSession.id !== activeSessionId) {
      setActiveSessionId(activeSession.id);
    }
  }, [activeSession, activeSessionId]);

  const [documents, setDocuments] = useState<SavedDocument[]>(() => {
    try {
      const raw = safeGet(
        typeof window !== 'undefined' ? localStorage : undefined,
        STORAGE_KEYS.DOCS,
        '[]'
      );
      const parsed = JSON.parse(raw) as SavedDocument[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  const [jobHistory, setJobHistory] = useState<JobRecord[]>(() => {
    try {
      const raw = safeGet(
        typeof window !== 'undefined' ? localStorage : undefined,
        STORAGE_KEYS.JOBS,
        '[]'
      );
      const parsed = JSON.parse(raw) as JobRecord[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  const [chatDraft, setChatDraft] = useState('');
  const [chatFocusTick, setChatFocusTick] = useState(0);
  const [busy, setBusy] = useState(false);
  const [workingStep, setWorkingStep] = useState(WORKING_STEPS[0]);
  const [connectionState, setConnectionState] = useState<ConnectionState>('idle');
  const [connectionLabel, setConnectionLabel] = useState('Ready');
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  // Auto-tracked job context & live synced board states
  const [activeJobContext, setActiveJobContext] = useState<ActiveJobContext | null>(null);
  const [liveChangeOrder, setLiveChangeOrder] = useState<LiveChangeOrderState | null>(null);
  const [liveEstimating, setLiveEstimating] = useState<LiveEstimatingState>(INITIAL_ESTIMATING_STATE);
  const [activePreviewDoc, setActivePreviewDoc] = useState<PreviewDocumentState | null>(null);

  const [xactimateFiles, setXactimateFiles] = useState<XactimateFile[]>([]);
  const [parsedEstimates, setParsedEstimates] = useState<ParsedEstimateSummary[]>([]);

  const stepTimerRef = useRef<number | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const activeRequestIdRef = useRef<number>(0);
  const activeRequestSessionIdRef = useRef<string | null>(null);

  const setActiveWorkspace = useCallback((ws: WorkspaceId) => {
    setActiveWorkspaceState(ws);
    if (ws !== 'chat') {
      setActiveBoardState(ws);
      setChatExpanded(false);
    }
  }, []);

  const setActiveBoard = useCallback((board: BoardId) => {
    setActiveBoardState(board);
    setChatExpanded(false);
  }, []);

  // Sync theme to document root + meta theme-color + localStorage
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    safeSet(localStorage, STORAGE_KEYS.THEME, theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', theme === 'light' ? '#ffffff' : '#212121');
    }
  }, [theme]);

  // Persist sessions, active session, docs, job history
  useEffect(() => {
    safeSet(localStorage, STORAGE_KEYS.SESSIONS, JSON.stringify(sessions.slice(0, 30)));
  }, [sessions]);

  useEffect(() => {
    if (activeSession?.id) {
      safeSet(localStorage, STORAGE_KEYS.ACTIVE_SESSION, activeSession.id);
    }
  }, [activeSession?.id]);

  useEffect(() => {
    safeSet(localStorage, STORAGE_KEYS.DOCS, JSON.stringify(documents.slice(0, 100)));
  }, [documents]);

  useEffect(() => {
    safeSet(localStorage, STORAGE_KEYS.JOBS, JSON.stringify(jobHistory.slice(0, 30)));
  }, [jobHistory]);

  const showToast = useCallback((message: string, variant: ToastItem['variant'] = 'info') => {
    const id = createUid();
    setToasts((prev) => [...prev.slice(-3), { id, message, variant }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3400);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const openConfirm = useCallback((opts: Omit<ConfirmDialogState, 'open'>) => {
    setConfirmDialog({ ...opts, open: true });
  }, []);

  const closeConfirm = useCallback(() => {
    setConfirmDialog((prev) => ({ ...prev, open: false, onConfirm: null }));
  }, []);

  const updateSettings = useCallback((next: AppSettings) => {
    setSettings(next);
    safeSet(localStorage, STORAGE_KEYS.MODEL_PRESET, next.modelPreset);
    safeSet(localStorage, STORAGE_KEYS.APPS_SCRIPT_URL, next.appsScriptUrl);
    // Keep secrets in sessionStorage ONLY so they clear on tab close and never leak into localStorage
    safeSet(sessionStorage, STORAGE_KEYS.OPENROUTER_API_KEY, next.openRouterApiKey);
    safeSet(sessionStorage, STORAGE_KEYS.APPS_SCRIPT_SECRET, next.appsScriptSecret);
  }, []);

  const checkServiceHealth = useCallback(
    async (overrideUrl?: string): Promise<BackendHealthStatus> => {
      const targetUrl = (overrideUrl || settings.appsScriptUrl || DEFAULT_APPS_SCRIPT_URL).trim();
      return checkBackendHealth(targetUrl);
    },
    [settings.appsScriptUrl]
  );

  const addDocumentsFromText = useCallback((text: string, sourceSessionId?: string) => {
    const extracted = extractConversationArtifacts(text).documents;
    if (extracted.length === 0) return;

    const now = new Date().toISOString();
    setDocuments((prev) => {
      const existingUrls = new Set(prev.map((d) => d.url));
      const fresh: SavedDocument[] = [];
      for (const item of extracted) {
        if (!existingUrls.has(item.url)) {
          existingUrls.add(item.url);
          fresh.push({
            ...item,
            id: createUid(),
            createdAt: now,
            sourceSessionId,
          });
        }
      }
      if (fresh.length === 0) return prev;
      return [...fresh, ...prev].slice(0, 100);
    });
  }, []);

  const addManualDocument = useCallback((doc: Omit<SavedDocument, 'id' | 'createdAt'>) => {
    const now = new Date().toISOString();
    const fileId = doc.fileId ?? extractDriveFileId(doc.url) ?? undefined;
    const previewUrl =
      doc.previewUrl ?? (fileId ? `https://drive.google.com/file/d/${fileId}/preview` : undefined);
    setDocuments((prev) => {
      if (prev.some((d) => d.url === doc.url)) return prev;
      return [{ ...doc, fileId, previewUrl, id: createUid(), createdAt: now }, ...prev].slice(0, 100);
    });
  }, []);

  const removeDocument = useCallback((id: string) => {
    setDocuments((prev) => prev.filter((d) => d.id !== id));
  }, []);

  const openDocumentPreview = useCallback(
    (doc: Pick<SavedDocument, 'label' | 'url' | 'fileId' | 'previewUrl' | 'type' | 'jobNumber'>) => {
      const fileId = doc.fileId || extractDriveFileId(doc.url) || undefined;
      const previewUrl = doc.previewUrl || toDrivePreviewUrl(doc.url);
      if (!previewUrl) {
        showToast('Direct inline preview is available for Google Drive PDF documents.', 'info');
        return;
      }
      setActivePreviewDoc({
        label: doc.label,
        url: doc.url,
        previewUrl,
        fileId,
        type: doc.type,
        jobNumber: doc.jobNumber,
      });
    },
    [showToast]
  );

  const closeDocumentPreview = useCallback(() => {
    setActivePreviewDoc(null);
  }, []);

  /**
   * Synchronizes every AI Assistant reply into live boards,
   * active job context, PDF previews, and Document Vault in real time.
   */
  const syncArtifactsFromReply = useCallback(
    (replyText: string, sourceSessionId?: string) => {
      const artifacts = extractConversationArtifacts(replyText);
      const nowIso = new Date().toISOString();

      addDocumentsFromText(replyText, sourceSessionId);

      if (artifacts.jobNumber) {
        setActiveJobContext((prev) => ({
          jobNumber: artifacts.jobNumber!,
          customer:
            artifacts.customer ||
            (prev?.jobNumber === artifacts.jobNumber ? prev?.customer : undefined),
          coTab:
            artifacts.coTab ||
            (prev?.jobNumber === artifacts.jobNumber ? prev?.coTab : undefined),
          updatedAt: nowIso,
        }));
      }

      const coPdf = artifacts.drivePdfs.find((p) => p.type === 'co_pdf');
      const suppPdf = artifacts.drivePdfs.find((p) => p.type === 'supplement_pdf');

      if (artifacts.isChangeOrderContext || coPdf) {
        setLiveChangeOrder((prev) => {
          const sameJob =
            !artifacts.jobNumber || !prev?.jobNumber || prev.jobNumber === artifacts.jobNumber;
          return {
            jobNumber: artifacts.jobNumber ?? (sameJob ? prev?.jobNumber : undefined),
            customer: artifacts.customer ?? (sameJob ? prev?.customer : undefined),
            projectManager: artifacts.projectManager ?? (sameJob ? prev?.projectManager : undefined),
            coTab: artifacts.coTab ?? (sameJob ? prev?.coTab : undefined),
            status: artifacts.coStatus ?? prev?.status ?? 'Active Change Order',
            financialSummary: artifacts.financialSummary
              ? {
                  ...(sameJob ? prev?.financialSummary : undefined),
                  ...artifacts.financialSummary,
                }
              : sameJob
                ? prev?.financialSummary
                : undefined,
            pdfUrl: coPdf?.url ?? (sameJob ? prev?.pdfUrl : undefined),
            pdfFileId: coPdf?.fileId ?? (sameJob ? prev?.pdfFileId : undefined),
            pdfPreviewUrl: coPdf?.previewUrl ?? (sameJob ? prev?.pdfPreviewUrl : undefined),
            workbookUrl: artifacts.sheetUrls[0] ?? (sameJob ? prev?.workbookUrl : undefined),
            gmailDraftUrl:
              artifacts.gmailDraftUrls[0] ?? (sameJob ? prev?.gmailDraftUrl : undefined),
            warnings:
              artifacts.warnings.length > 0
                ? artifacts.warnings
                : sameJob
                  ? prev?.warnings ?? []
                  : [],
            summaryExcerpt: replyText.slice(0, 420),
            updatedAt: nowIso,
          };
        });

        if (coPdf && !suppPdf) {
          setActiveBoardState('change-orders');
        }
      }

      if (
        artifacts.isEstimatingContext ||
        artifacts.openJobs.length > 0 ||
        artifacts.xactimateFiles.length > 0 ||
        suppPdf
      ) {
        if (artifacts.xactimateFiles.length > 0) {
          setXactimateFiles(artifacts.xactimateFiles);
        }

        setLiveEstimating((prev) => ({
          jobNumber: artifacts.jobNumber ?? prev.jobNumber,
          customer: artifacts.customer ?? prev.customer,
          claimNumber: artifacts.claimNumber ?? prev.claimNumber,
          auditId: artifacts.auditId ?? prev.auditId,
          status: artifacts.supplementStatus ?? prev.status,
          openJobs: artifacts.openJobs.length > 0 ? artifacts.openJobs : prev.openJobs,
          xactimateFiles:
            artifacts.xactimateFiles.length > 0 ? artifacts.xactimateFiles : prev.xactimateFiles,
          tradesDetected:
            artifacts.tradesDetected.length > 0 ? artifacts.tradesDetected : prev.tradesDetected,
          findings: artifacts.findings.length > 0 ? artifacts.findings : prev.findings,
          recommendedItems:
            artifacts.recommendedItems.length > 0
              ? artifacts.recommendedItems
              : prev.recommendedItems,
          estimatedSupplementTotal:
            artifacts.estimatedSupplementTotal ?? prev.estimatedSupplementTotal,
          supplementPdfUrl: suppPdf?.url ?? prev.supplementPdfUrl,
          supplementPdfFileId: suppPdf?.fileId ?? prev.supplementPdfFileId,
          supplementPdfPreviewUrl: suppPdf?.previewUrl ?? prev.supplementPdfPreviewUrl,
          supplementSheetUrl:
            (artifacts.isEstimatingContext ? artifacts.sheetUrls[0] : undefined) ??
            prev.supplementSheetUrl,
          trackerSheetUrl:
            (artifacts.isEstimatingContext ? artifacts.sheetUrls[1] : undefined) ??
            prev.trackerSheetUrl,
          gmailDraftUrl:
            (artifacts.isEstimatingContext ? artifacts.gmailDraftUrls[0] : undefined) ??
            prev.gmailDraftUrl,
          updatedAt: nowIso,
        }));

        if (suppPdf || artifacts.xactimateFiles.length > 0 || artifacts.findings.length > 0) {
          setActiveBoardState('estimating');
        }
      }
    },
    [addDocumentsFromText]
  );

  // Rehydrate active job context when switching sessions
  useEffect(() => {
    const msgs = activeSession?.messages ?? [];
    if (msgs.length === 0) return;
    const lastAssistant = [...msgs].reverse().find((m) => m.role === 'assistant');
    if (lastAssistant) {
      const arts = extractConversationArtifacts(lastAssistant.text);
      if (arts.jobNumber && !activeJobContext) {
        setActiveJobContext({
          jobNumber: arts.jobNumber,
          customer: arts.customer,
          coTab: arts.coTab,
          updatedAt: activeSession.updatedAt,
        });
      }
    }
  }, [activeSession?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const saveJobRecord = useCallback(
    (job: JobRecord) => {
      setJobHistory((prev) => {
        const filtered = prev.filter(
          (j) => j.jobNumber.toLowerCase() !== job.jobNumber.toLowerCase()
        );
        return [job, ...filtered].slice(0, 30);
      });
      setActiveJobContext({
        jobNumber: job.jobNumber,
        customer: job.customer,
        updatedAt: new Date().toISOString(),
      });
      if (job.workbookUrl) {
        addManualDocument({
          type: 'workbook',
          label: `${job.jobNumber} · ${job.customer} — Job Workbook`,
          url: job.workbookUrl,
          jobNumber: job.jobNumber,
        });
      }
      job.coTabs.forEach((t) => {
        if (t.pdfUrl) {
          addManualDocument({
            type: 'co_pdf',
            label: `${job.jobNumber} · ${t.tabName} — Change Order PDF`,
            url: t.pdfUrl,
            jobNumber: job.jobNumber,
            coTab: t.tabName,
          });
        }
      });
    },
    [addManualDocument]
  );

  const addParsedEstimate = useCallback((summary: ParsedEstimateSummary) => {
    setParsedEstimates((prev) => {
      const filtered = prev.filter((e) => e.fileId !== summary.fileId);
      return [summary, ...filtered].slice(0, 15);
    });
  }, []);

  const createNewSession = useCallback((switchToChat = true): ChatSession => {
    const fresh = createEmptySession('New Operations Chat');
    setSessions((prev) => [fresh, ...prev].slice(0, 30));
    setActiveSessionId(fresh.id);
    setActiveJobContext(null);
    if (switchToChat) setActiveWorkspaceState('chat');
    return fresh;
  }, []);

  const selectSession = useCallback((id: string) => {
    setActiveSessionId(id);
    setActiveWorkspaceState('chat');
  }, []);

  const renameSession = useCallback((id: string, title: string) => {
    const trimmed = title.trim();
    if (!trimmed) return;
    setSessions((prev) =>
      prev.map((s) =>
        s.id === id ? { ...s, title: trimmed, updatedAt: new Date().toISOString() } : s
      )
    );
  }, []);

  const deleteSession = useCallback(
    (id: string) => {
      setSessions((prev) => {
        const remaining = prev.filter((s) => s.id !== id);
        if (remaining.length === 0) {
          const fresh = createEmptySession('Operations Thread');
          setActiveSessionId(fresh.id);
          return [fresh];
        }
        if (activeSessionId === id) {
          setActiveSessionId(remaining[0].id);
        }
        return remaining;
      });
    },
    [activeSessionId]
  );

  const startStepper = useCallback(() => {
    setBusy(true);
    setWorkingStep(WORKING_STEPS[0]);
    let idx = 0;
    if (stepTimerRef.current) window.clearInterval(stepTimerRef.current);
    stepTimerRef.current = window.setInterval(() => {
      idx = Math.min(idx + 1, WORKING_STEPS.length - 1);
      setWorkingStep(WORKING_STEPS[idx]);
    }, 2400);
  }, []);

  const stopStepper = useCallback(() => {
    setBusy(false);
    if (stepTimerRef.current) {
      window.clearInterval(stepTimerRef.current);
      stepTimerRef.current = null;
    }
  }, []);

  const stopAgentCommand = useCallback(() => {
    if (!abortControllerRef.current && !busy) return;

    const stoppedSessionId = activeRequestSessionIdRef.current;
    activeRequestIdRef.current += 1;
    activeRequestSessionIdRef.current = null;

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }

    stopStepper();
    setConnectionState('ready');
    setConnectionLabel('Stopped');

    if (stoppedSessionId) {
      const stoppedNote: ChatMessage = {
        id: createUid(),
        role: 'assistant',
        text: '*Response stopped by user.*',
        timestamp: nowTimeLabel(),
      };
      setSessions((prev) =>
        prev.map((s) =>
          s.id === stoppedSessionId
            ? {
                ...s,
                updatedAt: new Date().toISOString(),
                messages: [...s.messages, stoppedNote].slice(-80),
              }
            : s
        )
      );
    }

    showToast('Stopped AI response.', 'info');
  }, [busy, showToast, stopStepper]);

  const clearActiveSessionMessages = useCallback(() => {
    if (abortControllerRef.current) {
      activeRequestIdRef.current += 1;
      activeRequestSessionIdRef.current = null;
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
      stopStepper();
      setConnectionState('ready');
      setConnectionLabel('Ready');
    }
    const newSessionId = createSessionId();
    setSessions((prev) =>
      prev.map((s) =>
        s.id === activeSession.id
          ? {
              ...s,
              sessionId: newSessionId,
              title: 'New Operations Chat',
              messages: [],
              updatedAt: new Date().toISOString(),
            }
          : s
      )
    );
    setActiveJobContext(null);
    showToast('Started a fresh conversation session.', 'info');
  }, [activeSession.id, showToast, stopStepper]);

  const dismissActiveJobContext = useCallback(() => {
    setActiveJobContext(null);
  }, []);

  const prefillChatCommand = useCallback((text: string) => {
    setChatDraft(text);
    setActiveWorkspaceState('chat');
    setChatFocusTick((n) => n + 1);
  }, []);

  const sendAgentCommand = useCallback(
    async (rawPrompt: string, options: SendCommandOptions = {}) => {
      const baseText = rawPrompt.trim();
      if (!baseText || busy) return;

      const {
        autoAttachJobContext = true,
        focusChatOnMobile = true,
        switchBoard,
        targetSessionInternalId,
      } = options;

      if (focusChatOnMobile) {
        setActiveWorkspaceState('chat');
      }
      if (switchBoard) {
        setActiveBoardState(switchBoard);
      }

      const userJobMatch = baseText.match(/\b([A-Z]-\d{2}-\d{4}-[A-Z0-9]+)\b/i);
      if (userJobMatch) {
        const jn = userJobMatch[1].toUpperCase();
        setActiveJobContext((prev) =>
          prev?.jobNumber === jn
            ? prev
            : { jobNumber: jn, updatedAt: new Date().toISOString() }
        );
      }

      const needsContextPrefix =
        autoAttachJobContext &&
        Boolean(activeJobContext?.jobNumber) &&
        !userJobMatch &&
        !/list\s+all|scan\s+all|setup\s*\/?\s*verify|list\s+xactimate/i.test(baseText);

      const outboundInput = needsContextPrefix
        ? `[Active Job Context: ${activeJobContext!.jobNumber}${activeJobContext!.customer ? ` — ${activeJobContext!.customer}` : ''}] ${baseText}`
        : baseText;

      const target =
        sessions.find((s) => s.id === targetSessionInternalId) ?? activeSession;
      if (!target) return;

      const userMessage: ChatMessage = {
        id: createUid(),
        role: 'user',
        text: baseText,
        timestamp: nowTimeLabel(),
      };

      const priorHistory = target.messages
        .filter((m): m is ChatMessage & { role: 'user' | 'assistant' } =>
          m.role === 'user' || m.role === 'assistant'
        )
        .slice(-22)
        .map((m) => ({
          role: m.role,
          content: m.text,
        }));

      const conversationTurns = [
        ...priorHistory,
        { role: 'user' as const, content: outboundInput },
      ];

      const shouldAutoTitle = target.messages.length === 0;
      const nowIso = new Date().toISOString();

      setSessions((prev) =>
        prev.map((s) =>
          s.id === target.id
            ? {
                ...s,
                title: shouldAutoTitle ? deriveSessionTitle(baseText) : s.title,
                updatedAt: nowIso,
                messages: [...s.messages, userMessage].slice(-80),
              }
            : s
        )
      );

      const controller = new AbortController();
      const requestId = activeRequestIdRef.current + 1;
      activeRequestIdRef.current = requestId;
      activeRequestSessionIdRef.current = target.id;
      abortControllerRef.current = controller;

      startStepper();
      setConnectionState('working');
      setConnectionLabel('Working…');

      const preset =
        MODEL_PRESETS.find((p) => p.id === settings.modelPreset) ?? MODEL_PRESETS[0];

      const hasLocalOverrides = Boolean(
        settings.openRouterApiKey.trim() ||
          settings.appsScriptSecret.trim() ||
          (settings.appsScriptUrl.trim() &&
            settings.appsScriptUrl.trim() !== DEFAULT_APPS_SCRIPT_URL)
      );

      const result = await sendAgentMessage({
        messages: conversationTurns,
        model: preset.model,
        fallbackModels: preset.fallbackModels,
        signal: controller.signal,
        clientConfig: hasLocalOverrides
          ? {
              openRouterApiKey: settings.openRouterApiKey.trim() || undefined,
              appsScriptUrl: settings.appsScriptUrl.trim() || undefined,
              appsScriptSecret: settings.appsScriptSecret.trim() || undefined,
            }
          : undefined,
      });

      // Ignore stale or user-cancelled requests
      if (
        requestId !== activeRequestIdRef.current ||
        controller.signal.aborted ||
        result.aborted
      ) {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
        return;
      }

      abortControllerRef.current = null;
      activeRequestSessionIdRef.current = null;
      stopStepper();

      if (!result.ok || !result.reply) {
        const errInfo = result.error ?? {
          code: 'UNKNOWN' as const,
          title: 'Request Failed',
          details: 'Could not reach the Hays+Sons Operations Assistant.',
        };

        setConnectionState('error');
        setConnectionLabel(
          errInfo.code === 'AUTH_REQUIRED'
            ? 'Config Required'
            : errInfo.code === 'SERVICE_NOT_FOUND'
              ? 'API Unavailable'
              : 'Connection Issue'
        );

        const errorMessage: ChatMessage = {
          id: createUid(),
          role: 'error',
          text: errInfo.details,
          timestamp: nowTimeLabel(),
          toolTrace: result.toolTrace.length > 0 ? result.toolTrace : undefined,
          errorInfo: errInfo,
        };

        setSessions((prev) =>
          prev.map((s) =>
            s.id === target.id
              ? {
                  ...s,
                  updatedAt: new Date().toISOString(),
                  messages: [...s.messages, errorMessage].slice(-80),
                }
              : s
          )
        );
        return;
      }

      setConnectionState('ready');
      setConnectionLabel('Connected');

      const botMessage: ChatMessage = {
        id: createUid(),
        role: 'assistant',
        text: result.reply,
        timestamp: nowTimeLabel(),
        modelUsed: result.modelUsed,
        toolTrace: result.toolTrace.length > 0 ? result.toolTrace : undefined,
        usage: result.usage,
      };

      syncArtifactsFromReply(result.reply, target.sessionId);

      setSessions((prev) =>
        prev.map((s) =>
          s.id === target.id
            ? {
                ...s,
                updatedAt: new Date().toISOString(),
                messages: [...s.messages, botMessage].slice(-80),
              }
            : s
        )
      );
    },
    [
      activeJobContext,
      activeSession,
      busy,
      sessions,
      settings,
      startStepper,
      stopStepper,
      syncArtifactsFromReply,
    ]
  );

  const sendChatMessage = useCallback(
    async (text: string, targetSessionId?: string) => {
      await sendAgentCommand(text, {
        autoAttachJobContext: true,
        focusChatOnMobile: true,
        targetSessionInternalId: targetSessionId,
      });
    },
    [sendAgentCommand]
  );

  const exportWorkspaceJson = useCallback((): string => {
    const backup: ExportBackupPayload = {
      version: 2,
      exportedAt: new Date().toISOString(),
      sessions,
      activeSessionId: activeSession?.id ?? '',
      documents,
      jobHistory,
      settings: {
        modelPreset: settings.modelPreset,
        appsScriptUrl: settings.appsScriptUrl,
      },
    };
    return JSON.stringify(backup, null, 2);
  }, [activeSession?.id, documents, jobHistory, sessions, settings.appsScriptUrl, settings.modelPreset]);

  const importWorkspaceJson = useCallback(
    (jsonText: string): { ok: boolean; message: string } => {
      try {
        const parsed = JSON.parse(jsonText) as Partial<ExportBackupPayload>;
        if (!parsed || typeof parsed !== 'object') {
          return { ok: false, message: 'Invalid JSON backup structure.' };
        }
        if (Array.isArray(parsed.sessions) && parsed.sessions.length > 0) {
          setSessions(parsed.sessions);
          const nextActive =
            parsed.sessions.find((s) => s.id === parsed.activeSessionId)?.id ??
            parsed.sessions[0].id;
          setActiveSessionId(nextActive);
        }
        if (Array.isArray(parsed.documents)) {
          setDocuments(parsed.documents);
        }
        if (Array.isArray(parsed.jobHistory)) {
          setJobHistory(parsed.jobHistory);
        }
        if (parsed.settings) {
          updateSettings({
            ...settings,
            modelPreset: parsed.settings.modelPreset
              ? normalizeModelPreset(parsed.settings.modelPreset)
              : settings.modelPreset,
            appsScriptUrl:
              parsed.settings.appsScriptUrl &&
              !RETIRED_APPS_SCRIPT_URLS.has(parsed.settings.appsScriptUrl)
                ? parsed.settings.appsScriptUrl
                : settings.appsScriptUrl,
          });
        }
        return { ok: true, message: 'Workspace history imported successfully.' };
      } catch {
        return {
          ok: false,
          message: 'Could not parse JSON file. Ensure it is a valid Hays+Sons backup.',
        };
      }
    },
    [settings, updateSettings]
  );

  const value: AppContextValue = {
    activeWorkspace,
    setActiveWorkspace,
    activeBoard,
    setActiveBoard,
    chatExpanded,
    setChatExpanded,
    sidebarOpen,
    setSidebarOpen,
    theme,
    toggleTheme,
    settingsOpen,
    setSettingsOpen,
    helpOpen,
    setHelpOpen,
    confirmDialog,
    openConfirm,
    closeConfirm,
    settings,
    updateSettings,
    connectionState,
    connectionLabel,
    checkServiceHealth,
    sessions,
    activeSession,
    createNewSession,
    selectSession,
    renameSession,
    deleteSession,
    clearActiveSessionMessages,
    chatDraft,
    setChatDraft,
    chatFocusTick,
    prefillChatCommand,
    busy,
    workingStep,
    sendChatMessage,
    sendAgentCommand,
    stopAgentCommand,
    activeJobContext,
    setActiveJobContext,
    dismissActiveJobContext,
    liveChangeOrder,
    liveEstimating,
    activePreviewDoc,
    openDocumentPreview,
    closeDocumentPreview,
    documents,
    addDocumentsFromText,
    addManualDocument,
    removeDocument,
    jobHistory,
    saveJobRecord,
    xactimateFiles,
    setXactimateFiles,
    parsedEstimates,
    addParsedEstimate,
    toasts,
    showToast,
    dismissToast,
    exportWorkspaceJson,
    importWorkspaceJson,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
