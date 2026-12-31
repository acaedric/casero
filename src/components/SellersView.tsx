import React, { useState } from 'react';
import { Check, Lock, Mic, Plus, Trash2 } from 'lucide-react';
import { PLAN_CONFIGS } from '../config/plans';
import { WAKE_WORD_DISPLAY } from '../config/voiceAgent';
import type { Business, LimitReason, Seller } from '../types/domain';
import { generateSalt, hashSecret } from '../utils/security';

interface SellersViewProps {
  business: Business;
  sellers: Seller[];
  activeSellerId: string;
  onRequestSwitchSeller: (sellerId: string) => void;
  onCreateSeller: (input: { name: string; pinHash: string | null; pinSalt: string | null }) => void;
  onUpdateSellerCalibration: (
    sellerId: string,
    calibration: { samplePhrases: string[]; glossary: string[]; updatedAt: string }
  ) => void;
  onDeleteSeller: (sellerId: string) => void;
  onRequireUpgrade: (reason: LimitReason) => void;
}

const CALIBRATION_PROMPTS = [
  `${WAKE_WORD_DISPLAY}, fía a Carmen 6 soles con cincuenta, 1 leche pura vida y 1 tableta de chocolate.`,
  `${WAKE_WORD_DISPLAY}, anota 2 soles de pan francés y una gaseosita.`,
  `${WAKE_WORD_DISPLAY}, muestra clientes.`,
];

