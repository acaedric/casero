import type {
  Business,
  Client,
  PlanTier,
  Seller,
  SessionState,
  Transaction,
  TransactionItem,
  TransactionSource,
  TransactionType,
  UserAccount,
  VoiceCalibration,
} from '../types/domain';

export interface CreateClientInput {
  name: string;
  aliases: string[];
  contextNotes: string;
  address: string;
  phone: string;
  photoDataUrl: string | null;
}

export interface CreateTransactionInput {
  clientId: string;
  sellerId: string;
  type: TransactionType;
  amountCents: number;
  items: TransactionItem[];
  note: string;
  rawTranscript: string | null;
  source: TransactionSource;
}

export interface CreateSellerInput {
  name: string;
  role: 'owner' | 'staff';
  pinHash: string | null;
  pinSalt: string | null;
}

export interface WorkspaceSnapshot {
  user: UserAccount;
  business: Business;
  sellers: Seller[];
  clients: Client[];
  transactions: Transaction[];
}

export interface DataRepository {
  ensureSeeded(): void;
  getSession(): SessionState | null;
  setSession(session: SessionState | null): void;

  findUserByEmailOrUsername(identifier: string): UserAccount | null;
  getUserById(userId: string): UserAccount | null;
  createAccount(params: {
    email: string;
    username: string;
    businessName: string;
    passwordHash: string;
    passwordSalt: string;
    plan?: PlanTier;
  }): WorkspaceSnapshot;
  updateUserPassword(
    userId: string,
    passwordHash: string | null,
    passwordSalt: string | null
  ): UserAccount;

  getWorkspace(userId: string): WorkspaceSnapshot | null;

  updateBusiness(businessId: string, patch: Partial<Omit<Business, 'id' | 'createdAt'>>): Business;

  getClients(businessId: string): Client[];
  createClient(businessId: string, input: CreateClientInput): Client;
  updateClient(clientId: string, patch: Partial<CreateClientInput>): Client;
  deleteClient(clientId: string): void;

  getSellers(businessId: string): Seller[];
  createSeller(businessId: string, input: CreateSellerInput): Seller;
  updateSeller(
    sellerId: string,
    patch: Partial<{
      name: string;
      pinHash: string | null;
      pinSalt: string | null;
      hasPin: boolean;
      calibration: VoiceCalibration;
    }>
  ): Seller;
  deleteSeller(sellerId: string): void;

  getTransactions(businessId: string): Transaction[];
  createTransaction(businessId: string, input: CreateTransactionInput): Transaction;
  reverseTransaction(transactionId: string, sellerId: string, reason: string): Transaction;

  exportRawJson(businessId: string): string;
  resetDemoData(): SessionState;
}
