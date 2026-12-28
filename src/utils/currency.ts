import type { Transaction } from '../types/domain';

/**
 * Formats integer cents as Peruvian Soles (e.g. 650 -> "S/ 6.50").
 */
export function formatSoles(cents: number): string {
  const safe = Number.isFinite(cents) ? Math.round(cents) : 0;
  const isNegative = safe < 0;
  const abs = Math.abs(safe);
  const soles = Math.floor(abs / 100);
  const rem = abs % 100;
  const formattedSoles = soles.toLocaleString('es-PE');
  const formattedRem = String(rem).padStart(2, '0');
  return `${isNegative ? '-' : ''}S/ ${formattedSoles}.${formattedRem}`;
}

/**
 * Parses a decimal soles string ("6.50", "6,5", "10") strictly into integer cents.
 * Returns null if invalid or non-positive.
 */
export function parseSolesToCents(input: string): number | null {
  const normalized = input.trim().replace(/\s+/g, '').replace(',', '.');
  if (!normalized || !/^\d+(\.\d{0,2})?$/.test(normalized)) {
    return null;
  }
  const [wholeStr, fracStr = ''] = normalized.split('.');
  const whole = Number.parseInt(wholeStr, 10);
  const paddedFrac = (fracStr + '00').slice(0, 2);
  const frac = Number.parseInt(paddedFrac, 10);
  const total = whole * 100 + frac;
  if (!Number.isSafeInteger(total) || total <= 0 || total > 100_000_000) {
    return null;
  }
  return total;
}

/**
 * Deterministically computes a client's current debt balance in integer cents.
 * Positive = client owes the store. Negative = credit in favor of client.
 */
export function calculateClientBalanceCents(
  transactions: Transaction[],
  clientId: string
): number {
  let balance = 0;
  for (const tx of transactions) {
    if (tx.clientId !== clientId || tx.reversedAt !== null) continue;
    if (tx.type === 'credit') {
      balance += tx.amountCents;
    } else if (tx.type === 'payment') {
      balance -= tx.amountCents;
    }
  }
  return balance;
}

/**
 * Computes balances for every client in a single pass.
 */
export function calculateAllBalancesMap(
  transactions: Transaction[]
): Map<string, number> {
  const map = new Map<string, number>();
  for (const tx of transactions) {
    if (tx.reversedAt !== null) continue;
    const prev = map.get(tx.clientId) ?? 0;
    const delta = tx.type === 'credit' ? tx.amountCents : -tx.amountCents;
    map.set(tx.clientId, prev + delta);
  }
  return map;
}

/**
 * Computes total receivable across all clients with positive balance.
 */
export function calculateTotalReceivableCents(
  transactions: Transaction[]
): number {
  const balances = calculateAllBalancesMap(transactions);
  let total = 0;
  for (const bal of balances.values()) {
    if (bal > 0) total += bal;
  }
  return total;
}

/**
 * Computes today's totals (credits and payments) in integer cents.
 */
export function calculateTodayTotals(transactions: Transaction[]): {
  creditsCents: number;
  paymentsCents: number;
  count: number;
} {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  const d = now.getDate();

  let creditsCents = 0;
  let paymentsCents = 0;
  let count = 0;

  for (const tx of transactions) {
    if (tx.reversedAt !== null) continue;
    const dt = new Date(tx.createdAt);
    if (dt.getFullYear() === y && dt.getMonth() === m && dt.getDate() === d) {
      count += 1;
      if (tx.type === 'credit') creditsCents += tx.amountCents;
      else paymentsCents += tx.amountCents;
    }
  }
  return { creditsCents, paymentsCents, count };
}
