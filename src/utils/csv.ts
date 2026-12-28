import type { Client, Seller, Transaction } from '../types/domain';
import { formatSoles } from './currency';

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
      tx.source === 'voice' ? 'Voz' : 'Manual',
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
  const safeName = businessName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'casero';
  const dateStamp = new Date().toISOString().slice(0, 10);

  const link = document.createElement('a');
  link.href = url;
  link.download = `${safeName}-movimientos-${dateStamp}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
