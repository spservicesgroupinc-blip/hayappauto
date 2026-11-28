export type WorkspaceId = 'chat' | 'change-orders' | 'estimating' | 'vault';

export type BoardId = 'change-orders' | 'estimating' | 'vault';

export type ThemeMode = 'dark' | 'light';

export type ConnectionState = 'idle' | 'ready' | 'working' | 'error';

export type DocumentType = 'co_pdf' | 'supplement_pdf' | 'workbook' | 'gmail_draft';

export type CoTabOption = '' | 'CO-01' | 'CO-02' | 'CO-03' | 'CO-04' | 'CO-05';

export type EmailMode = 'draft' | 'send';

export type RecipientPreset = 'client' | 'dash' | 'pm' | 'estimator';

export type ModelPresetId = 'balanced' | 'estimating' | 'fast';

export interface ModelPresetConfig {
  id: ModelPresetId;
  label: string;
  description: string;
  model: string;
  fallbackModels: string[];
}

export const MODEL_PRESETS: ModelPresetConfig[] = [
  {
    id: 'balanced',
    label: 'Balanced Premium (Default)',
    description: 'Fast interactive tool calling & strict JSON accuracy for Change Orders and audits.',
    model: 'anthropic/claude-sonnet-5.5',
    fallbackModels: ['google/gemini-4-carbon', 'openai/gpt-6.1-sol'],
  },
  {
    id: 'estimating',
    label: 'Heavy Estimating / Multimodal',
    description: 'High-context auditing for large Xactimate scopes, comparisons, and supplements.',
    model: 'google/gemini-4-carbon',
    fallbackModels: ['anthropic/claude-sonnet-5.5', 'openai/gpt-6.1-sol'],
  },
  {
    id: 'fast',
    label: 'Fast / Low-Cost Routine COs',
    description: 'High-speed, economical execution for routine job lookups, COs, and email drafts.',
    model: 'anthropic/claude-haiku-5.5',
    fallbackModels: ['anthropic/claude-sonnet-5.5', 'google/gemini-4-carbon'],
  },
];

export const MAX_CO_LINE_ITEMS = 17;

export const HAYS_TEAM_MEMBERS = [
  'Kenny',
  'Lance',
  'Rhnea',
  'Jami',
  'Mary',
  'Russell',
  'Scott',
  'Angela',
  'Tarreck',
  'Ryan',
] as const;

export type TeamMember = (typeof HAYS_TEAM_MEMBERS)[number];

export const RECIPIENT_PRESETS: { id: RecipientPreset; label: string; description: string }[] = [
  { id: 'client', label: 'Client', description: 'Primary & secondary client emails from Open Jobs' },
  { id: 'dash', label: 'DASH', description: 'DASH job log address' },
  { id: 'pm', label: 'PM', description: 'Assigned Project Manager' },
  { id: 'estimator', label: 'Estimator', description: 'Assigned Job Estimator' },
];

export interface ToolTraceItem {
  tool: string;
  ok: boolean;
  durationMs: number;
  summary?: string;
}

export interface AgentUsageInfo {
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
}

export interface MessageErrorInfo {
  code: 'AUTH_REQUIRED' | 'SERVICE_NOT_FOUND' | 'CORS_OR_NETWORK' | 'SERVICE_ERROR' | 'UNKNOWN';
  title: string;
  details: string;
  httpStatus?: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'error';
  text: string;
  timestamp: string;
  modelUsed?: string;
  toolTrace?: ToolTraceItem[];
  usage?: AgentUsageInfo;
  errorInfo?: MessageErrorInfo;
}

export interface ChatSession {
  id: string;
  sessionId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: ChatMessage[];
}

export interface SavedDocument {
  id: string;
  type: DocumentType;
  label: string;
  url: string;
  fileId?: string;
  previewUrl?: string;
  jobNumber?: string;
  coTab?: string;
  createdAt: string;
  sourceSessionId?: string;
}

export interface ActiveJobContext {
  jobNumber: string;
  customer?: string;
  coTab?: string;
  updatedAt: string;
}

