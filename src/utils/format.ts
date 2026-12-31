export function formatRelativeDate(iso: string): string {
  const dt = new Date(iso);
  const now = new Date();
  const isToday =
    dt.getFullYear() === now.getFullYear() &&
    dt.getMonth() === now.getMonth() &&
    dt.getDate() === now.getDate();

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    dt.getFullYear() === yesterday.getFullYear() &&
    dt.getMonth() === yesterday.getMonth() &&
    dt.getDate() === yesterday.getDate();

  const timeStr = dt.toLocaleTimeString('es-PE', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });

  if (isToday) return `Hoy, ${timeStr}`;
  if (isYesterday) return `Ayer, ${timeStr}`;
  return `${dt.toLocaleDateString('es-PE', { day: 'numeric', month: 'short' })}, ${timeStr}`;
}

export function normalizeSearch(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function formatItemsSummary(items: { name: string; quantity: number }[]): string {
  if (!items.length) return '';
  return items
    .map((item) => {
      const qty = Number.isInteger(item.quantity) ? String(item.quantity) : item.quantity.toFixed(1);
      return `${qty} ${item.name}`;
    })
    .join(', ');
}

export function formatTransactionSource(source: 'voice' | 'manual' | 'initial_balance'): string {
  if (source === 'voice') return 'Voz';
  if (source === 'initial_balance') return 'Saldo inicial';
  return 'Manual';
}
