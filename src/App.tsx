import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, X } from 'lucide-react';
import { AppShell } from './components/AppShell';
import { AuthView } from './components/AuthView';
import { BulkBalancesModal } from './components/BulkBalancesModal';
import { ClientDetailView } from './components/ClientDetailView';
import { ClientFormModal } from './components/ClientFormModal';
import { ClientsView } from './components/ClientsView';
import { DriveBackupCard } from './components/DriveBackupCard';
import { DriveBackupConfirmModal } from './components/DriveBackupConfirmModal';
import { HomeView } from './components/HomeView';
import { MovementsView } from './components/MovementsView';
import { PinPromptModal } from './components/PinPromptModal';
import { ProfileView } from './components/ProfileView';
import { QuickTransactionModal } from './components/QuickTransactionModal';
import { SellersView } from './components/SellersView';
import { UndoToast } from './components/UndoToast';
import { UpgradeModal } from './components/UpgradeModal';
import { VoiceOverlaySheet, type VoiceSheetState } from './components/VoiceOverlaySheet';
import { PLAN_CONFIGS, SEED_ACCOUNT_CONFIG } from './config/plans';
import { WAKE_WORD_DISPLAY, stripLeadingWakeWord } from './config/voiceAgent';
import { useDriveBackup, type BackupPlanItemPreview } from './hooks/useDriveBackup';
import { useVoiceEngine } from './hooks/useVoiceEngine';
import { useWakeLock } from './hooks/useWakeLock';
import type { WorkspaceSnapshot } from './repositories/DataRepository';
import { repository } from './repositories/LocalStorageRepository';
import { fetchSeedPasswordStatus } from './services/authService';
import { tryLocalFastPath } from './services/localVoiceFastPath';
import { interpretVoiceCommand, VoiceInterpretError } from './services/voiceInterpreterService';
import type {
  AppView,
  BulkBalanceEntry,
  Business,
  Client,
  LimitReason,
  PlanTier,
  Seller,
  SessionState,
  TransactionItem,
  TransactionType,
  UndoToastState,
  VoiceCommand,
} from './types/domain';
import {
  playErrorFeedback,
  playListenStartFeedback,
  playSuccessFeedback,
  speakBrief,
} from './utils/audio';
import {
  calculateAllBalancesMap,
  calculateClientBalanceCents,
  calculateTotalReceivableCents,
  formatSoles,
} from './utils/currency';
import { formatItemsSummary, normalizeSearch } from './utils/format';

const UNDO_DURATION_MS = 8000;
const SIGNED_OUT_FLAG = 'casero_explicit_signout_v1';

const INITIAL_VOICE_SHEET: VoiceSheetState = {
  open: false,
  status: 'listening',
  contextClient: null,
  transcript: '',
  message: '',
  pendingCommand: null,
  candidateClients: [],
};