export interface LiveChangeOrderState {
  jobNumber?: string;
  customer?: string;
  projectManager?: string;
  coTab?: string;
  status?: string;
  financialSummary?: ChangeOrderFinancialSummary;
  pdfUrl?: string;
  pdfFileId?: string;
  pdfPreviewUrl?: string;
  workbookUrl?: string;
  gmailDraftUrl?: string;
  warnings: string[];
  summaryExcerpt?: string;
  updatedAt: string;
}

export interface LiveEstimatingState {
  jobNumber?: string;
  customer?: string;
  claimNumber?: string;
  auditId?: string;
  status?: string;
  openJobs: OpenJobListItem[];
  xactimateFiles: XactimateFile[];
  tradesDetected: string[];
  findings: string[];
  recommendedItems: AuditRecommendedItem[];
  estimatedSupplementTotal?: number;
  supplementPdfUrl?: string;
  supplementPdfFileId?: string;
  supplementPdfPreviewUrl?: string;
  supplementSheetUrl?: string;
  trackerSheetUrl?: string;
  gmailDraftUrl?: string;
  updatedAt: string;
}

export interface PreviewDocumentState {
  label: string;
  url: string;
  previewUrl: string;
  fileId?: string;
  type: DocumentType;
  jobNumber?: string;
}

export interface ChangeOrderLineItem {
  id: string;
  description: string;
  amount: string;
}

export interface ChangeOrderDraftInput {
  jobQuery: string;
  coTab: CoTabOption;
  projectManager: string;
  originalContractSum: string;
  insuranceRelated: boolean;
  priorCosAuthorized: boolean;
  briefDescription: string;
  lineItems: ChangeOrderLineItem[];
  includeEmail: boolean;
  emailMode: EmailMode;
  emailToPresets: RecipientPreset[];
  emailToCustom: string;
  emailCcTeam: TeamMember[];
  emailCcCustom: string;
  ccDash: boolean;
  emailNote: string;
}

export interface ChangeOrderFinancialSummary {
  originalContractSum?: number;
  priorAuthorizedChanges?: number;
  contractSumPriorToChange?: number;
  thisChangeOrderAmount?: number;
  newContractSum?: number;
  insuranceRelated?: boolean;
}

export interface ChangeOrderOperationResult {
  actionType: 'generate' | 'update_master' | 'email';
  status: string;
  jobNumber?: string;
  customer?: string;
  targetTab?: string;
  projectManager?: string;
  verificationPassed?: boolean;
  discrepancies: string[];
  reviewNotes: string[];
  updatesApplied: string[];
  financialSummary?: ChangeOrderFinancialSummary;
  workbookUrl?: string;
  pdfUrl?: string;
  pdfFileId?: string;
  pdfFileName?: string;
  emailSummary?: {
    mode: EmailMode;
    status: string;
    to: string[];
    cc: string[];
    subject?: string;
    gmailDraftsUrl?: string;
    attachedPdfUrl?: string;
  };
}

export interface MasterInfoUpdateInput {
  jobQuery: string;
  originalContractSum: string;
  projectManager: string;
  coTab: CoTabOption;
}

export interface EmailChangeOrderInput {
  jobQuery: string;
  coTab: CoTabOption;
  mode: EmailMode;
  toPresets: RecipientPreset[];
  toCustom: string;
  ccTeam: TeamMember[];
  ccCustom: string;
  ccDash: boolean;
  customMessage: string;
}

export interface XactimateFile {
  fileId: string;
  name: string;
  folder?: string;
  extension?: string;
  mimeType?: string;
  fileType: 'PDF' | 'ESX' | 'XML' | 'CSV' | 'Sheet' | 'Other';
  url?: string;
  modifiedTime?: string;
  sizeBytes?: number;
  jobNumber?: string;
}

export interface ParsedEstimateRoomItem {
  room?: string;
  selector?: string;
  description: string;
  quantity?: number | string;
  unit?: string;
  unitPrice?: number;
  total?: number;
}

export interface ParsedEstimateSummary {
  fileId: string;
  fileName?: string;
  fileUrl?: string;
  estimateType: 'carrier' | 'contractor';
  jobNumber?: string;
  claimNumber?: string;
  customer?: string;
  lineItemSubtotal?: number;
  rcv?: number;
  acv?: number;
  depreciation?: number;
  tax?: number;
  overheadAndProfit?: number;
  deductible?: number;
  roomsCount?: number;
  rooms?: string[];
  lineItemCount?: number;
  items?: ParsedEstimateRoomItem[];
  warnings?: string[];
  rawSummaryText?: string;
}

