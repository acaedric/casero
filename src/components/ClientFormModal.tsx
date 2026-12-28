import React, { useEffect, useRef, useState } from 'react';
import { Camera, X } from 'lucide-react';
import type { Client } from '../types/domain';
import { compressImageFile } from '../utils/image';

interface ClientFormModalProps {
  open: boolean;
  editingClient: Client | null;
  onClose: () => void;
  onSave: (data: {
    name: string;
    aliases: string[];
    contextNotes: string;
    address: string;
    phone: string;
    photoDataUrl: string | null;
  }) => void;
}

export const ClientFormModal: React.FC<ClientFormModalProps> = ({
  open,
  editingClient,
  onClose,
  onSave,
}) => {
  const [name, setName] = useState('');
  const [aliasesText, setAliasesText] = useState('');
  const [contextNotes, setContextNotes] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [error, setError] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    if (editingClient) {
      setName(editingClient.name);
      setAliasesText(editingClient.aliases.join(', '));
      setContextNotes(editingClient.contextNotes);
      setAddress(editingClient.address);
      setPhone(editingClient.phone);
      setPhotoDataUrl(editingClient.photoDataUrl);
    } else {
      setName('');
      setAliasesText('');
      setContextNotes('');
      setAddress('');
      setPhone('');
      setPhotoDataUrl(null);
    }
    setError('');
  }, [open, editingClient]);

  if (!open) return null;

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file);
      setPhotoDataUrl(compressed);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar la foto.');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('El nombre del cliente es obligatorio.');
      return;
    }
    const aliases = aliasesText
      .split(',')
      .map((a) => a.trim())
      .filter(Boolean);
    onSave({
      name: name.trim(),
      aliases,
      contextNotes: contextNotes.trim(),
      address: address.trim(),
      phone: phone.trim(),
      photoDataUrl,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={editingClient ? 'Editar cliente' : 'Nuevo cliente'}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-white border border-[#E5E7EB] p-6 pb-safe max-h-[90vh] overflow-y-auto"
      >
        <div className="w-10 h-1 bg-[#D1D5DB] rounded-full mx-auto mb-4 sm:hidden" />

        <div className="flex items-center justify-between gap-4 mb-5">
          <h2 className="font-display text-lg font-semibold text-[#111827]">
            {editingClient ? 'Editar cliente' : 'Nuevo cliente'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#6B7280] hover:bg-[#F1F3F5] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Optional Photo */}
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-20 h-20 rounded-2xl bg-[#F1F3F5] border border-[#E5E7EB] overflow-hidden flex flex-col items-center justify-center text-[#4B5563] hover:bg-[#E5E7EB] transition-colors shrink-0 cursor-pointer"
            >
              {photoDataUrl ? (
                <img src={photoDataUrl} alt="Vista previa" className="w-full h-full object-cover" />
              ) : (
                <>
                  <Camera className="w-5 h-5" />
                  <span className="text-[11px] mt-1">Foto</span>
                </>
              )}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => void handlePhotoChange(e)}
              className="hidden"
            />
            <div className="text-xs text-[#6B7280] space-y-1">
              <p>Opcional. Si no subes foto, la tarjeta mostrará su nombre en grande.</p>
              {photoDataUrl && (
                <button
                  type="button"
                  onClick={() => setPhotoDataUrl(null)}
                  className="text-[#B91C1C] font-medium cursor-pointer"
                >
                  Quitar foto
                </button>
              )}
            </div>
          </div>

          <div>
            <label htmlFor="cli-name" className="block text-xs font-medium text-[#4B5563] mb-1.5">
              Nombre *
            </label>
            <input
              id="cli-name"
              type="text"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. Carmen"
              className="w-full rounded-xl border border-[#E5E7EB] px-3.5 py-2.5 text-sm min-h-[46px] focus:outline-none focus:border-[#0D6E52]"
            />
          </div>

          <div>
            <label htmlFor="cli-aliases" className="block text-xs font-medium text-[#4B5563] mb-1.5">
              Apodos o nombres alternos (separados por coma)
            </label>
            <input
              id="cli-aliases"
              type="text"
              value={aliasesText}
              onChange={(e) => setAliasesText(e.target.value)}
              placeholder="Ej. Carmencita, Sra. Carmen"
              className="w-full rounded-xl border border-[#E5E7EB] px-3.5 py-2.5 text-sm min-h-[44px] focus:outline-none focus:border-[#0D6E52]"
            />
          </div>

          <div>
            <label htmlFor="cli-notes" className="block text-xs font-medium text-[#4B5563] mb-1.5">
              Referencia contextual (ayuda al reconocimiento de voz)
            </label>
            <textarea
              id="cli-notes"
              rows={2}
              value={contextNotes}
              onChange={(e) => setContextNotes(e.target.value)}
              placeholder="Ej. Pasea 3 perros grandes, tío del vecino..."
              className="w-full rounded-xl border border-[#E5E7EB] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#0D6E52] resize-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="cli-phone" className="block text-xs font-medium text-[#4B5563] mb-1.5">
                Celular
              </label>
              <input
                id="cli-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="999 888 777"
                className="w-full rounded-xl border border-[#E5E7EB] px-3.5 py-2.5 text-sm min-h-[44px] tabular-nums focus:outline-none focus:border-[#0D6E52]"
              />
            </div>
            <div>
              <label htmlFor="cli-address" className="block text-xs font-medium text-[#4B5563] mb-1.5">
                Dirección
              </label>
              <input
                id="cli-address"
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Jr. Las Flores 214"
                className="w-full rounded-xl border border-[#E5E7EB] px-3.5 py-2.5 text-sm min-h-[44px] focus:outline-none focus:border-[#0D6E52]"
              />
            </div>
          </div>

          {error && <p className="text-xs font-medium text-[#B91C1C]">{error}</p>}

          <button
            type="submit"
            className="w-full rounded-2xl bg-[#0D6E52] text-white min-h-[50px] text-sm font-semibold hover:bg-[#0A5942] cursor-pointer"
          >
            {editingClient ? 'Guardar cambios' : 'Crear cliente'}
          </button>
        </form>
      </div>
    </div>
  );
};
