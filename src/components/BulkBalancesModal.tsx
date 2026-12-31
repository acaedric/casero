import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Download,
  FileSpreadsheet,
  NotebookPen,
  Pencil,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { BulkBalanceEntry, Client } from '../types/domain';
import { formatSoles } from '../utils/currency';
import {
  downloadInitialBalancesTemplateCsv,
  parseBulkAmountToCents,
  parseBulkBalancesText,
  type ParsedBulkRow,
} from '../utils/csv';
import { normalizeSearch } from '../utils/format';

interface ManualRow {
  id: string;
  clientName: string;
  amountRaw: string;
  note: string;
}

interface BulkBalancesModalProps {
  open: boolean;
  clients: Client[];
  maxClients: number | null;
  onClose: () => void;
  onSaveBulk: (entries: BulkBalanceEntry[]) => void;
  onRequireUpgrade: () => void;
}

function makeManualRow(): ManualRow {
  return {
    id: `row_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    clientName: '',
    amountRaw: '',
    note: '',
  };
}

function getInitialRowCount(): number {
  if (typeof window !== 'undefined' && window.innerWidth < 640) {
    return 3;
  }
  return 5;
}

function normalizeClientKey(name: string): string {
  return normalizeSearch(name).replace(/\s+/g, ' ').trim();
}

export const BulkBalancesModal: React.FC<BulkBalancesModalProps> = ({
  open,
  clients,
  maxClients,
  onClose,
  onSaveBulk,
  onRequireUpgrade,
}) => {
  const [activeTab, setActiveTab] = useState<'manual' | 'csv'>('manual');
  const [manualRows, setManualRows] = useState<ManualRow[]>([]);
  const [showManualValidation, setShowManualValidation] = useState(false);

  const [pasteText, setPasteText] = useState('');
  const [csvRows, setCsvRows] = useState<ParsedBulkRow[]>([]);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [editingMobileCsvId, setEditingMobileCsvId] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pendingFocusRowIdRef = useRef<string | null>(null);
  const nameInputRefs = useRef<Map<string, HTMLInputElement>>(new Map());

  // Reset modal state on open
  useEffect(() => {
    if (!open) return;
    const count = getInitialRowCount();
    setActiveTab('manual');
    setManualRows(Array.from({ length: count }, () => makeManualRow()));
    setShowManualValidation(false);
    setPasteText('');
    setCsvRows([]);
    setUploadedFileName(null);
    setEditingMobileCsvId(null);
    setSubmitError('');
  }, [open]);

  // Lock background scroll while modal is open
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  // Focus newly added row when triggered by Enter key on PC
  useEffect(() => {
    const focusId = pendingFocusRowIdRef.current;
    if (!focusId) return;
    const input = nameInputRefs.current.get(focusId);
    if (input) {
      input.focus();
      pendingFocusRowIdRef.current = null;
    }
  }, [manualRows]);

  // Map normalized existing client names for duplicate detection
  const existingClientsByKey = useMemo(() => {
    const map = new Map<string, Client>();
    for (const c of clients) {
      const key = normalizeClientKey(c.name);
      if (key) map.set(key, c);
    }
    return map;
  }, [clients]);

  const manualAnalysis = useMemo(() => {
    let validCount = 0;
    let totalCents = 0;
    let invalidCount = 0;
    const validEntries: BulkBalanceEntry[] = [];

    const rowStates = manualRows.map((row) => {
      const name = row.clientName.trim();
      const amountText = row.amountRaw.trim();
      const note = row.note.trim();
      const isEmpty = !name && !amountText && !note;

      if (isEmpty) {
        return { isEmpty: true, isValid: false, error: null as string | null, cents: null as number | null, existingClient: null as Client | null };
      }

      const cents = parseBulkAmountToCents(amountText);
      const existingClient = name ? existingClientsByKey.get(normalizeClientKey(name)) ?? null : null;

      let error: string | null = null;
      if (!name) {
        error = 'Falta el nombre';
      } else if (cents === null) {
        error = 'Monto mayor a 0';
      }

      if (!error && cents !== null) {
        validCount += 1;
        totalCents += cents;
        validEntries.push({
          clientName: existingClient ? existingClient.name : name,
          amountCents: cents,
          note: note || 'Saldo inicial registrado',
        });
        return { isEmpty: false, isValid: true, error: null, cents, existingClient };
      }

      invalidCount += 1;
      return { isEmpty: false, isValid: false, error, cents, existingClient };
    });

    return { rowStates, validCount, totalCents, invalidCount, validEntries };
  }, [existingClientsByKey, manualRows]);

  const csvAnalysis = useMemo(() => {
    let validIncludedCount = 0;
    let totalCents = 0;
    let invalidIncludedCount = 0;
    const validEntries: BulkBalanceEntry[] = [];

    const rowStates = csvRows.map((row) => {
      const name = row.clientName.trim();
      const cents = parseBulkAmountToCents(row.amountRaw);
      const existingClient = name ? existingClientsByKey.get(normalizeClientKey(name)) ?? null : null;

      let error: string | null = null;
      if (!name) {
        error = 'Nombre vacío';
      } else if (cents === null) {
        error = 'Monto inválido (debe ser > 0)';
      }

      const isValid = error === null && cents !== null;

      if (row.included) {
        if (isValid && cents !== null) {
          validIncludedCount += 1;
          totalCents += cents;
          validEntries.push({
            clientName: existingClient ? existingClient.name : name,
            amountCents: cents,
            note: row.note.trim() || 'Saldo inicial registrado',
          });
        } else {
          invalidIncludedCount += 1;
        }
      }

      return { isValid, error, cents, existingClient };
    });

    return { rowStates, validIncludedCount, totalCents, invalidIncludedCount, validEntries };
  }, [csvRows, existingClientsByKey]);

  if (!open) return null;

  const activeValidEntries =
    activeTab === 'manual' ? manualAnalysis.validEntries : csvAnalysis.validEntries;
  const activeCount =
    activeTab === 'manual' ? manualAnalysis.validCount : csvAnalysis.validIncludedCount;
  const activeTotalCents =
    activeTab === 'manual' ? manualAnalysis.totalCents : csvAnalysis.totalCents;
  const activeInvalidCount =
    activeTab === 'manual' ? manualAnalysis.invalidCount : csvAnalysis.invalidIncludedCount;

  const handleUpdateManualRow = (id: string, field: keyof Omit<ManualRow, 'id'>, value: string) => {
    setSubmitError('');
    setManualRows((prev) =>
      prev.map((row) => (row.id === id ? { ...row, [field]: value } : row))
    );
  };

  const handleRemoveManualRow = (id: string) => {
    setManualRows((prev) => {
      if (prev.length <= 1) {
        return [makeManualRow()];
      }
      return prev.filter((row) => row.id !== id);
    });
  };

  const handleAddManualRow = (focusNew = false) => {
    const next = makeManualRow();
    if (focusNew) {
      pendingFocusRowIdRef.current = next.id;
    }
    setManualRows((prev) => [...prev, next]);
  };

  const handleManualKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, index: number) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (index === manualRows.length - 1) {
        handleAddManualRow(true);
      } else {
        const nextRow = manualRows[index + 1];
        if (nextRow) {
          nameInputRefs.current.get(nextRow.id)?.focus();
        }
      }
    }
  };

  const handlePasteTextChange = (text: string) => {
    setPasteText(text);
    setUploadedFileName(null);
    setSubmitError('');
    if (!text.trim()) {
      setCsvRows([]);
      return;
    }
    setCsvRows(parseBulkBalancesText(text));
  };

  const handleCsvFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result ?? '');
      setPasteText(content);
      setUploadedFileName(file.name);
      setSubmitError('');
      setCsvRows(parseBulkBalancesText(content));
    };
    reader.onerror = () => {
      setSubmitError('No se pudo leer el archivo seleccionado.');
    };
    reader.readAsText(file, 'UTF-8');
  };

  const handleUpdateCsvRow = (
    id: string,
    patch: Partial<Pick<ParsedBulkRow, 'clientName' | 'amountRaw' | 'note' | 'included'>>
  ) => {
    setSubmitError('');
    setCsvRows((prev) =>
      prev.map((row) => {
        if (row.id !== id) return row;
        const updated = { ...row, ...patch };
        // Auto-include when a user fixes a previously invalid row
        if (
          patch.included === undefined &&
          !row.included &&
          updated.clientName.trim() &&
          parseBulkAmountToCents(updated.amountRaw) !== null
        ) {
          updated.included = true;
        }
        return updated;
      })
    );
  };

  const handleRemoveCsvRow = (id: string) => {
    setCsvRows((prev) => prev.filter((r) => r.id !== id));
    if (editingMobileCsvId === id) setEditingMobileCsvId(null);
  };

  const handleConfirmSave = () => {
    setSubmitError('');

    if (activeTab === 'manual') {
      if (manualAnalysis.invalidCount > 0) {
        setShowManualValidation(true);
        setSubmitError(
          `Corrige o elimina ${manualAnalysis.invalidCount === 1 ? 'la fila incompleta' : `las ${manualAnalysis.invalidCount} filas incompletas`} antes de guardar.`
        );
        return;
      }
      if (manualAnalysis.validEntries.length === 0) {
        setShowManualValidation(true);
        setSubmitError('Ingresa al menos un cliente con su deuda en soles.');
        return;
      }
    } else {
      if (csvAnalysis.invalidIncludedCount > 0) {
        setSubmitError(
          `Corrige o desmarca ${csvAnalysis.invalidIncludedCount === 1 ? 'la fila con error' : `las ${csvAnalysis.invalidIncludedCount} filas con error`} para continuar.`
        );
        return;
      }
      if (csvAnalysis.validEntries.length === 0) {
        setSubmitError('No hay filas válidas seleccionadas para guardar.');
        return;
      }
    }

    // Respect Free plan max client count if applicable
    if (maxClients !== null) {
      const newUniqueKeys = new Set<string>();
      for (const entry of activeValidEntries) {
        const key = normalizeClientKey(entry.clientName);
        if (!existingClientsByKey.has(key)) {
          newUniqueKeys.add(key);
        }
      }
      if (clients.length + newUniqueKeys.size > maxClients) {
        onRequireUpgrade();
        return;
      }
    }

    onSaveBulk(activeValidEntries);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-stretch sm:items-center justify-center bg-black/45 p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Cargar saldos iniciales"
        onClick={(e) => e.stopPropagation()}
        className="w-full h-[100dvh] sm:h-auto sm:max-h-[88dvh] sm:max-w-3xl bg-white sm:rounded-3xl sm:border sm:border-[#E5E7EB] flex flex-col overflow-hidden"
      >
        {/* Fixed Header */}
        <div className="shrink-0 px-4 sm:px-6 pt-4 sm:pt-6 pb-3 border-b border-[#ECEEF1] bg-white space-y-3.5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-[#111827]">
                Cargar saldos iniciales
              </h2>
              <p className="text-xs sm:text-sm text-[#6B7280] mt-0.5">
                Trae las deudas de tu cuaderno o Excel. Si un cliente ya existe, se sumará a su cuenta.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar"
              className="min-h-[44px] min-w-[44px] -mr-2 -mt-1 flex items-center justify-center rounded-xl text-[#6B7280] hover:bg-[#F1F3F5] cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Tabs */}
          <div className="grid grid-cols-2 p-1 rounded-xl bg-[#ECEEF1]">
            <button
              type="button"
              onClick={() => {
                setActiveTab('manual');
                setSubmitError('');
              }}
              className={`inline-flex items-center justify-center gap-2 rounded-lg text-sm font-semibold min-h-[44px] px-3 transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'manual'
                  ? 'bg-white text-[#111827] shadow-xs'
                  : 'text-[#4B5563] hover:text-[#111827]'
              }`}
            >
              <NotebookPen className="w-4 h-4 shrink-0" />
              <span>Cuaderno (Manual)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('csv');
                setSubmitError('');
              }}
              className={`inline-flex items-center justify-center gap-2 rounded-lg text-sm font-semibold min-h-[44px] px-3 transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'csv'
                  ? 'bg-white text-[#111827] shadow-xs'
                  : 'text-[#4B5563] hover:text-[#111827]'
              }`}
            >
              <FileSpreadsheet className="w-4 h-4 shrink-0" />
              <span>Excel / CSV</span>
            </button>
          </div>
        </div>

        {/* Autocomplete list for existing clients */}
        <datalist id="kipu-existing-clients-list">
          {clients.map((c) => (
            <option key={c.id} value={c.name} />
          ))}
        </datalist>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 sm:py-5 space-y-4">
          {activeTab === 'manual' ? (
            <>
              {/* Desktop / Tablet Editable Table */}
              <div className="hidden sm:block">
                <div className="grid grid-cols-[minmax(0,1.4fr)_130px_minmax(0,1.2fr)_44px] gap-2.5 px-1 pb-2 text-xs font-medium text-[#6B7280]">
                  <span>Nombre del cliente *</span>
                  <span>Deuda (S/) *</span>
                  <span>Nota opcional</span>
                  <span className="sr-only">Quitar</span>
                </div>

                <div className="space-y-2">
                  {manualRows.map((row, idx) => {
                    const state = manualAnalysis.rowStates[idx];
                    const showErr = showManualValidation && Boolean(state.error);
                    return (
                      <div key={row.id} className="space-y-1">
                        <div className="grid grid-cols-[minmax(0,1.4fr)_130px_minmax(0,1.2fr)_44px] gap-2.5 items-center">
                          <input
                            ref={(el) => {
                              if (el) nameInputRefs.current.set(row.id, el);
                              else nameInputRefs.current.delete(row.id);
                            }}
                            type="text"
                            list="kipu-existing-clients-list"
                            value={row.clientName}
                            onChange={(e) => handleUpdateManualRow(row.id, 'clientName', e.target.value)}
                            onKeyDown={(e) => handleManualKeyDown(e, idx)}
                            placeholder="Ej. Señora Rosa"
                            aria-label={`Nombre del cliente fila ${idx + 1}`}
                            className={`w-full rounded-xl border px-3.5 py-2 text-sm min-h-[44px] focus:outline-none focus:bg-white transition-colors ${
                              showErr && !row.clientName.trim()
                                ? 'border-[#B91C1C] bg-[#FEE2E2]/30'
                                : 'border-[#E5E7EB] bg-[#F8F9FA] focus:border-[#0D6E52]'
                            }`}
                          />

                          <div className="relative">
                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-[#6B7280] pointer-events-none">
                              S/
                            </span>
                            <input
                              type="text"
                              inputMode="decimal"
                              value={row.amountRaw}
                              onChange={(e) =>
                                handleUpdateManualRow(
                                  row.id,
                                  'amountRaw',
                                  e.target.value.replace(/[^0-9.,]/g, '')
                                )
                              }
                              onKeyDown={(e) => handleManualKeyDown(e, idx)}
                              placeholder="0.00"
                              aria-label={`Deuda en soles fila ${idx + 1}`}
                              className={`w-full rounded-xl border pl-8 pr-3 py-2 text-sm font-semibold tabular-nums text-[#B45309] min-h-[44px] focus:outline-none focus:bg-white transition-colors ${
                                showErr && state.cents === null
                                  ? 'border-[#B91C1C] bg-[#FEE2E2]/30'
                                  : 'border-[#E5E7EB] bg-[#F8F9FA] focus:border-[#0D6E52]'
                              }`}
                            />
                          </div>

                          <input
                            type="text"
                            value={row.note}
                            onChange={(e) => handleUpdateManualRow(row.id, 'note', e.target.value)}
                            onKeyDown={(e) => handleManualKeyDown(e, idx)}
                            placeholder="Deuda de cuaderno"
                            aria-label={`Nota opcional fila ${idx + 1}`}
                            className="w-full rounded-xl border border-[#E5E7EB] bg-[#F8F9FA] px-3.5 py-2 text-sm text-[#111827] min-h-[44px] focus:outline-none focus:border-[#0D6E52] focus:bg-white transition-colors"
                          />

                          <button
                            type="button"
                            onClick={() => handleRemoveManualRow(row.id)}
                            aria-label={`Eliminar fila ${idx + 1}`}
                            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#9CA3AF] hover:text-[#B91C1C] hover:bg-[#FEE2E2]/50 transition-colors cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>

                        {(state.existingClient || showErr) && (
                          <div className="px-1 flex items-center gap-3 text-xs">
                            {state.existingClient && (
                              <span className="text-[#0D6E52]">
                                Ya existe · se sumará a su deuda
                              </span>
                            )}
                            {showErr && state.error && (
                              <span className="text-[#B91C1C] font-medium">{state.error}</span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Mobile Stacked Cards (ZERO horizontal scroll, 16px inputs) */}
              <div className="sm:hidden space-y-3">
                {manualRows.map((row, idx) => {
                  const state = manualAnalysis.rowStates[idx];
                  const showErr = showManualValidation && Boolean(state.error);
                  return (
                    <div
                      key={row.id}
                      className={`rounded-2xl border p-3.5 space-y-2.5 ${
                        showErr
                          ? 'border-[#B91C1C]/60 bg-[#FEE2E2]/25'
                          : 'border-[#E5E7EB] bg-[#F8F9FA]/70'
                      }`}
                    >
                      {/* Top row: Client name + delete button (>= 44x44px) */}
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          list="kipu-existing-clients-list"
                          value={row.clientName}
                          onChange={(e) => handleUpdateManualRow(row.id, 'clientName', e.target.value)}
                          placeholder={`Cliente ${idx + 1} (ej. Señora Rosa)`}
                          aria-label={`Nombre del cliente ${idx + 1}`}
                          className={`flex-1 min-w-0 rounded-xl border bg-white px-3.5 py-2.5 text-base text-[#111827] min-h-[46px] focus:outline-none ${
                            showErr && !row.clientName.trim()
                              ? 'border-[#B91C1C]'
                              : 'border-[#E5E7EB] focus:border-[#0D6E52]'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveManualRow(row.id)}
                          aria-label={`Quitar cliente ${idx + 1}`}
                          className="min-h-[44px] min-w-[44px] shrink-0 flex items-center justify-center rounded-xl text-[#6B7280] hover:text-[#B91C1C] hover:bg-[#FEE2E2]/60 cursor-pointer"
                        >
                          <X className="w-5 h-5" />
                        </button>
                      </div>

                      {/* Bottom row: Amount (decimal keypad) + Note */}
                      <div className="grid grid-cols-[128px_minmax(0,1fr)] gap-2">
                        <div className="relative">
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-[#6B7280] pointer-events-none">
                            S/
                          </span>
                          <input
                            type="text"
                            inputMode="decimal"
                            value={row.amountRaw}
                            onChange={(e) =>
                              handleUpdateManualRow(
                                row.id,
                                'amountRaw',
                                e.target.value.replace(/[^0-9.,]/g, '')
                              )
                            }
                            placeholder="0.00"
                            aria-label={`Monto en soles cliente ${idx + 1}`}
                            className={`w-full rounded-xl border bg-white pl-9 pr-3 py-2.5 text-base font-semibold tabular-nums text-[#B45309] min-h-[46px] focus:outline-none ${
                              showErr && state.cents === null
                                ? 'border-[#B91C1C]'
                                : 'border-[#E5E7EB] focus:border-[#0D6E52]'
                            }`}
                          />
                        </div>

                        <input
                          type="text"
                          value={row.note}
                          onChange={(e) => handleUpdateManualRow(row.id, 'note', e.target.value)}
                          placeholder="Nota (opcional)"
                          aria-label={`Nota opcional cliente ${idx + 1}`}
                          className="w-full min-w-0 rounded-xl border border-[#E5E7EB] bg-white px-3.5 py-2.5 text-base text-[#111827] min-h-[46px] focus:outline-none focus:border-[#0D6E52]"
                        />
                      </div>

                      {(state.existingClient || showErr) && (
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                          {state.existingClient && (
                            <span className="text-[#0D6E52]">
                              Ya existe · se sumará a su deuda
                            </span>
                          )}
                          {showErr && state.error && (
                            <span className="text-[#B91C1C] font-medium">{state.error}</span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => handleAddManualRow(true)}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#E5E7EB] bg-white px-4 py-2.5 text-sm font-medium text-[#111827] hover:bg-[#F1F3F5] min-h-[44px] cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Agregar otro cliente</span>
                </button>
                <span className="hidden sm:inline text-xs text-[#6B7280]">
                  Presiona Enter en la última fila para agregar otra
                </span>
              </div>
            </>
          ) : (
            /* Tab 2: Excel / CSV Import */
            <div className="space-y-5">
              {/* Option A: Direct Paste */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="bulk-paste-area"
                    className="text-sm font-semibold text-[#111827]"
                  >
                    Pegar desde Excel, WhatsApp o Notas
                  </label>
                  {pasteText && (
                    <button
                      type="button"
                      onClick={() => handlePasteTextChange('')}
                      className="text-xs font-medium text-[#6B7280] hover:text-[#111827] min-h-[32px] px-2 cursor-pointer"
                    >
                      Limpiar
                    </button>
                  )}
                </div>
                <textarea
                  id="bulk-paste-area"
                  rows={4}
                  value={pasteText}
                  onChange={(e) => handlePasteTextChange(e.target.value)}
                  placeholder={'Ej: Señora Rosa, 25.50, cuaderno\nDon Lucho, 14.00, saldo anterior'}
                  className="w-full rounded-2xl border border-[#E5E7EB] bg-[#F8F9FA] px-4 py-3 text-base sm:text-sm text-[#111827] placeholder:text-[#9CA3AF] focus:outline-none focus:border-[#0D6E52] focus:bg-white transition-colors"
                />
                <p className="text-xs text-[#6B7280]">
                  Detecta automáticamente columnas separadas por tabulación, coma o punto y coma, y limpia «S/».
                </p>
              </div>

              {/* Option B: File Upload + Template Download */}
              <div className="flex flex-col sm:flex-row gap-3">
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => fileInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragging(false);
                    const file = e.dataTransfer.files?.[0];
                    if (file) handleCsvFile(file);
                  }}
                  className={`flex-1 rounded-2xl border border-dashed px-4 py-4 flex items-center justify-center gap-3 text-center transition-colors min-h-[64px] cursor-pointer ${
                    isDragging
                      ? 'border-[#0D6E52] bg-[#EBF5F1]/60'
                      : 'border-[#D1D5DB] bg-[#F8F9FA] hover:border-[#0D6E52]'
                  }`}
                >
                  <Upload className="w-5 h-5 text-[#0D6E52] shrink-0" />
                  <div className="text-left min-w-0">
                    <p className="text-sm font-medium text-[#111827] truncate">
                      {uploadedFileName ? uploadedFileName : 'Subir archivo .csv'}
                    </p>
                    <p className="text-xs text-[#6B7280]">
                      Toca para elegir o arrastra aquí
                    </p>
                  </div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".csv,.txt,text/csv"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleCsvFile(file);
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                </div>

                <button
                  type="button"
                  onClick={downloadInitialBalancesTemplateCsv}
                  className="inline-flex items-center justify-center gap-2 rounded-2xl border border-[#E5E7EB] bg-white px-4 py-3 text-sm font-medium text-[#111827] hover:bg-[#F1F3F5] min-h-[48px] whitespace-nowrap cursor-pointer shrink-0"
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span>Descargar plantilla CSV</span>
                </button>
              </div>

              {/* Preview & Validation */}
              {csvRows.length > 0 && (
                <div className="space-y-3 pt-2 border-t border-[#ECEEF1]">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-base font-semibold text-[#111827]">
                      Vista previa ({csvRows.length}{' '}
                      {csvRows.length === 1 ? 'fila' : 'filas'})
                    </h3>
                    {csvAnalysis.invalidIncludedCount > 0 && (
                      <span className="text-xs font-medium text-[#B91C1C]">
                        {csvAnalysis.invalidIncludedCount} con error
                      </span>
                    )}
                  </div>

                  {/* Desktop / Tablet Preview Table */}
                  <div className="hidden sm:block rounded-2xl border border-[#E5E7EB] overflow-hidden">
                    <div className="grid grid-cols-[40px_minmax(0,1.2fr)_115px_minmax(0,1fr)_40px] gap-2 bg-[#F8F9FA] px-3 py-2.5 text-xs font-medium text-[#6B7280] border-b border-[#ECEEF1]">
                      <span className="sr-only">Incluir</span>
                      <span>Cliente</span>
                      <span>Monto (S/)</span>
                      <span>Nota</span>
                      <span className="sr-only">Quitar</span>
                    </div>

                    <ul className="divide-y divide-[#ECEEF1]">
                      {csvRows.map((row, idx) => {
                        const state = csvAnalysis.rowStates[idx];
                        const isBad = !state.isValid;
                        return (
                          <li
                            key={row.id}
                            className={`px-3 py-2.5 space-y-1.5 ${
                              isBad ? 'bg-[#FEE2E2]/40' : !row.included ? 'opacity-50' : 'bg-white'
                            }`}
                          >
                            <div className="grid grid-cols-[40px_minmax(0,1.2fr)_115px_minmax(0,1fr)_40px] gap-2 items-center">
                              <label className="flex items-center justify-center min-h-[36px] cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={row.included}
                                  onChange={(e) =>
                                    handleUpdateCsvRow(row.id, { included: e.target.checked })
                                  }
                                  aria-label={`Incluir ${row.clientName || `fila ${idx + 1}`}`}
                                  className="w-4 h-4 accent-[#0D6E52] cursor-pointer"
                                />
                              </label>

                              <input
                                type="text"
                                list="kipu-existing-clients-list"
                                value={row.clientName}
                                onChange={(e) =>
                                  handleUpdateCsvRow(row.id, { clientName: e.target.value })
                                }
                                placeholder="Nombre"
                                className={`w-full rounded-lg border px-2.5 py-1.5 text-sm min-h-[38px] bg-white focus:outline-none ${
                                  !row.clientName.trim()
                                    ? 'border-[#B91C1C]'
                                    : 'border-[#E5E7EB] focus:border-[#0D6E52]'
                                }`}
                              />

                              <input
                                type="text"
                                inputMode="decimal"
                                value={row.amountRaw}
                                onChange={(e) =>
                                  handleUpdateCsvRow(row.id, { amountRaw: e.target.value })
                                }
                                placeholder="0.00"
                                className={`w-full rounded-lg border px-2.5 py-1.5 text-sm font-semibold tabular-nums text-[#B45309] min-h-[38px] bg-white focus:outline-none ${
                                  state.cents === null
                                    ? 'border-[#B91C1C]'
                                    : 'border-[#E5E7EB] focus:border-[#0D6E52]'
                                }`}
                              />

                              <input
                                type="text"
                                value={row.note}
                                onChange={(e) =>
                                  handleUpdateCsvRow(row.id, { note: e.target.value })
                                }
                                placeholder="Saldo inicial"
                                className="w-full rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-sm min-h-[38px] focus:outline-none focus:border-[#0D6E52]"
                              />

                              <button
                                type="button"
                                onClick={() => handleRemoveCsvRow(row.id)}
                                aria-label={`Quitar fila ${idx + 1}`}
                                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#9CA3AF] hover:text-[#B91C1C] cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>

                            <div className="pl-12 text-xs flex items-center gap-3">
                              {isBad ? (
                                <span className="text-[#B91C1C] font-medium">{state.error}</span>
                              ) : state.existingClient ? (
                                <span className="text-[#0D6E52]">
                                  Ya existe · se sumará a su deuda
                                </span>
                              ) : (
                                <span className="text-[#6B7280]">Cliente nuevo</span>
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>

                  {/* Mobile Compact Cards (ZERO horizontal scroll) */}
                  <div className="sm:hidden space-y-2.5">
                    {csvRows.map((row, idx) => {
                      const state = csvAnalysis.rowStates[idx];
                      const isBad = !state.isValid;
                      const isEditing = editingMobileCsvId === row.id;

                      return (
                        <div
                          key={row.id}
                          className={`rounded-2xl border p-3.5 space-y-2.5 ${
                            isBad
                              ? 'border-[#B91C1C]/50 bg-[#FEE2E2]/35'
                              : !row.included
                                ? 'border-[#E5E7EB] bg-[#F8F9FA] opacity-60'
                                : 'border-[#E5E7EB] bg-white'
                          }`}
                        >
                          {isEditing ? (
                            <div className="space-y-2.5">
                              <input
                                type="text"
                                list="kipu-existing-clients-list"
                                value={row.clientName}
                                onChange={(e) =>
                                  handleUpdateCsvRow(row.id, { clientName: e.target.value })
                                }
                                placeholder="Nombre del cliente"
                                className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3.5 py-2.5 text-base min-h-[44px] focus:outline-none focus:border-[#0D6E52]"
                              />
                              <div className="grid grid-cols-[120px_minmax(0,1fr)] gap-2">
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  value={row.amountRaw}
                                  onChange={(e) =>
                                    handleUpdateCsvRow(row.id, { amountRaw: e.target.value })
                                  }
                                  placeholder="0.00"
                                  className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2.5 text-base font-semibold tabular-nums text-[#B45309] min-h-[44px] focus:outline-none focus:border-[#0D6E52]"
                                />
                                <input
                                  type="text"
                                  value={row.note}
                                  onChange={(e) =>
                                    handleUpdateCsvRow(row.id, { note: e.target.value })
                                  }
                                  placeholder="Nota"
                                  className="w-full rounded-xl border border-[#E5E7EB] bg-white px-3 py-2.5 text-base min-h-[44px] focus:outline-none focus:border-[#0D6E52]"
                                />
                              </div>
                              <div className="flex items-center justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => setEditingMobileCsvId(null)}
                                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0D6E52] text-white px-3.5 py-2 text-xs font-semibold min-h-[40px] cursor-pointer"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  <span>Listo</span>
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-start gap-2.5">
                              <label className="min-h-[44px] min-w-[36px] flex items-center justify-center shrink-0 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={row.included}
                                  onChange={(e) =>
                                    handleUpdateCsvRow(row.id, { included: e.target.checked })
                                  }
                                  aria-label={`Incluir ${row.clientName || `fila ${idx + 1}`}`}
                                  className="w-5 h-5 accent-[#0D6E52] cursor-pointer"
                                />
                              </label>

                              <div className="flex-1 min-w-0 pt-1 space-y-0.5">
                                <div className="flex items-baseline justify-between gap-2">
                                  <p className="text-sm font-semibold text-[#111827] truncate">
                                    {row.clientName || 'Sin nombre'}
                                  </p>
                                  <span
                                    className={`text-sm font-bold tabular-nums shrink-0 ${
                                      state.cents !== null ? 'text-[#B45309]' : 'text-[#B91C1C]'
                                    }`}
                                  >
                                    {state.cents !== null
                                      ? formatSoles(state.cents)
                                      : row.amountRaw || 'S/ ?'}
                                  </span>
                                </div>

                                {row.note && (
                                  <p className="text-xs text-[#4B5563] truncate">{row.note}</p>
                                )}

                                <p className="text-xs">
                                  {isBad ? (
                                    <span className="text-[#B91C1C] font-medium">{state.error}</span>
                                  ) : state.existingClient ? (
                                    <span className="text-[#0D6E52]">
                                      Ya existe · se sumará a su deuda
                                    </span>
                                  ) : (
                                    <span className="text-[#6B7280]">Cliente nuevo</span>
                                  )}
                                </p>
                              </div>

                              <div className="flex items-center shrink-0">
                                <button
                                  type="button"
                                  onClick={() => setEditingMobileCsvId(row.id)}
                                  aria-label={`Corregir fila ${idx + 1}`}
                                  className="min-h-[44px] min-w-[40px] flex items-center justify-center rounded-xl text-[#4B5563] hover:bg-[#F1F3F5] cursor-pointer"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveCsvRow(row.id)}
                                  aria-label={`Quitar fila ${idx + 1}`}
                                  className="min-h-[44px] min-w-[40px] flex items-center justify-center rounded-xl text-[#6B7280] hover:text-[#B91C1C] cursor-pointer"
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Fixed Footer */}
        <div className="shrink-0 px-4 sm:px-6 py-3.5 sm:py-4 border-t border-[#ECEEF1] bg-white pb-safe space-y-2.5">
          {submitError && (
            <p className="text-xs font-medium text-[#B91C1C]">{submitError}</p>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-baseline justify-between sm:justify-start gap-2 tabular-nums">
              <span className="text-sm text-[#4B5563]">
                {activeCount} {activeCount === 1 ? 'cliente' : 'clientes'}
                <span className="mx-1.5" aria-hidden="true">·</span>
                Total{' '}
                <strong className="font-bold text-[#B45309]">
                  {formatSoles(activeTotalCents)}
                </strong>
              </span>
              {activeInvalidCount > 0 && (
                <span className="text-xs text-[#B91C1C] font-medium">
                  ({activeInvalidCount} por corregir)
                </span>
              )}
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="hidden sm:inline-flex items-center justify-center rounded-xl border border-[#E5E7EB] bg-white px-4 text-sm font-medium text-[#4B5563] hover:bg-[#F1F3F5] min-h-[48px] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmSave}
                disabled={activeCount === 0 && activeInvalidCount === 0}
                className="w-full sm:w-auto inline-flex items-center justify-center rounded-2xl bg-[#0D6E52] text-white px-6 text-sm sm:text-base font-semibold hover:bg-[#0A5942] disabled:opacity-40 min-h-[48px] whitespace-nowrap transition-colors cursor-pointer"
              >
                Guardar saldos
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
