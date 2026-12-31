import { SEED_ACCOUNT_CONFIG } from '../config/plans';
import { WAKE_WORD_DISPLAY } from '../config/voiceAgent';
import type {
  Business,
  Client,
  PlanTier,
  Seller,
  SessionState,
  Transaction,
  UserAccount,
  VoiceCalibration,
} from '../types/domain';
import { generateId } from '../utils/security';
import type {
  CreateClientInput,
  CreateSellerInput,
  CreateTransactionInput,
  DataRepository,
  WorkspaceSnapshot,
} from './DataRepository';

const STORAGE_KEY = 'casero_db_v1';
const SESSION_KEY = 'casero_session_v1';

interface LocalDbSchema {
  version: number;
  users: UserAccount[];
  businesses: Business[];
  sellers: Seller[];
  clients: Client[];
  transactions: Transaction[];
}

function buildSeedDb(): LocalDbSchema {
  const now = new Date();
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3600 * 1000).toISOString();
  const daysAgo = (d: number) => new Date(now.getTime() - d * 24 * 3600 * 1000).toISOString();

  const userId = 'usr_seed_bodegamily';
  const businessId = 'biz_seed_bodegamily';
  const sellerOwnerId = 'sel_seed_mily';
  const sellerStaffId = 'sel_seed_diego';

  const clientCarmenId = 'cli_seed_carmen';
  const clientLuchoId = 'cli_seed_lucho';
  const clientCarlosId = 'cli_seed_carlos';
  const clientRosaId = 'cli_seed_rosa';

  return {
    version: 1,
    users: [
      {
        id: userId,
        email: SEED_ACCOUNT_CONFIG.email,
        username: SEED_ACCOUNT_CONFIG.username,
        isSeedAccount: true,
        passwordHash: null,
        passwordSalt: null,
        businessId,
        createdAt: daysAgo(14),
      },
    ],
    businesses: [
      {
        id: businessId,
        name: SEED_ACCOUNT_CONFIG.defaultBusinessName,
        ownerFullName: '',
        address: '',
        phone: '',
        ruc: '',
        plan: SEED_ACCOUNT_CONFIG.initialPlan,
        profileComplete: false,
        activeSellerId: sellerOwnerId,
        soundEnabled: true,
        hapticsEnabled: true,
        createdAt: daysAgo(14),
        updatedAt: daysAgo(14),
      },
    ],
    sellers: [
      {
        id: sellerOwnerId,
        businessId,
        name: 'Mily',
        role: 'owner',
        pinHash: null,
        pinSalt: null,
        hasPin: false,
        calibration: {
          samplePhrases: [
            `${WAKE_WORD_DISPLAY}, fía a Carmen 6 soles con cincuenta`,
            'Anota un sol de pan y una leche azul',
          ],
          glossary: ['leche pura vida', 'leche azul', 'pan francés', 'gaseosita', 'inca kola', 'agua cielo'],
          updatedAt: daysAgo(3),
        },
        createdAt: daysAgo(14),
      },
      {
        id: sellerStaffId,
        businessId,
        name: 'Diego',
        role: 'staff',
        pinHash: null,
        pinSalt: null,
        hasPin: false,
        calibration: {
          samplePhrases: [],
          glossary: ['galleta soda', 'huevo', 'arroz costeño'],
          updatedAt: null,
        },
        createdAt: daysAgo(10),
      },
    ],
    clients: [
      {
        id: clientCarmenId,
        businessId,
        name: 'Carmen',
        aliases: ['Carmencita', 'Sra. Carmen'],
        contextNotes: 'Vive en el segundo piso frente al parque',
        address: 'Jr. Las Flores 214',
        phone: '987654321',
        photoDataUrl: null,
        createdAt: daysAgo(12),
        updatedAt: daysAgo(2),
      },
      {
        id: clientLuchoId,
        businessId,
        name: 'Don Lucho',
        aliases: ['Luis', 'El tío'],
        contextNotes: 'Tío de otro vecino, siempre viene por pan en la mañana',
        address: 'Pasaje Olaya 108',
        phone: '',
        photoDataUrl: null,
        createdAt: daysAgo(10),
        updatedAt: daysAgo(4),
      },
      {
        id: clientCarlosId,
        businessId,
        name: 'Carlos',
        aliases: ['Carlitos'],
        contextNotes: 'Pasea 3 perros grandes por la tarde',
        address: 'Av. Principal 450',
        phone: '945112233',
        photoDataUrl: null,
        createdAt: daysAgo(8),
        updatedAt: daysAgo(1),
      },
      {
        id: clientRosaId,
        businessId,
        name: 'Señora Rosa',
        aliases: ['Rosita'],
        contextNotes: 'Puesto de jugos de la esquina',
        address: 'Mercado Central puesto 12',
        phone: '912334455',
        photoDataUrl: null,
        createdAt: daysAgo(6),
        updatedAt: daysAgo(6),
      },
    ],
    transactions: [
      {
        id: 'tx_seed_1',
        businessId,
        clientId: clientLuchoId,
        sellerId: sellerOwnerId,
        type: 'credit',
        amountCents: 1200,
        items: [
          { name: 'pan francés', quantity: 6 },
          { name: 'mantequilla', quantity: 1 },
          { name: 'huevos', quantity: 10 },
        ],
        note: '',
        rawTranscript: `${WAKE_WORD_DISPLAY}, fía a Don Lucho 12 soles de pan, mantequilla y huevos`,
        source: 'voice',
        reversedAt: null,
        reversedBySellerId: null,
        reversalReason: null,
        createdAt: hoursAgo(28),
      },
      {
        id: 'tx_seed_2',
        businessId,
        clientId: clientCarlosId,
        sellerId: sellerStaffId,
        type: 'credit',
        amountCents: 450,
        items: [
          { name: 'agua cielo', quantity: 2 },
          { name: 'galleta soda', quantity: 1 },
        ],
        note: '',
        rawTranscript: null,
        source: 'manual',
        reversedAt: null,
        reversedBySellerId: null,
        reversalReason: null,
        createdAt: hoursAgo(5),
      },
      {
        id: 'tx_seed_3',
        businessId,
        clientId: clientLuchoId,
        sellerId: sellerOwnerId,
        type: 'payment',
        amountCents: 500,
        items: [],
        note: 'Abono en efectivo',
        rawTranscript: `${WAKE_WORD_DISPLAY}, Don Lucho abonó 5 soles`,
        source: 'voice',
        reversedAt: null,
        reversedBySellerId: null,
        reversalReason: null,
        createdAt: hoursAgo(2),
      },
      {
        id: 'tx_seed_4',
        businessId,
        clientId: clientRosaId,
        sellerId: sellerOwnerId,
        type: 'credit',
        amountCents: 800,
        items: [{ name: 'azúcar rubia', quantity: 2 }],
        note: '',
        rawTranscript: null,
        source: 'manual',
        reversedAt: null,
        reversedBySellerId: null,
        reversalReason: null,
        createdAt: daysAgo(2),
      },
      {
        id: 'tx_seed_5',
        businessId,
        clientId: clientRosaId,
        sellerId: sellerOwnerId,
        type: 'payment',
        amountCents: 800,
        items: [],
        note: 'Canceló completo',
        rawTranscript: null,
        source: 'manual',
        reversedAt: null,
        reversedBySellerId: null,
        reversalReason: null,
        createdAt: hoursAgo(20),
      },
    ],
  };
}

