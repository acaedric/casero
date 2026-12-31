import { z } from 'zod';
import { WAKE_WORD_DISPLAY } from '../config/voiceAgent';
import type { Client, VoiceCommand, VoiceContextPayload } from '../types/domain';
import { matchClientLocally } from './localVoiceFastPath';

const CompactResultSchema = z.object({
  action: z.enum(['credit', 'payment', 'query_debt', 'navigate', 'clarify']),
  screen: z.enum(['home', 'clients', 'movements', 'sellers', 'profile']).nullable().optional(),
  customer: z.string().nullable().optional(),
  items: z
    .array(
      z.object({
        name: z.string(),
        quantity: z.number().positive(),
      })
    )
    .default([]),
  amount: z.number().positive().nullable().optional(),
});

export class VoiceInterpretError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'VoiceInterpretError';
    this.code = code;
  }
}

const GEMINI_API_TIMER_LABEL = `${WAKE_WORD_DISPLAY}:gemini-api`;

/**
 * Calls the ultra-lightweight Gemini endpoint with ONLY the transcript (no client list),
 * then resolves exact/fuzzy client matches locally in the browser.
 */
export async function interpretVoiceCommand(
  payload: VoiceContextPayload,
  clients: Client[],
  contextClient: Client | null
): Promise<VoiceCommand> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new VoiceInterpretError(
      'OFFLINE',
      'Estás sin conexión a internet. Puedes registrar el movimiento de forma manual y se guardará en este dispositivo.'
    );
  }

  console.time(GEMINI_API_TIMER_LABEL);
  let response: Response;
  let data: { result?: unknown; error?: string; message?: string } | null = null;
  try {
    try {
      response = await fetch('/api/voice/interpret', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
    } catch {
      throw new VoiceInterpretError(
        'NETWORK_ERROR',
        'No se pudo conectar con el servicio de voz. Revisa tu conexión o usa el registro manual.'
      );
    }

    data = (await response.json().catch(() => null)) as
      | { result?: unknown; error?: string; message?: string }
      | null;
  } finally {
    console.timeEnd(GEMINI_API_TIMER_LABEL);
  }

  if (!response.ok) {
    throw new VoiceInterpretError(
      data?.error ?? 'HTTP_ERROR',
      data?.message ?? 'No se pudo interpretar el comando de voz. Intenta nuevamente.'
    );
  }

  const parsed = CompactResultSchema.safeParse(data?.result);
  if (!parsed.success) {
    throw new VoiceInterpretError(
      'VALIDATION_ERROR',
      'La respuesta recibida no fue válida. Intenta repetir el comando o usa el registro manual.'
    );
  }

  const { action, screen, customer, items, amount } = parsed.data;
  const amountCents =
    typeof amount === 'number' && Number.isFinite(amount) && amount > 0
      ? Math.round(amount * 100)
      : null;

  if (action === 'navigate' && screen) {
    return {
      intent: 'navigate',
      targetView: screen,
      items: [],
      candidateClientIds: [],
      spokenSummary: '',
      confidence: 'high',
    };
  }

  const spokenCustomer = customer?.trim() || null;

  if (action === 'query_debt') {
    if (spokenCustomer === 'total') {
      return {
        intent: 'query_debt',
        queryScope: 'total',
        items: [],
        candidateClientIds: [],
        spokenSummary: '',
        confidence: 'high',
      };
    }
    if (spokenCustomer === 'top_debtor') {
      return {
        intent: 'query_debt',
        queryScope: 'top_debtor',
        items: [],
        candidateClientIds: [],
        spokenSummary: '',
        confidence: 'high',
      };
    }

    const matched = spokenCustomer ? matchClientLocally(clients, spokenCustomer) : null;
    const resolvedId = matched?.client?.id ?? (!spokenCustomer ? contextClient?.id ?? null : null);
    const candidateIds = matched?.candidates.map((c) => c.id) ?? [];

    return {
      intent: 'query_debt',
      queryScope: 'client',
      clientId: resolvedId,
      clientNameSpoken: spokenCustomer,
      items: [],
      candidateClientIds: resolvedId ? [] : candidateIds,
      clarificationQuestion:
        !resolvedId && candidateIds.length > 1
          ? `Tengo varios clientes parecidos a «${spokenCustomer}». ¿A quién te refieres?`
          : null,
      spokenSummary: '',
      confidence: resolvedId ? 'high' : 'medium',
    };
  }

  if (action === 'credit' || action === 'payment') {
    let resolvedClientId: string | null = null;
    let candidateIds: string[] = [];
    let clarificationQuestion: string | null = null;

    if (spokenCustomer) {
      const matched = matchClientLocally(clients, spokenCustomer);
      if (matched.client) {
        resolvedClientId = matched.client.id;
      } else if (matched.candidates.length > 1) {
        candidateIds = matched.candidates.map((c) => c.id);
        clarificationQuestion = `Encontré varios clientes parecidos a «${spokenCustomer}». ¿Con quién lo registro?`;
      } else {
        clarificationQuestion = `No encontré a «${spokenCustomer}» en tus clientes. ¿Con quién lo anoto?`;
      }
    } else if (contextClient) {
      resolvedClientId = contextClient.id;
    }

    return {
      intent: action === 'credit' ? 'register_credit' : 'register_payment',
      clientId: resolvedClientId,
      clientNameSpoken: spokenCustomer,
      amountCents,
      items,
      candidateClientIds: candidateIds,
      clarificationQuestion,
      spokenSummary: '',
      confidence: resolvedClientId && amountCents ? 'high' : 'medium',
    };
  }

  // clarify fallback
  const fuzzy = spokenCustomer ? matchClientLocally(clients, spokenCustomer) : null;
  return {
    intent: 'needs_clarification',
    clientId: fuzzy?.client?.id ?? contextClient?.id ?? null,
    clientNameSpoken: spokenCustomer,
    amountCents,
    items,
    candidateClientIds: fuzzy?.candidates.map((c) => c.id) ?? [],
    clarificationQuestion: 'No entendí con claridad el comando. ¿Puedes repetirlo o elegir un cliente?',
    spokenSummary: '',
    confidence: 'low',
  };
}
