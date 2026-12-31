import { WAKE_WORD_DISPLAY } from '../config/voiceAgent';
import type { Client, Seller, Transaction } from '../types/domain';
import { formatSoles } from './currency';
import { formatTransactionSource, normalizeSearch } from './format';

function escapeCsvCell(value: string): string {
  const trimmed = value.replace(/\r?\n/g, ' ');
  const neutralized = /^[=+\-@\t\r]/.test(trimmed) ? `'${trimmed}` : trimmed;
  if (/[",;]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

export function exportTransactionsToCsv(
  businessName: string,
  transactions: Transaction[],
  clients: Client[],
  sellers: Seller[]
): void {
  const clientMap = new Map(clients.map((c) => [c.id, c.name]));
  const sellerMap = new Map(sellers.map((s) => [s.id, s.name]));

  const headers = [
    'Fecha',
    'Hora',
    'Cliente',
    'Tipo',
    'Monto (S/)',
    'Monto céntimos',
    'Productos',
    'Vendedor',
    'Origen',
    'Estado',
    'Transcripción / Nota',
  ];

  const rows = transactions.map((tx) => {
    const dt = new Date(tx.createdAt);
    const fecha = dt.toLocaleDateString('es-PE');
    const hora = dt.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' });
    const itemsText = tx.items
      .map((item) => (item.quantity === 1 ? item.name : `${item.quantity} ${item.name}`))
      .join(' | ');
    const noteText = tx.rawTranscript || tx.note || '';
    const amountDecimal = (tx.amountCents / 100).toFixed(2);

    return [
      fecha,
      hora,
      clientMap.get(tx.clientId) ?? 'Cliente eliminado',
      tx.type === 'credit' ? 'Fiado' : 'Pago',
      `${formatSoles(tx.amountCents)}`,
      amountDecimal,
      itemsText,
      sellerMap.get(tx.sellerId) ?? 'Vendedor',
      formatTransactionSource(tx.source),
      tx.reversedAt ? 'Anulado' : 'Vigente',
      noteText,
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  const bom = '\uFEFF';
  const csvContent = bom + [headers.map(escapeCsvCell).join(','), ...rows].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const safeName =
    businessName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || WAKE_WORD_DISPLAY.toLowerCase();
  const dateStamp = new Date().toISOString().slice(0, 10);

  const link = document.createElement('a');
  link.href = url;
  link.download = `${safeName}-movimientos-${dateStamp}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Downloads a UTF-8 with BOM CSV template for bulk initial balances import.
 */
export function downloadInitialBalancesTemplateCsv(): void {
  const bom = '\uFEFF';
  const lines = [
    'Cliente,Monto,Nota',
    'Señora Rosa,25.50,Deuda de cuaderno',
    'Don Lucho,14.00,Saldo mes anterior',
    'Carlos,8.50,',
  ];
  const blob = new Blob([bom + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${WAKE_WORD_DISPLAY.toLowerCase()}-plantilla-saldos-iniciales.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Parses a raw Peruvian soles cell (e.g. "S/ 25.50", "25,50", "1,250.50", "1.250,50", "18")
 * strictly into positive integer cents, or null if invalid / <= 0.
 */
export function parseBulkAmountToCents(raw: string): number | null {
  let cleaned = raw
    .trim()
    .replace(/^["']|["']$/g, '')
    .replace(/s\/\.?\s*/gi, '')
    .replace(/soles?/gi, '')
    .replace(/\s+/g, '');

  if (!cleaned || cleaned.startsWith('-')) return null;

  // Handle thousands + decimal separators cleanly
  if (cleaned.includes('.') && cleaned.includes(',')) {
    const lastDot = cleaned.lastIndexOf('.');
    const lastComma = cleaned.lastIndexOf(',');
    if (lastComma > lastDot) {
      // European / PE format: 1.250,50
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      // US format: 1,250.50
      cleaned = cleaned.replace(/,/g, '');
    }
  } else if (cleaned.includes(',')) {
    const parts = cleaned.split(',');
    if (parts.length === 2 && parts[1].length <= 2) {
      // Decimal comma: 25,50 or 25,5
      cleaned = `${parts[0]}.${parts[1]}`;
    } else if (parts.length === 2 && parts[1].length === 3) {
      // Thousands separator: 1,250
      cleaned = `${parts[0]}${parts[1]}`;
    } else {
      return null;
    }
  }

  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) {
    return null;
  }

  const [wholeStr, fracStr = ''] = cleaned.split('.');
  const whole = Number.parseInt(wholeStr, 10);
  const frac = Number.parseInt((fracStr + '00').slice(0, 2), 10);
  const cents = whole * 100 + frac;
  if (!Number.isSafeInteger(cents) || cents <= 0 || cents > 100_000_000) {
    return null;
  }
  return cents;
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function detectDelimiter(line: string): string {
  if (line.includes('\t')) return '\t';
  if (line.includes(';')) return ';';
  return ',';
}

function isHeaderRow(col0: string, col1: string): boolean {
  const a = normalizeSearch(col0);
  const b = normalizeSearch(col1);
  const nameHeaders = ['cliente', 'nombre', 'casero', 'persona', 'deudor'];
  const amountHeaders = ['monto', 'deuda', 'saldo', 'importe', 'soles', 'total', 'debe'];
  return (
    nameHeaders.some((h) => a === h || a.includes(h)) &&
    amountHeaders.some((h) => b === h || b.includes(h))
  );
}

export interface ParsedBulkRow {
  id: string;
  clientName: string;
  amountRaw: string;
  note: string;
  included: boolean;
}

/**
 * Parses pasted Excel/WhatsApp/Notes text or uploaded CSV content into editable preview rows.
 */
export function parseBulkBalancesText(rawText: string): ParsedBulkRow[] {
  const cleanText = rawText.replace(/^\uFEFF/, '');
  const rawLines = cleanText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const rows: ParsedBulkRow[] = [];

  for (let idx = 0; idx < rawLines.length; idx++) {
    const line = rawLines[idx];
    const delimiter = detectDelimiter(line);
    let cols = splitCsvLine(line, delimiter);

    // Handle WhatsApp / Notes comma-separated lines where a decimal comma wasn't quoted:
    // e.g. "Señora Rosa, 25,50" or "Señora Rosa, 25,50, cuaderno"
    if (delimiter === ',' && cols.length >= 3) {
      const c1 = cols[1].replace(/s\/\.?\s*/gi, '').trim();
      const c2 = cols[2].trim();
      if (/^\d+$/.test(c1) && /^\d{2}$/.test(c2)) {
        cols = [cols[0], `${c1}.${c2}`, ...cols.slice(3)];
      }
    }

    // Handle single-line WhatsApp paste separated by spaces/dash, e.g. "Señora Rosa - S/ 25.50" or "Carlos 12.50"
    if (cols.length === 1) {
      const fallbackMatch = line.match(
        /^(.+?)(?:\s*[-–:]\s*|\s+)(?:s\/\.?\s*)?(\d+(?:[.,]\d{1,2})?)(?:\s+(.+))?$/i
      );
      if (fallbackMatch) {
        cols = [fallbackMatch[1].trim(), fallbackMatch[2].trim(), (fallbackMatch[3] ?? '').trim()];
      }
    }

    const clientName = (cols[0] ?? '').replace(/^["']|["']$/g, '').trim();
    const amountRaw = (cols[1] ?? '')
      .replace(/^["']|["']$/g, '')
      .replace(/s\/\.?\s*/gi, '')
      .trim();
    const note = cols
      .slice(2)
      .join(', ')
      .replace(/^["']|["']$/g, '')
      .trim();

    if (idx === 0 && isHeaderRow(clientName, amountRaw)) {
      continue;
    }

    const validCents = parseBulkAmountToCents(amountRaw);
    const normalizedDisplayAmount =
      validCents !== null ? (validCents / 100).toFixed(2) : amountRaw;

    rows.push({
      id: `imp_${idx}_${Math.random().toString(36).slice(2, 7)}`,
      clientName,
      amountRaw: normalizedDisplayAmount,
      note,
      included: Boolean(clientName && validCents !== null),
    });
  }

  return rows;
}