export class LocalStorageRepository implements DataRepository {
  private readDb(): LocalDbSchema {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        const seeded = buildSeedDb();
        this.writeDb(seeded);
        return seeded;
      }
      const parsed = JSON.parse(raw) as LocalDbSchema;
      if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.users)) {
        const seeded = buildSeedDb();
        this.writeDb(seeded);
        return seeded;
      }
      return parsed;
    } catch {
      const seeded = buildSeedDb();
      this.writeDb(seeded);
      return seeded;
    }
  }

  private writeDb(db: LocalDbSchema): void {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  }

  ensureSeeded(): void {
    const db = this.readDb();
    const hasSeed = db.users.some(
      (u) => u.email.toLowerCase() === SEED_ACCOUNT_CONFIG.email.toLowerCase()
    );
    if (!hasSeed) {
      const seeded = buildSeedDb();
      this.writeDb(seeded);
    }
  }

  getSession(): SessionState | null {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as SessionState;
      if (!parsed?.userId || !parsed?.businessId) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  setSession(session: SessionState | null): void {
    if (!session) {
      localStorage.removeItem(SESSION_KEY);
      return;
    }
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  }

  findUserByEmailOrUsername(identifier: string): UserAccount | null {
    const norm = identifier.trim().toLowerCase();
    if (!norm) return null;
    const db = this.readDb();
    return (
      db.users.find(
        (u) => u.email.toLowerCase() === norm || u.username.toLowerCase() === norm
      ) ?? null
    );
  }

  getUserById(userId: string): UserAccount | null {
    const db = this.readDb();
    return db.users.find((u) => u.id === userId) ?? null;
  }

  createAccount(params: {
    email: string;
    username: string;
    businessName: string;
    passwordHash: string;
    passwordSalt: string;
    plan?: PlanTier;
  }): WorkspaceSnapshot {
    const db = this.readDb();
    const emailNorm = params.email.trim().toLowerCase();
    const userNorm = params.username.trim();
    if (db.users.some((u) => u.email.toLowerCase() === emailNorm)) {
      throw new Error('Ya existe una cuenta registrada con ese correo.');
    }
    if (db.users.some((u) => u.username.toLowerCase() === userNorm.toLowerCase())) {
      throw new Error('Ese nombre de usuario ya está en uso.');
    }

    const now = new Date().toISOString();
    const userId = generateId('usr');
    const businessId = generateId('biz');
    const sellerId = generateId('sel');

    const user: UserAccount = {
      id: userId,
      email: emailNorm,
      username: userNorm,
      passwordHash: params.passwordHash,
      passwordSalt: params.passwordSalt,
      businessId,
      createdAt: now,
    };

    const business: Business = {
      id: businessId,
      name: params.businessName.trim() || userNorm,
      ownerFullName: '',
      address: '',
      phone: '',
      ruc: '',
      plan: params.plan ?? 'FREE',
      profileComplete: false,
      activeSellerId: sellerId,
      soundEnabled: true,
      hapticsEnabled: true,
      createdAt: now,
      updatedAt: now,
    };

    const seller: Seller = {
      id: sellerId,
      businessId,
      name: userNorm,
      role: 'owner',
      pinHash: null,
      pinSalt: null,
      hasPin: false,
      calibration: { samplePhrases: [], glossary: [], updatedAt: null },
      createdAt: now,
    };

    db.users.push(user);
    db.businesses.push(business);
    db.sellers.push(seller);
    this.writeDb(db);

    return { user, business, sellers: [seller], clients: [], transactions: [] };
  }

  updateUserPassword(
    userId: string,
    passwordHash: string | null,
    passwordSalt: string | null
  ): UserAccount {
    const db = this.readDb();
    const user = db.users.find((u) => u.id === userId);
    if (!user) throw new Error('Usuario no encontrado.');
    user.passwordHash = passwordHash;
    user.passwordSalt = passwordSalt;
    this.writeDb(db);
    return user;
  }

  getWorkspace(userId: string): WorkspaceSnapshot | null {
    const db = this.readDb();
    const user = db.users.find((u) => u.id === userId);
    if (!user) return null;
    const business = db.businesses.find((b) => b.id === user.businessId);
    if (!business) return null;

    const sellers = db.sellers.filter((s) => s.businessId === business.id);
    const clients = db.clients
      .filter((c) => c.businessId === business.id)
      .sort((a, b) => a.name.localeCompare(b.name, 'es'));
    const transactions = db.transactions
      .filter((t) => t.businessId === business.id)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    return { user, business, sellers, clients, transactions };
  }

  updateBusiness(
    businessId: string,
    patch: Partial<Omit<Business, 'id' | 'createdAt'>>
  ): Business {
    const db = this.readDb();
    const biz = db.businesses.find((b) => b.id === businessId);
    if (!biz) throw new Error('Negocio no encontrado.');
    Object.assign(biz, patch, { updatedAt: new Date().toISOString() });
    this.writeDb(db);
    return biz;
  }

  getClients(businessId: string): Client[] {
    const db = this.readDb();
    return db.clients
      .filter((c) => c.businessId === businessId)
      .sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }

  createClient(businessId: string, input: CreateClientInput): Client {
    const db = this.readDb();
    const now = new Date().toISOString();
    const client: Client = {
      id: generateId('cli'),
      businessId,
      name: input.name.trim(),
      aliases: input.aliases.map((a) => a.trim()).filter(Boolean),
      contextNotes: input.contextNotes.trim(),
      address: input.address.trim(),
      phone: input.phone.trim(),
      photoDataUrl: input.photoDataUrl,
      createdAt: now,
      updatedAt: now,
    };
    db.clients.push(client);
    this.writeDb(db);
    return client;
  }

  updateClient(clientId: string, patch: Partial<CreateClientInput>): Client {
    const db = this.readDb();
    const client = db.clients.find((c) => c.id === clientId);
    if (!client) throw new Error('Cliente no encontrado.');
    if (patch.name !== undefined) client.name = patch.name.trim();
    if (patch.aliases !== undefined) client.aliases = patch.aliases.map((a) => a.trim()).filter(Boolean);
    if (patch.contextNotes !== undefined) client.contextNotes = patch.contextNotes.trim();
    if (patch.address !== undefined) client.address = patch.address.trim();
    if (patch.phone !== undefined) client.phone = patch.phone.trim();
    if (patch.photoDataUrl !== undefined) client.photoDataUrl = patch.photoDataUrl;
    client.updatedAt = new Date().toISOString();
    this.writeDb(db);
    return client;
  }

  deleteClient(clientId: string): void {
    const db = this.readDb();
    db.clients = db.clients.filter((c) => c.id !== clientId);
    this.writeDb(db);
  }

  getSellers(businessId: string): Seller[] {
    const db = this.readDb();
    return db.sellers.filter((s) => s.businessId === businessId);
  }

  createSeller(businessId: string, input: CreateSellerInput): Seller {
    const db = this.readDb();
    const seller: Seller = {
      id: generateId('sel'),
      businessId,
      name: input.name.trim(),
      role: input.role,
      pinHash: input.pinHash,
      pinSalt: input.pinSalt,
      hasPin: Boolean(input.pinHash && input.pinSalt),
      calibration: { samplePhrases: [], glossary: [], updatedAt: null },
      createdAt: new Date().toISOString(),
    };
    db.sellers.push(seller);
    this.writeDb(db);
    return seller;
  }

  updateSeller(
    sellerId: string,
    patch: Partial<{
      name: string;
      pinHash: string | null;
      pinSalt: string | null;
      hasPin: boolean;
      calibration: VoiceCalibration;
    }>
  ): Seller {
    const db = this.readDb();
    const seller = db.sellers.find((s) => s.id === sellerId);
    if (!seller) throw new Error('Vendedor no encontrado.');
    if (patch.name !== undefined) seller.name = patch.name.trim();
    if (patch.pinHash !== undefined) seller.pinHash = patch.pinHash;
    if (patch.pinSalt !== undefined) seller.pinSalt = patch.pinSalt;
    if (patch.hasPin !== undefined) seller.hasPin = patch.hasPin;
    if (patch.calibration !== undefined) seller.calibration = patch.calibration;
    this.writeDb(db);
    return seller;
  }

  deleteSeller(sellerId: string): void {
    const db = this.readDb();
    const seller = db.sellers.find((s) => s.id === sellerId);
    if (!seller) return;
    if (seller.role === 'owner') {
      throw new Error('No se puede eliminar al vendedor principal.');
    }
    db.sellers = db.sellers.filter((s) => s.id !== sellerId);
    const biz = db.businesses.find((b) => b.id === seller.businessId);
    if (biz && biz.activeSellerId === sellerId) {
      const owner = db.sellers.find((s) => s.businessId === biz.id && s.role === 'owner');
      if (owner) biz.activeSellerId = owner.id;
    }
    this.writeDb(db);
  }

  getTransactions(businessId: string): Transaction[] {
    const db = this.readDb();
    return db.transactions
      .filter((t) => t.businessId === businessId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  createTransaction(businessId: string, input: CreateTransactionInput): Transaction {
    if (!Number.isInteger(input.amountCents) || input.amountCents <= 0) {
      throw new Error('El monto debe ser mayor a S/ 0.00.');
    }
    const db = this.readDb();
    const tx: Transaction = {
      id: generateId('tx'),
      businessId,
      clientId: input.clientId,
      sellerId: input.sellerId,
      type: input.type,
      amountCents: input.amountCents,
      items: input.items.map((i) => ({ name: i.name.trim(), quantity: i.quantity })),
      note: input.note.trim(),
      rawTranscript: input.rawTranscript,
      source: input.source,
      reversedAt: null,
      reversedBySellerId: null,
      reversalReason: null,
      createdAt: new Date().toISOString(),
    };
    db.transactions.unshift(tx);
    this.writeDb(db);
    return tx;
  }

  reverseTransaction(transactionId: string, sellerId: string, reason: string): Transaction {
    const db = this.readDb();
    const tx = db.transactions.find((t) => t.id === transactionId);
    if (!tx) throw new Error('Movimiento no encontrado.');
    if (tx.reversedAt) return tx;
    tx.reversedAt = new Date().toISOString();
    tx.reversedBySellerId = sellerId;
    tx.reversalReason = reason.trim() || 'Anulado por el vendedor';
    this.writeDb(db);
    return tx;
  }

  exportRawJson(businessId: string): string {
    const db = this.readDb();
    const business = db.businesses.find((b) => b.id === businessId);
    const sellers = db.sellers
      .filter((s) => s.businessId === businessId)
      .map(({ pinHash: _h, pinSalt: _s, ...rest }) => rest);
    const clients = db.clients.filter((c) => c.businessId === businessId);
    const transactions = db.transactions.filter((t) => t.businessId === businessId);
    return JSON.stringify(
      { exportedAt: new Date().toISOString(), business, sellers, clients, transactions },
      null,
      2
    );
  }

  resetDemoData(): SessionState {
    const seeded = buildSeedDb();
    this.writeDb(seeded);
    const session: SessionState = {
      userId: seeded.users[0].id,
      businessId: seeded.businesses[0].id,
    };
    this.setSession(session);
    return session;
  }
}

export const repository: DataRepository = new LocalStorageRepository();