export function App() {
  const [session, setSession] = useState<SessionState | null>(null);
  const [workspace, setWorkspace] = useState<WorkspaceSnapshot | null>(null);
  const [bootReady, setBootReady] = useState(false);

  const [currentView, setCurrentView] = useState<AppView>('home');
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);

  const [txModal, setTxModal] = useState<{
    open: boolean;
    type: TransactionType;
    clientId?: string;
    note?: string;
  }>({ open: false, type: 'credit' });

  const [clientModal, setClientModal] = useState<{ open: boolean; editing: Client | null }>({
    open: false,
    editing: null,
  });

  const [upgradeModal, setUpgradeModal] = useState<{ open: boolean; reason: LimitReason }>({
    open: false,
    reason: 'general',
  });

  const [pinSeller, setPinSeller] = useState<Seller | null>(null);
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [driveConfirmModal, setDriveConfirmModal] = useState<{
    open: boolean;
    items: BackupPlanItemPreview[];
    forceReconnect: boolean;
  }>({ open: false, items: [], forceReconnect: false });
  const [voiceSheet, setVoiceSheet] = useState<VoiceSheetState>(INITIAL_VOICE_SHEET);
  const [isProcessingVoice, setIsProcessingVoice] = useState(false);
  const [undoToast, setUndoToast] = useState<UndoToastState | null>(null);
  const undoTimerRef = useRef<number | null>(null);
  const [statusToast, setStatusToast] = useState<{
    message: string;
    detail?: string;
    createdAt: number;
  } | null>(null);
  const statusTimerRef = useRef<number | null>(null);

  // Bootstrap repository & initial seed session
  useEffect(() => {
    repository.ensureSeeded();
    const existing = repository.getSession();
    if (existing) {
      const ws = repository.getWorkspace(existing.userId);
      if (ws) {
        setSession(existing);
        setWorkspace(ws);
        setBootReady(true);
        return;
      }
    }

    const explicitlySignedOut = localStorage.getItem(SIGNED_OUT_FLAG) === '1';
    if (explicitlySignedOut) {
      setBootReady(true);
      return;
    }

    // Check if seed account can auto-start (no server seed password and no local password set yet)
    void fetchSeedPasswordStatus().then(({ hasServerSeedPassword }) => {
      const seedUser = repository.findUserByEmailOrUsername(SEED_ACCOUNT_CONFIG.email);
      if (seedUser && !seedUser.passwordHash && !hasServerSeedPassword) {
        const nextSession: SessionState = {
          userId: seedUser.id,
          businessId: seedUser.businessId,
        };
        repository.setSession(nextSession);
        const ws = repository.getWorkspace(seedUser.id);
        setSession(nextSession);
        setWorkspace(ws);
      }
      setBootReady(true);
    });
  }, []);

  const refreshWorkspace = useCallback((userId: string) => {
    const ws = repository.getWorkspace(userId);
    setWorkspace(ws);
  }, []);

  const business = workspace?.business ?? null;
  const activeSeller = useMemo(
    () => workspace?.sellers.find((s) => s.id === business?.activeSellerId) ?? workspace?.sellers[0],
    [business?.activeSellerId, workspace?.sellers]
  );
  const selectedClient = useMemo(
    () => workspace?.clients.find((c) => c.id === selectedClientId) ?? null,
    [selectedClientId, workspace?.clients]
  );

  const showUndoToast = useCallback((toast: Omit<UndoToastState, 'createdAt'>) => {
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
    }
    setUndoToast({ ...toast, createdAt: Date.now() });
    undoTimerRef.current = window.setTimeout(() => {
      setUndoToast(null);
      undoTimerRef.current = null;
    }, UNDO_DURATION_MS);
  }, []);

  const showStatusToast = useCallback((message: string, detail?: string) => {
    if (statusTimerRef.current !== null) {
      window.clearTimeout(statusTimerRef.current);
    }
    setUndoToast(null);
    setStatusToast({ message, detail, createdAt: Date.now() });
    statusTimerRef.current = window.setTimeout(() => {
      setStatusToast(null);
      statusTimerRef.current = null;
    }, 5500);
  }, []);

  useEffect(() => {
    return () => {
      if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
      if (statusTimerRef.current !== null) window.clearTimeout(statusTimerRef.current);
    };
  }, []);

  const wakeLock = useWakeLock();
  const handleWakeLockChange = useCallback(
    (shouldLock: boolean) => {
      if (shouldLock) void wakeLock.requestLock();
      else void wakeLock.releaseLock();
    },
    [wakeLock]
  );

  const driveBackup = useDriveBackup({
    business,
    clients: workspace?.clients ?? [],
    sellers: workspace?.sellers ?? [],
    transactions: workspace?.transactions ?? [],
    onNotify: showStatusToast,
  });

  const openDriveBackupConfirm = useCallback(
    (explicitDates?: string[], forceReconnect = false) => {
      const items = driveBackup.buildBackupPreview(explicitDates);
      setDriveConfirmModal({ open: true, items, forceReconnect });
    },
    [driveBackup]
  );

  const handleConfirmDriveBackup = useCallback(async () => {
    const dates = driveConfirmModal.items.map((item) => item.dateKey);
    if (dates.length === 0) {
      setDriveConfirmModal({ open: false, items: [], forceReconnect: false });
      return;
    }
    const shouldReconnect =
      driveConfirmModal.forceReconnect ||
      (driveBackup.config.mode === 'google' && driveBackup.connectionStatus === 'expired');

    if (shouldReconnect) {
      await driveBackup.reconnectAndBackup(dates, workspace?.user.email);
    } else {
      await driveBackup.executeBackupForDates(dates, { isAuto: false });
    }
    setDriveConfirmModal({ open: false, items: [], forceReconnect: false });
  }, [driveBackup, driveConfirmModal, workspace?.user.email]);

  const scrollToDriveBackupCard = useCallback(() => {
    setSelectedClientId(null);
    setCurrentView('profile');
    window.setTimeout(() => {
      document.getElementById('drive-backup-card')?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }, 80);
  }, []);

  const recordTransaction = useCallback(
    (params: {
      clientId: string;
      type: TransactionType;
      amountCents: number;
      items: TransactionItem[];
      note: string;
      rawTranscript: string | null;
      source: 'voice' | 'manual';
    }) => {
      if (!session || !workspace || !activeSeller) return;
      const client = workspace.clients.find((c) => c.id === params.clientId);
      if (!client) return;

      const tx = repository.createTransaction(session.businessId, {
        clientId: params.clientId,
        sellerId: activeSeller.id,
        type: params.type,
        amountCents: params.amountCents,
        items: params.items,
        note: params.note,
        rawTranscript: params.rawTranscript,
        source: params.source,
      });

      refreshWorkspace(session.userId);
      const actionLabel = params.type === 'credit' ? 'Fiado' : 'Pago';
      const amountLabel = formatSoles(params.amountCents);
      const itemsSummary = formatItemsSummary(params.items);

      playSuccessFeedback(workspace.business.soundEnabled, workspace.business.hapticsEnabled);
      if (params.source === 'voice') {
        speakBrief(`Listo, ${actionLabel.toLowerCase()} de ${amountLabel} para ${client.name}`, workspace.business.soundEnabled);
      }

      showUndoToast({
        transactionId: tx.id,
        message: `${actionLabel} ${amountLabel} · ${client.name}`,
        detail: itemsSummary || params.note || (params.source === 'voice' ? 'Registrado por voz' : 'Registrado manualmente'),
      });
    },
    [activeSeller, refreshWorkspace, session, showUndoToast, workspace]
  );

  const handleSaveBulkBalances = useCallback(
    (entries: BulkBalanceEntry[]) => {
      if (!session || !workspace || !activeSeller || entries.length === 0) return;

      const existingByKey = new Map<string, string>();
      for (const client of workspace.clients) {
        const key = normalizeSearch(client.name).replace(/\s+/g, ' ').trim();
        if (key && !existingByKey.has(key)) {
          existingByKey.set(key, client.id);
        }
      }

      let savedCount = 0;
      let createdClients = 0;
      let totalAmountCents = 0;

      for (const entry of entries) {
        const cleanName = entry.clientName.trim();
        const key = normalizeSearch(cleanName).replace(/\s+/g, ' ').trim();
        if (!cleanName || !key || entry.amountCents <= 0) continue;

        let clientId = existingByKey.get(key);
        if (!clientId) {
          const created = repository.createClient(session.businessId, {
            name: cleanName,
            aliases: [],
            contextNotes: '',
            address: '',
            phone: '',
            photoDataUrl: null,
          });
          clientId = created.id;
          existingByKey.set(key, clientId);
          createdClients += 1;
        }

        repository.createTransaction(session.businessId, {
          clientId,
          sellerId: activeSeller.id,
          type: 'credit',
          amountCents: entry.amountCents,
          items: [],
          note: entry.note.trim() || 'Saldo inicial registrado',
          rawTranscript: null,
          source: 'initial_balance',
        });

        savedCount += 1;
        totalAmountCents += entry.amountCents;
      }

      if (savedCount === 0) return;

      refreshWorkspace(session.userId);
      setBulkModalOpen(false);
      playSuccessFeedback(workspace.business.soundEnabled, workspace.business.hapticsEnabled);

      const mainMessage =
        savedCount === 1
          ? `Se cargó 1 saldo inicial por ${formatSoles(totalAmountCents)}`
          : `Se cargaron ${savedCount} saldos iniciales por ${formatSoles(totalAmountCents)}`;
      const detail =
        createdClients > 0
          ? createdClients === 1
            ? 'Se creó 1 cliente nuevo'
            : `Se crearon ${createdClients} clientes nuevos`
          : 'Asociados a clientes existentes';

      showStatusToast(mainMessage, detail);
    },
    [activeSeller, refreshWorkspace, session, showStatusToast, workspace]
  );

  const executeVoiceCommand = useCallback(
    (command: VoiceCommand, transcript: string, contextClient: Client | null) => {
      if (!workspace) return;
      const { clients, transactions, business: biz } = workspace;

      if (command.intent === 'navigate' && command.targetView) {
        setSelectedClientId(null);
        setCurrentView(command.targetView);
        setVoiceSheet(INITIAL_VOICE_SHEET);
        playSuccessFeedback(biz.soundEnabled, biz.hapticsEnabled);
        return;
      }

      if (command.intent === 'query_debt') {
        let answerText = '';
        if (command.queryScope === 'total') {
          const total = calculateTotalReceivableCents(transactions);
          answerText = `En total te deben ${formatSoles(total)}.`;
        } else if (command.queryScope === 'top_debtor') {
          const balances = calculateAllBalancesMap(transactions);
          let bestClient: Client | null = null;
          let bestAmount = 0;
          for (const c of clients) {
            const bal = balances.get(c.id) ?? 0;
            if (bal > bestAmount) {
              bestAmount = bal;
              bestClient = c;
            }
          }
          answerText = bestClient
            ? `${bestClient.name} es quien debe más: ${formatSoles(bestAmount)}.`
            : 'Ningún cliente tiene deuda pendiente en este momento.';
        } else {
          const targetId = command.clientId ?? contextClient?.id ?? null;
          const client = clients.find((c) => c.id === targetId);
          if (!client) {
            setVoiceSheet({
              open: true,
              status: 'clarification',
              contextClient,
              transcript,
              message: command.clarificationQuestion || '¿De qué cliente quieres consultar la deuda?',
              pendingCommand: command,
              candidateClients: clients.filter((c) => command.candidateClientIds.includes(c.id)),
            });
            return;
          }
          const bal = calculateClientBalanceCents(transactions, client.id);
          answerText =
            bal > 0
              ? `${client.name} debe ${formatSoles(bal)}.`
              : bal < 0
                ? `${client.name} tiene ${formatSoles(Math.abs(bal))} a favor.`
                : `${client.name} está al día (${formatSoles(0)}).`;
        }

        playSuccessFeedback(biz.soundEnabled, biz.hapticsEnabled);
        speakBrief(answerText, biz.soundEnabled);
        setVoiceSheet({
          open: true,
          status: 'answer',
          contextClient,
          transcript,
          message: answerText,
        });
        return;
      }

      if (command.intent === 'register_credit' || command.intent === 'register_payment') {
        const resolvedClientId = command.clientId ?? contextClient?.id ?? null;
        const resolvedClient = clients.find((c) => c.id === resolvedClientId) ?? null;

        if (!resolvedClient) {
          playErrorFeedback(biz.soundEnabled, biz.hapticsEnabled);
          setVoiceSheet({
            open: true,
            status: 'clarification',
            contextClient,
            transcript,
            message:
              command.clarificationQuestion ||
              (command.clientNameSpoken
                ? `No encontré a «${command.clientNameSpoken}». ¿Con qué cliente lo registro?`
                : '¿A qué cliente le anoto este movimiento?'),
            pendingCommand: command,
            candidateClients: clients.filter((c) => command.candidateClientIds.includes(c.id)),
          });
          return;
        }

        if (!command.amountCents || command.amountCents <= 0) {
          playErrorFeedback(biz.soundEnabled, biz.hapticsEnabled);
          setVoiceSheet({
            open: true,
            status: 'clarification',
            contextClient: resolvedClient,
            transcript,
            message:
              command.clarificationQuestion ||
              `No capté el monto para ${resolvedClient.name}. ¿Cuánto es en soles?`,
            pendingCommand: command,
            candidateClients: [],
          });
          return;
        }

        recordTransaction({
          clientId: resolvedClient.id,
          type: command.intent === 'register_credit' ? 'credit' : 'payment',
          amountCents: command.amountCents,
          items: command.items ?? [],
          note: '',
          rawTranscript: transcript,
          source: 'voice',
        });
        setVoiceSheet(INITIAL_VOICE_SHEET);
        return;
      }

      // needs_clarification
      playErrorFeedback(biz.soundEnabled, biz.hapticsEnabled);
      setVoiceSheet({
        open: true,
        status: 'clarification',
        contextClient,
        transcript,
        message:
          command.clarificationQuestion ||
          'No pude entender con claridad por el ruido. ¿Puedes repetirlo o elegir un cliente?',
        pendingCommand: command,
        candidateClients: clients.filter((c) => command.candidateClientIds.includes(c.id)),
      });
    },
    [recordTransaction, workspace]
  );

  const handleTranscriptReady = useCallback(
    async (transcript: string, contextClient: Client | null) => {
      if (!workspace) return;
      const trimmed = transcript.trim();
      if (!trimmed) return;

      // Strip optional greeting + wake word before passing to local fast path or Gemini API
      const commandText = stripLeadingWakeWord(trimmed);
      if (!commandText) return;

      // Fast Path: evaluate navigation, UI actions, debt queries & simple locked-client commands locally in <1ms
      const fastResult = tryLocalFastPath(commandText, contextClient, workspace.clients);
      if (fastResult) {
        if (fastResult.kind === 'ui_action') {
          if (fastResult.action === 'cancel') {
            setVoiceSheet(INITIAL_VOICE_SHEET);
            return;
          }
          if (fastResult.action === 'back') {
            setVoiceSheet(INITIAL_VOICE_SHEET);
            if (selectedClientId) {
              setSelectedClientId(null);
            } else if (currentView !== 'home') {
              setCurrentView('home');
            }
            return;
          }
          if (fastResult.action === 'undo') {
            setVoiceSheet(INITIAL_VOICE_SHEET);
            if (undoToast && session && activeSeller) {
              repository.reverseTransaction(undoToast.transactionId, activeSeller.id, 'Deshecho por voz');
              refreshWorkspace(session.userId);
              setUndoToast(null);
              playSuccessFeedback(workspace.business.soundEnabled, workspace.business.hapticsEnabled);
            }
            return;
          }
        } else {
          executeVoiceCommand(fastResult.command, commandText, contextClient);
          return;
        }
      }

      // Complex command: send ONLY minimal stripped instruction to Gemini Flash Lite (no client lists)
      setIsProcessingVoice(true);
      setVoiceSheet({
        open: true,
        status: 'processing',
        contextClient,
        transcript: commandText,
        message: '',
      });

      try {
        const command = await interpretVoiceCommand(
          {
            transcript: commandText,
            hasActiveClient: Boolean(contextClient),
          },
          workspace.clients,
          contextClient
        );
        executeVoiceCommand(command, commandText, contextClient);
      } catch (err) {
        playErrorFeedback(workspace.business.soundEnabled, workspace.business.hapticsEnabled);
        const message =
          err instanceof VoiceInterpretError
            ? err.message
            : 'No se pudo procesar el comando de voz. Intenta de nuevo o usa el registro manual.';
        setVoiceSheet({
          open: true,
          status: 'error',
          contextClient,
          transcript: commandText,
          message,
        });
      } finally {
        setIsProcessingVoice(false);
      }
    },
    [
      activeSeller,
      currentView,
      executeVoiceCommand,
      refreshWorkspace,
      selectedClientId,
      session,
      undoToast,
      workspace,
    ]
  );

  const voice = useVoiceEngine({
    soundEnabled: business?.soundEnabled ?? true,
    hapticsEnabled: business?.hapticsEnabled ?? true,
    onTranscriptReady: (t, c) => void handleTranscriptReady(t, c),
    onWakeLockChange: handleWakeLockChange,
  });

  // Surface mic errors cleanly inside VoiceOverlaySheet
  useEffect(() => {
    if (voice.micError) {
      setVoiceSheet((prev) => ({
        open: true,
        status: 'error',
        contextClient: voice.contextClient ?? prev.contextClient,
        transcript: prev.transcript,
        message: voice.micError ?? 'Error de micrófono.',
      }));
    }
  }, [voice.micError, voice.contextClient]);

  const handleStartDirectVoice = useCallback(
    (client: Client | null = null) => {
      if (voice.isDirectListening) {
        voice.stopDirectListening();
        setVoiceSheet(INITIAL_VOICE_SHEET);
        return;
      }
      setVoiceSheet({
        open: true,
        status: 'listening',
        contextClient: client,
        transcript: '',
        message: '',
      });
      void voice.startDirectListening(client);
    },
    [voice]
  );

  const handleLongPressClientVoice = useCallback(
    (client: Client) => {
      if (business) {
        playListenStartFeedback(business.soundEnabled, business.hapticsEnabled);
      }
      setVoiceSheet({
        open: true,
        status: 'listening',
        contextClient: client,
        transcript: '',
        message: '',
      });
      void voice.startDirectListening(client);
    },
    [business, voice]
  );

  const handleSelectCandidateClient = (client: Client) => {
    const pending = voiceSheet.pendingCommand;
    if (!pending) {
      setVoiceSheet({
        open: true,
        status: 'listening',
        contextClient: client,
        transcript: '',
        message: '',
      });
      return;
    }
    const resolved: VoiceCommand = {
      ...pending,
      clientId: client.id,
      intent:
        pending.intent === 'needs_clarification' && pending.amountCents
          ? 'register_credit'
          : pending.intent,
    };
    executeVoiceCommand(resolved, voiceSheet.transcript, client);
  };

  const handleReverseTransaction = useCallback(
    (transactionId: string, reason = 'Anulado por el vendedor') => {
      if (!session || !activeSeller) return;
      repository.reverseTransaction(transactionId, activeSeller.id, reason);
      refreshWorkspace(session.userId);
      setUndoToast((prev) => (prev?.transactionId === transactionId ? null : prev));
    },
    [activeSeller, refreshWorkspace, session]
  );

  const handleRequestSwitchSeller = (sellerId: string) => {
    if (!session || !workspace) return;
    if (sellerId === workspace.business.activeSellerId) return;
    const target = workspace.sellers.find((s) => s.id === sellerId);
    if (!target) return;
    if (target.hasPin) {
      setPinSeller(target);
      return;
    }
    repository.updateBusiness(session.businessId, { activeSellerId: sellerId });
    refreshWorkspace(session.userId);
  };

  const handleUpdateBusiness = (patch: Partial<Omit<Business, 'id' | 'createdAt'>>) => {
    if (!session) return;
    repository.updateBusiness(session.businessId, patch);
    refreshWorkspace(session.userId);
  };

  const handleChangePlan = (plan: PlanTier) => {
    handleUpdateBusiness({ plan });
  };

  const handleExportJson = () => {
    if (!session || !business) return;
    const json = repository.exportRawJson(session.businessId);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${WAKE_WORD_DISPLAY.toLowerCase()}-respaldo-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleAuthenticated = (nextSession: SessionState) => {
    localStorage.removeItem(SIGNED_OUT_FLAG);
    repository.setSession(nextSession);
    setSession(nextSession);
    refreshWorkspace(nextSession.userId);
    setCurrentView('home');
    setSelectedClientId(null);
  };

  const handleSignOut = () => {
    localStorage.setItem(SIGNED_OUT_FLAG, '1');
    repository.setSession(null);
    setSession(null);
    setWorkspace(null);
    setSelectedClientId(null);
    if (voice.isActiveMode) void voice.toggleActiveMode();
  };

  if (!bootReady) {
    return (
      <div className="min-h-screen bg-[#F8F9FA] flex items-center justify-center">
        <span className="font-display text-lg font-semibold text-[#111827]">
          {WAKE_WORD_DISPLAY}
        </span>
      </div>
    );
  }

  if (!session || !workspace || !business) {
    return <AuthView onAuthenticated={handleAuthenticated} />;
  }

  return (
    <>
      <AppShell
        currentView={currentView}
        onNavigate={(view) => {
          setCurrentView(view);
          setSelectedClientId(null);
        }}
        business={business}
        activeSeller={activeSeller}
        sellers={workspace.sellers}
        onRequestSwitchSeller={handleRequestSwitchSeller}
        isActiveVoiceMode={voice.isActiveMode}
        isWakeArmed={voice.isWakeArmed}
        isDirectListening={voice.isDirectListening}
        onToggleActiveVoice={() => void voice.toggleActiveMode()}
        onOpenVoiceMic={() => handleStartDirectVoice(selectedClient)}
        hideFloatingMic={
          voiceSheet.open ||
          txModal.open ||
          clientModal.open ||
          bulkModalOpen ||
          driveConfirmModal.open
        }
      >
        {currentView === 'home' && (
          <HomeView
            business={business}
            activeSeller={activeSeller}
            clients={workspace.clients}
            transactions={workspace.transactions}
            sellers={workspace.sellers}
            isActiveVoiceMode={voice.isActiveMode}
            isWakeArmed={voice.isWakeArmed}
            isDirectListening={voice.isDirectListening}
            isWakeLockSupported={wakeLock.isSupported}
            isWakeLocked={wakeLock.isLocked}
            isProcessingVoice={isProcessingVoice}
            interimTranscript={voice.interimTranscript}
            onToggleActiveVoice={() => void voice.toggleActiveMode()}
            onStartVoice={() => handleStartDirectVoice(null)}
            onSubmitTextCommand={(text) => void handleTranscriptReady(text, null)}
            onOpenQuickTransaction={(type, clientId) =>
              setTxModal({ open: true, type, clientId })
            }
            onOpenClient={(clientId) => {
              setSelectedClientId(clientId);
              setCurrentView('clients');
            }}
            onNavigate={(view) => {
              setCurrentView(view);
              setSelectedClientId(null);
            }}
          />
        )}

        {currentView === 'clients' && !selectedClient && (
          <ClientsView
            business={business}
            clients={workspace.clients}
            transactions={workspace.transactions}
            activeVoiceClientId={voice.contextClient?.id ?? voiceSheet.contextClient?.id ?? null}
            onSelectClient={(clientId) => setSelectedClientId(clientId)}
            onLongPressVoice={handleLongPressClientVoice}
            onOpenNewClient={() => setClientModal({ open: true, editing: null })}
            onRequireUpgrade={(reason) => setUpgradeModal({ open: true, reason })}
          />
        )}

        {currentView === 'clients' && selectedClient && (
          <ClientDetailView
            client={selectedClient}
            transactions={workspace.transactions}
            sellers={workspace.sellers}
            onBack={() => setSelectedClientId(null)}
            onQuickCredit={(clientId) => setTxModal({ open: true, type: 'credit', clientId })}
            onQuickPayment={(clientId) => setTxModal({ open: true, type: 'payment', clientId })}
            onVoiceForClient={handleLongPressClientVoice}
            onEditClient={(client) => setClientModal({ open: true, editing: client })}
            onDeleteClient={(clientId) => {
              repository.deleteClient(clientId);
              setSelectedClientId(null);
              refreshWorkspace(session.userId);
            }}
            onReverseTransaction={(txId) => handleReverseTransaction(txId)}
          />
        )}

        {currentView === 'movements' && (
          <MovementsView
            business={business}
            transactions={workspace.transactions}
            clients={workspace.clients}
            sellers={workspace.sellers}
            onOpenClient={(clientId) => {
              setSelectedClientId(clientId);
              setCurrentView('clients');
            }}
            onReverseTransaction={(txId) => handleReverseTransaction(txId)}
            onRequireUpgrade={(reason) => setUpgradeModal({ open: true, reason })}
            onOpenBulkBalances={() => setBulkModalOpen(true)}
            driveStatus={{
              connectionStatus: driveBackup.connectionStatus,
              pendingCount: driveBackup.pendingDates.length,
              isSyncing: driveBackup.isSyncing,
              mode: driveBackup.config.mode,
            }}
            onDriveAction={(action) => {
              if (action === 'configure') {
                scrollToDriveBackupCard();
                return;
              }
              if (action === 'reconnect') {
                openDriveBackupConfirm(
                  driveBackup.pendingDates.length > 0 ? driveBackup.pendingDates : undefined,
                  true
                );
                return;
              }
              openDriveBackupConfirm();
            }}
          />
        )}

        {currentView === 'sellers' && (
          <SellersView
            business={business}
            sellers={workspace.sellers}
            activeSellerId={business.activeSellerId}
            onRequestSwitchSeller={handleRequestSwitchSeller}
            onCreateSeller={(input) => {
              repository.createSeller(session.businessId, {
                name: input.name,
                role: 'staff',
                pinHash: input.pinHash,
                pinSalt: input.pinSalt,
              });
              refreshWorkspace(session.userId);
            }}
            onUpdateSellerCalibration={(sellerId, calibration) => {
              repository.updateSeller(sellerId, { calibration });
              refreshWorkspace(session.userId);
            }}
            onDeleteSeller={(sellerId) => {
              repository.deleteSeller(sellerId);
              refreshWorkspace(session.userId);
            }}
            onRequireUpgrade={(reason) => setUpgradeModal({ open: true, reason })}
          />
        )}

        {currentView === 'profile' && (
          <ProfileView
            user={workspace.user}
            business={business}
            clients={workspace.clients}
            sellers={workspace.sellers}
            transactions={workspace.transactions}
            isWakeLockSupported={wakeLock.isSupported}
            onUpdateBusiness={handleUpdateBusiness}
            onChangePlan={handleChangePlan}
            onUpdatePassword={(hash, salt) => {
              repository.updateUserPassword(session.userId, hash, salt);
              refreshWorkspace(session.userId);
            }}
            onExportJson={handleExportJson}
            onResetDemo={() => {
              const next = repository.resetDemoData();
              setSession(next);
              refreshWorkspace(next.userId);
              setSelectedClientId(null);
              setCurrentView('home');
            }}
            onSignOut={handleSignOut}
            driveBackupSlot={
              <DriveBackupCard
                isPro={driveBackup.isPro}
                config={driveBackup.config}
                connectionStatus={driveBackup.connectionStatus}
                pendingDatesCount={driveBackup.pendingDates.length}
                folderPathLabel={driveBackup.folderPathLabel}
                isConnecting={driveBackup.isConnecting}
                isSyncing={driveBackup.isSyncing}
                authNotice={driveBackup.authNotice}
                hasProvisionedOAuth={driveBackup.hasProvisionedOAuth}
                userEmail={workspace.user.email}
                onRequestUpgrade={() => setUpgradeModal({ open: true, reason: 'drive_backup' })}
                onConnect={() => void driveBackup.connect(workspace.user.email)}
                onDisconnect={() => void driveBackup.disconnect()}
                onReconnectAndBackup={() =>
                  openDriveBackupConfirm(
                    driveBackup.pendingDates.length > 0 ? driveBackup.pendingDates : undefined,
                    true
                  )
                }
                onRequestManualBackup={() => openDriveBackupConfirm()}
                onToggleAutoBackup={(enabled) => driveBackup.setAutoBackupEnabled(enabled)}
                onChangeCloseTime={(time) => driveBackup.setCloseTime(time)}
                onSaveCustomClientId={(id) => driveBackup.setCustomClientId(id)}
                onChangeMode={(mode) => void driveBackup.setMode(mode)}
              />
            }
          />
        )}
      </AppShell>

      <QuickTransactionModal
        open={txModal.open}
        initialType={txModal.type}
        initialClientId={txModal.clientId}
        initialNote={txModal.note}
        clients={workspace.clients}
        onClose={() => setTxModal((prev) => ({ ...prev, open: false }))}
        onSubmit={(data) =>
          recordTransaction({
            ...data,
            rawTranscript: null,
            source: 'manual',
          })
        }
      />

      <ClientFormModal
        open={clientModal.open}
        editingClient={clientModal.editing}
        onClose={() => setClientModal({ open: false, editing: null })}
        onSave={(data) => {
          if (clientModal.editing) {
            repository.updateClient(clientModal.editing.id, data);
          } else {
            repository.createClient(session.businessId, data);
          }
          refreshWorkspace(session.userId);
        }}
      />

      <VoiceOverlaySheet
        sheet={voiceSheet}
        interimTranscript={voice.interimTranscript}
        onClose={() => {
          voice.stopDirectListening();
          voice.clearMicError();
          setVoiceSheet(INITIAL_VOICE_SHEET);
        }}
        onStopListening={() => {
          voice.stopDirectListening();
          setVoiceSheet(INITIAL_VOICE_SHEET);
        }}
        onRetryListen={(client) => {
          voice.clearMicError();
          handleStartDirectVoice(client);
        }}
        onSubmitText={(text, client) => {
          voice.stopDirectListening();
          void handleTranscriptReady(text, client);
        }}
        onSelectCandidateClient={handleSelectCandidateClient}
        onOpenManualFallback={(clientId, note) => {
          voice.stopDirectListening();
          setVoiceSheet(INITIAL_VOICE_SHEET);
          setTxModal({ open: true, type: 'credit', clientId, note });
        }}
      />

      <UpgradeModal
        open={upgradeModal.open}
        reason={upgradeModal.reason}
        onClose={() => setUpgradeModal((prev) => ({ ...prev, open: false }))}
        onUpgradeToPro={() => handleChangePlan('PRO')}
      />

      <PinPromptModal
        seller={pinSeller}
        onClose={() => setPinSeller(null)}
        onVerified={(sellerId) => {
          handleUpdateBusiness({ activeSellerId: sellerId });
        }}
      />

      <BulkBalancesModal
        open={bulkModalOpen}
        clients={workspace.clients}
        maxClients={PLAN_CONFIGS[business.plan].maxClients}
        onClose={() => setBulkModalOpen(false)}
        onSaveBulk={handleSaveBulkBalances}
        onRequireUpgrade={() => {
          setBulkModalOpen(false);
          setUpgradeModal({ open: true, reason: 'clients' });
        }}
      />

      <DriveBackupConfirmModal
        open={driveConfirmModal.open}
        items={driveConfirmModal.items}
        folderPathLabel={driveBackup.folderPathLabel}
        mode={driveBackup.config.mode}
        connectionStatus={driveBackup.connectionStatus}
        isBusy={driveBackup.isSyncing || driveBackup.isConnecting}
        onCancel={() => setDriveConfirmModal({ open: false, items: [], forceReconnect: false })}
        onConfirm={() => void handleConfirmDriveBackup()}
      />

      <UndoToast
        toast={undoToast}
        onUndo={(txId) => handleReverseTransaction(txId, 'Deshecho por el vendedor')}
        onDismiss={() => setUndoToast(null)}
      />

      {statusToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed z-[70] left-4 right-4 bottom-20 md:left-auto md:right-28 md:bottom-8 md:w-[26rem] rounded-2xl bg-[#111827] text-white shadow-xl"
        >
          <div className="px-4 py-3.5 flex items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <CheckCircle2 className="w-5 h-5 text-[#34D399] shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="text-sm font-semibold leading-snug">{statusToast.message}</p>
                {statusToast.detail && (
                  <p className="text-xs text-white/75 truncate mt-0.5">{statusToast.detail}</p>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setStatusToast(null)}
              aria-label="Cerrar confirmación"
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-white/70 hover:text-white shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export default App;
