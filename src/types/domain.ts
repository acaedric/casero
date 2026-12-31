export type PlanTier = 'FREE' | 'PRO';

export type AppView = 'home' | 'clients' | 'movements' | 'sellers' | 'profile';

export type TransactionType = 'credit' | 'payment';

export type TransactionSource = 'voice' | 'manual' | 'initial_balance';

export interface BulkBalanceEntry {
  clientName: string;
  amountCents: number;
  note: string;
}

export interface UserAccount {
  id: string;
  email: string;
  username: string;
  isSeedAccount?: boolean;
  passwordHash: string | null;
  passwordSalt: string | null;
  businessId: string;
  createdAt: string;
}

export interface Business {
  id: string;
  name: string;
  ownerFullName: string;
  address: string;
  phone: string;
  ruc: string;
  plan: PlanTier;
  profileComplete: boolean;
  activeSellerId: string;
  soundEnabled: boolean;
  hapticsEnabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface VoiceCalibration {
  samplePhrases: string[];
  glossary: string[];
  updatedAt: string | null;
}

export interface Seller {
  id: string;
  businessId: string;
  name: string;
  role: 'owner' | 'staff';
  pinHash: string | null;
  pinSalt: string | null;
  hasPin: boolean;
  calibration: VoiceCalibration;
  createdAt: string;
}

export interface Client {
  id: string;
  businessId: string;
  name: string;
  aliases: string[];
  contextNotes: string;
  address: string;
  phone: string;
  photoDataUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TransactionItem {
  name: string;
  quantity: number;
}

export interface Transaction {
  id: string;
  businessId: string;
  clientId: string;
  sellerId: string;
  type: TransactionType;
  /** Stored strictly as integer cents (e.g. 650 = S/ 6.50). */
  amountCents: number;
  items: TransactionItem[];
  note: string;
  rawTranscript: string | null;
  source: TransactionSource;
  reversedAt: string | null;
  reversedBySellerId: string | null;
  reversalReason: string | null;
  createdAt: string;
}

export type VoiceIntent =
  | 'register_credit'
  | 'register_payment'
  | 'query_debt'
  | 'navigate'
  | 'needs_clarification';

export interface VoiceCommand {
  intent: VoiceIntent;
  clientId?: string | null;
  clientNameSpoken?: string | null;
  amountCents?: number | null;
  items: TransactionItem[];
  targetView?: AppView | null;
  queryScope?: 'client' | 'top_debtor' | 'total' | null;
  candidateClientIds: string[];
  clarificationQuestion?: string | null;
  spokenSummary: string;
  confidence: 'high' | 'medium' | 'low';
}

export interface ClientVoiceSummary {
  id: string;
  name: string;
  aliases: string[];
  contextNotes: string;
}

export interface VoiceContextPayload {
  transcript: string;
  hasActiveClient: boolean;
}

export interface SessionState {
  userId: string;
  businessId: string;
}

export interface UndoToastState {
  transactionId: string;
  message: string;
  detail: string;
  createdAt: number;
}

export type LimitReason = 'clients' | 'sellers' | 'csv_export' | 'drive_backup' | 'general';

export type DriveConnectionStatus = 'disconnected' | 'connected' | 'expired';

export type DriveBackupMode = 'google' | 'demo';

export type DriveBackupRecordStatus = 'saved' | 'pending' | 'error';

export interface DriveBackupHistoryItem {
  /** Local calendar date YYYY-MM-DD */
  dateKey: string;
  fileName: string;
  fileId: string | null;
  movementsCount: number;
  totalCreditsCents: number;
  totalPaymentsCents: number;
  netCents: number;
  status: DriveBackupRecordStatus;
  updatedAt: string;
  errorMessage?: string | null;
  mode: DriveBackupMode;
}

export interface DriveBackupBusinessConfig {
  mode: DriveBackupMode;
  customClientId: string;
  connectedEmail: string | null;
  connectedName: string | null;
  wasConnected: boolean;
  autoBackupEnabled: boolean;
  /** Suggested daily close time in 24h HH:mm format, default "22:00" */
  closeTime: string;
  lastBackupAt: string | null;
  rootFolderId: string | null;
  businessFolderId: string | null;
  /** Maps YYYY-MM-DD -> Google Drive fileId to update in place without duplicates */
  fileIdByDate: Record<string, string>;
  /** Maps YYYY-MM-DD -> ISO timestamp of last successful upload */
  lastSyncedAtByDate: Record<string, string>;
  /** Dates awaiting upload (due to offline or expired session) */
  pendingDates: string[];
  /** Latest 7 daily backup records */
  history: DriveBackupHistoryItem[];
}