export interface AuditCompareInput {
  mode: 'single' | 'compare';
  carrierFileId: string;
  contractorFileId: string;
  jobNumber: string;
  claimNumber: string;
  customer: string;
  focusNotes: string;
}

export interface AuditRecommendedItem {
  room: string;
  selector: string;
  description: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  total: number;
  justification: string;
}

export interface AuditCompareResult {
  auditId: string;
  jobNumber?: string;
  customer?: string;
  claimNumber?: string;
  carrierFile?: { fileId: string; name: string; rcv?: number };
  contractorFile?: { fileId: string; name: string; rcv?: number } | null;
  tradesDetected: string[];
  findings: string[];
  supplementItemCount: number;
  estimatedSupplementTotal: number;
  recommendedSupplementItems: AuditRecommendedItem[];
  warnings: string[];
}

export interface SupplementItemInput {
  id: string;
  room: string;
  selector: string;
  description: string;
  quantity: string;
  unit: string;
  unitPrice: string;
  justification: string;
}

export interface SupplementReportInput {
  jobNumber: string;
  customer: string;
  claimNumber: string;
  carrierFileId: string;
  contractorFileId: string;
  auditId?: string;
  notes: string;
  items: SupplementItemInput[];
}

export interface SupplementReportResult {
  status: string;
  jobNumber: string;
  customer: string;
  claimNumber?: string;
  itemCount: number;
  supplementTotal: number;
  pdfFileId?: string;
  pdfFileName?: string;
  supplementSheetUrl?: string;
  supplementPdfUrl?: string;
  trackerSheetUrl?: string;
}

export interface EstimatingSetupResult {
  status: string;
  rootFolder?: { id: string; name: string; url: string };
  xactimateFolder?: { id: string; name: string; url: string };
  supplementFolder?: { id: string; name: string; url: string };
  trackerSheet?: { id: string; name: string; url: string };
  note?: string;
}

export interface EmailSupplementInput {
  mode: EmailMode;
  to: string;
  ccTeam: TeamMember[];
  ccCustom: string;
  ccDash: boolean;
  pdfFileId: string;
  jobNumber: string;
  claimNumber: string;
  subject: string;
  customMessage: string;
}

export interface JobCoTabSummary {
  tabName: string;
  used: boolean;
  amount?: number;
  description?: string;
  pdfUrl?: string;
}

export interface OpenJobListItem {
  jobNumber: string;
  customer: string;
  address?: string;
  estimator?: string;
  foreperson?: string;
  estimateAmount?: number;
  customerEmail?: string;
  status?: string;
}

export interface JobRecord {
  jobNumber: string;
  customer: string;
  phone?: string;
  email?: string;
  secondaryEmail?: string;
  address?: string;
  cityStateZip?: string;
  projectManager?: string;
  estimator?: string;
  forePerson?: string;
  supervisor?: string;
  dateOfWorkAuthorization?: string;
  dateStarted?: string;
  status?: string;
  invoiceStatus?: string;
  estimateAmount?: number;
  originalContractSum?: number;
  workbookUrl?: string;
  nextAvailableCoNumber?: number | null;
  coTabs: JobCoTabSummary[];
  rawSummary?: string;
  lookedUpAt: string;
}

export interface AppSettings {
  modelPreset: ModelPresetId;
  openRouterApiKey: string;
  appsScriptUrl: string;
  appsScriptSecret: string;
}

export interface BackendHealthStatus {
  ok: boolean;
  serverConfigured: boolean;
  hasOpenRouterKey: boolean;
  hasAppsScriptUrl: boolean;
  hasAppsScriptSecret: boolean;
  appsScriptVersion?: string;
  supportedActions: string[];
  message: string;
}

export interface ToastItem {
  id: string;
  message: string;
  variant: 'info' | 'success' | 'error';
}

export interface ConfirmDialogState {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: (() => void) | null;
}

export interface ExportBackupPayload {
  version: number;
  exportedAt: string;
  sessions: ChatSession[];
  activeSessionId: string;
  documents: SavedDocument[];
  jobHistory: JobRecord[];
  settings: {
    modelPreset: ModelPresetId;
    appsScriptUrl: string;
  };
}