export const SellersView: React.FC<SellersViewProps> = ({
  business,
  sellers,
  activeSellerId,
  onRequestSwitchSeller,
  onCreateSeller,
  onUpdateSellerCalibration,
  onDeleteSeller,
  onRequireUpgrade,
}) => {
  const plan = PLAN_CONFIGS[business.plan];
  const [selectedId, setSelectedId] = useState<string>(activeSellerId || sellers[0]?.id || '');
  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPin, setNewPin] = useState('');
  const [formError, setFormError] = useState('');
  const [newTerm, setNewTerm] = useState('');
  const [recordingPhrase, setRecordingPhrase] = useState(false);
  const [savedMessage, setSavedMessage] = useState('');

  const selectedSeller = sellers.find((s) => s.id === selectedId) ?? sellers[0];

  const handleOpenAdd = () => {
    if (plan.maxSellers !== null && sellers.length >= plan.maxSellers) {
      onRequireUpgrade('sellers');
      return;
    }
    setShowAddForm(true);
    setFormError('');
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) {
      setFormError('Ingresa el nombre del vendedor.');
      return;
    }
    if (newPin && !/^\d{4}$/.test(newPin)) {
      setFormError('El PIN debe tener exactamente 4 dígitos.');
      return;
    }

    let pinHash: string | null = null;
    let pinSalt: string | null = null;
    if (newPin) {
      pinSalt = generateSalt(12);
      pinHash = await hashSecret(newPin, pinSalt);
    }

    onCreateSeller({ name: trimmed, pinHash, pinSalt });
    setNewName('');
    setNewPin('');
    setShowAddForm(false);
    setFormError('');
  };

  const handleAddGlossaryTerm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSeller) return;
    if (!plan.hasVoiceCalibration) {
      onRequireUpgrade('sellers');
      return;
    }
    const term = newTerm.trim();
    if (!term) return;
    const exists = selectedSeller.calibration.glossary.some(
      (g) => g.toLowerCase() === term.toLowerCase()
    );
    if (exists) {
      setNewTerm('');
      return;
    }
    onUpdateSellerCalibration(selectedSeller.id, {
      samplePhrases: selectedSeller.calibration.samplePhrases,
      glossary: [...selectedSeller.calibration.glossary, term],
      updatedAt: new Date().toISOString(),
    });
    setNewTerm('');
    setSavedMessage('Glosario actualizado.');
    window.setTimeout(() => setSavedMessage(''), 2500);
  };

  const handleRemoveGlossaryTerm = (term: string) => {
    if (!selectedSeller) return;
    onUpdateSellerCalibration(selectedSeller.id, {
      samplePhrases: selectedSeller.calibration.samplePhrases,
      glossary: selectedSeller.calibration.glossary.filter((g) => g !== term),
      updatedAt: new Date().toISOString(),
    });
  };

  const handleCaptureCalibrationPhrase = () => {
    if (!selectedSeller) return;
    if (!plan.hasVoiceCalibration) {
      onRequireUpgrade('sellers');
      return;
    }
    const w = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        onresult: ((e: { results: { [i: number]: { [j: number]: { transcript: string } } } }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        onresult: ((e: { results: { [i: number]: { [j: number]: { transcript: string } } } }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
        start: () => void;
      };
    };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) {
      setSavedMessage('Tu navegador no admite captura de voz. Agrega palabras al glosario manualmente.');
      return;
    }
    const rec = new Ctor();
    rec.lang = 'es-PE';
    setRecordingPhrase(true);
    rec.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript?.trim();
      if (transcript) {
        onUpdateSellerCalibration(selectedSeller.id, {
          samplePhrases: [transcript, ...selectedSeller.calibration.samplePhrases].slice(0, 6),
          glossary: selectedSeller.calibration.glossary,
          updatedAt: new Date().toISOString(),
        });
        setSavedMessage('Frase de referencia guardada.');
        window.setTimeout(() => setSavedMessage(''), 2500);
      }
    };
    rec.onerror = () => {
      setSavedMessage('No se pudo capturar la frase. Intenta nuevamente.');
    };
    rec.onend = () => setRecordingPhrase(false);
    rec.start();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#111827]">
            Vendedores
          </h1>
          <p className="text-sm text-[#6B7280] mt-1">
            {sellers.length}
            {plan.maxSellers !== null ? ` de ${plan.maxSellers}` : ''} en {business.name}
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenAdd}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0D6E52] text-white px-4 py-2.5 text-sm font-medium hover:bg-[#0A5942] min-h-[44px] whitespace-nowrap self-start sm:self-auto cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Agregar vendedor{plan.maxSellers !== null && sellers.length >= plan.maxSellers ? ' (Pro)' : ''}</span>
        </button>
      </div>

      {showAddForm && (
        <form
          onSubmit={(e) => void handleCreate(e)}
          className="rounded-3xl bg-white border border-[#E5E7EB] p-6 space-y-4 max-w-xl"
        >
          <h2 className="font-display text-lg font-semibold text-[#111827]">Nuevo vendedor</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="seller-name" className="block text-xs font-medium text-[#4B5563] mb-1.5">
                Nombre
              </label>
              <input
                id="seller-name"
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Ej. María"
                className="w-full rounded-xl border border-[#E5E7EB] px-3.5 py-2.5 text-sm min-h-[44px] focus:outline-none focus:border-[#0D6E52]"
              />
            </div>
            <div>
              <label htmlFor="seller-pin" className="block text-xs font-medium text-[#4B5563] mb-1.5">
                PIN de 4 dígitos (opcional)
              </label>
              <input
                id="seller-pin"
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={newPin}
                onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="••••"
                className="w-full rounded-xl border border-[#E5E7EB] px-3.5 py-2.5 text-sm min-h-[44px] tabular-nums focus:outline-none focus:border-[#0D6E52]"
              />
            </div>
          </div>
          {formError && <p className="text-xs text-[#B91C1C]">{formError}</p>}
          <div className="flex items-center gap-3">
            <button
              type="submit"
              className="rounded-xl bg-[#111827] text-white px-5 py-2.5 text-sm font-medium min-h-[44px] cursor-pointer"
            >
              Guardar vendedor
            </button>
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="rounded-xl bg-[#F1F3F5] text-[#4B5563] px-4 py-2.5 text-sm font-medium min-h-[44px] cursor-pointer"
            >
              Cancelar
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Sellers List */}
        <section className="lg:col-span-5 rounded-3xl bg-white border border-[#E5E7EB] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#ECEEF1]">
            <h2 className="font-display text-base font-semibold text-[#111827]">
              Equipo del puesto
            </h2>
          </div>
          <ul className="divide-y divide-[#ECEEF1]">
            {sellers.map((seller) => {
              const isActive = seller.id === activeSellerId;
              const isSelected = seller.id === selectedSeller?.id;
              return (
                <li
                  key={seller.id}
                  className={`px-5 py-4 flex items-center justify-between gap-3 ${
                    isSelected ? 'bg-[#F8F9FA]' : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedId(seller.id)}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <p className="text-sm font-semibold text-[#111827] flex items-center gap-1.5 truncate">
                      <span>{seller.name}</span>
                      {seller.hasPin && <Lock className="w-3.5 h-3.5 text-[#6B7280] shrink-0" />}
                    </p>
                    <p className="text-xs text-[#6B7280] mt-0.5">
                      {seller.role === 'owner' ? 'Titular' : 'Ayudante'}
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      {seller.calibration.glossary.length} términos
                    </p>
                  </button>

                  <div className="flex items-center gap-2 shrink-0">
                    {isActive ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0D6E52] px-2.5 py-1.5">
                        <Check className="w-3.5 h-3.5" />
                        <span>Activo</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onRequestSwitchSeller(seller.id)}
                        className="rounded-xl border border-[#E5E7EB] bg-white px-3 py-1.5 text-xs font-medium text-[#111827] hover:bg-[#F1F3F5] min-h-[36px] cursor-pointer"
                      >
                        Activar
                      </button>
                    )}

                    {seller.role !== 'owner' && (
                      <button
                        type="button"
                        aria-label={`Eliminar a ${seller.name}`}
                        onClick={() => onDeleteSeller(seller.id)}
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#6B7280] hover:text-[#B91C1C] hover:bg-[#FEE2E2]/50 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        {/* Light Voice Calibration Panel */}
        {selectedSeller && (
          <section className="lg:col-span-7 rounded-3xl bg-white border border-[#E5E7EB] p-6 space-y-6">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#111827]">
                Calibración vocal de {selectedSeller.name}
              </h2>
              <p className="text-sm text-[#6B7280] mt-1">
                Agrega modismos, marcas locales y frases de ejemplo para mejorar el reconocimiento de voz con ruido del puesto.
              </p>
            </div>

            {/* Glossary */}
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-[#111827]">
                Glosario de productos y modismos
              </h3>
              <form onSubmit={handleAddGlossaryTerm} className="flex gap-2">
                <input
                  type="text"
                  value={newTerm}
                  onChange={(e) => setNewTerm(e.target.value)}
                  placeholder="Ej. leche azul, un sol de pan, gaseosita..."
                  className="flex-1 min-w-0 rounded-xl border border-[#E5E7EB] bg-[#F8F9FA] px-3.5 py-2.5 text-sm min-h-[44px] focus:outline-none focus:border-[#0D6E52] focus:bg-white"
                />
                <button
                  type="submit"
                  className="rounded-xl bg-[#111827] text-white px-4 py-2.5 text-sm font-medium min-h-[44px] whitespace-nowrap cursor-pointer"
                >
                  Agregar
                </button>
              </form>

              {selectedSeller.calibration.glossary.length > 0 ? (
                <div className="flex flex-wrap gap-x-4 gap-y-2 pt-1 text-sm text-[#4B5563]">
                  {selectedSeller.calibration.glossary.map((term) => (
                    <span key={term} className="inline-flex items-center gap-1.5 border-b border-[#E5E7EB] pb-0.5">
                      <span>{term}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveGlossaryTerm(term)}
                        aria-label={`Quitar ${term}`}
                        className="text-[#9CA3AF] hover:text-[#B91C1C] cursor-pointer text-xs"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#6B7280]">Sin términos guardados todavía.</p>
              )}
            </div>

            {/* Sample phrase capture */}
            <div className="space-y-3 pt-4 border-t border-[#ECEEF1]">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-[#111827]">
                    Frases de referencia en el ruido local
                  </h3>
                  <p className="text-xs text-[#6B7280] mt-0.5">
                    Lee una de estas frases para guardar cómo la capta tu micrófono.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleCaptureCalibrationPhrase}
                  disabled={recordingPhrase}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#0D6E52] bg-[#EBF5F1] text-[#0D6E52] px-3.5 py-2 text-xs font-semibold min-h-[40px] whitespace-nowrap cursor-pointer disabled:opacity-60"
                >
                  <Mic className="w-4 h-4" />
                  <span>{recordingPhrase ? 'Escuchando...' : 'Grabar frase'}</span>
                </button>
              </div>

              <ul className="space-y-1.5 text-xs text-[#4B5563]">
                {CALIBRATION_PROMPTS.map((prompt) => (
                  <li key={prompt} className="bg-[#F8F9FA] rounded-xl px-3.5 py-2">
                    «{prompt}»
                  </li>
                ))}
              </ul>

              {selectedSeller.calibration.samplePhrases.length > 0 && (
                <div className="pt-2 space-y-1">
                  <p className="text-xs font-medium text-[#6B7280]">Capturadas:</p>
                  {selectedSeller.calibration.samplePhrases.map((phrase, idx) => (
                    <p key={`${phrase}-${idx}`} className="text-xs text-[#111827]">
                      · «{phrase}»
                    </p>
                  ))}
                </div>
              )}
            </div>

            {savedMessage && (
              <p className="text-xs font-medium text-[#0D6E52]">{savedMessage}</p>
            )}

            {/* Honest limitation note required by spec */}
            <p className="text-xs text-[#6B7280] leading-relaxed pt-4 border-t border-[#ECEEF1]">
              Nota sobre voz: Esta calibración guarda un glosario y frases de referencia para mejorar la interpretación con ruido ambiental. La biometría estricta de locutor en segundo plano requiere un backend nativo en una fase posterior.
            </p>
          </section>
        )}
      </div>
    </div>
  );
};
