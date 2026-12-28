import { z } from 'zod';
import type { VoiceCommand, VoiceContextPayload } from '../types/domain';

const VoiceCommandSchema = z.object({
  intent: z.enum([
    'register_credit',
    'register_payment',
    'query_debt',
    'navigate',
    'needs_clarification',
  ]),
  clientId: z.string().nullable().optional(),
  clientNameSpoken: z.string().nullable().optional(),
  amountCents: z.number().int().positive().nullable().optional(),
  items: z
    .array(
      z.object({
        name: z.string(),
        quantity: z.number().positive(),
      })
    )
    .default([]),
  targetView: z.enum(['home', 'clients', 'movements', 'sellers', 'profile']).nullable().optional(),
  queryScope: z.enum(['client', 'top_debtor', 'total']).nullable().optional(),
  candidateClientIds: z.array(z.string()).default([]),
  clarificationQuestion: z.string().nullable().optional(),
  spokenSummary: z.string().default(''),
  confidence: z.enum(['high', 'medium', 'low']).default('medium'),
});

export class VoiceInterpretError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'VoiceInterpretError';
    this.code = code;
  }
}

/**
 * Decoupled client service that calls the server-side Gemini interpreter route.
 * Never holds or sends API keys from the browser.
 */
export async function interpretVoiceCommand(
  payload: VoiceContextPayload
): Promise<VoiceCommand> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new VoiceInterpretError(
      'OFFLINE',
      'Estás sin conexión a internet. Puedes registrar el movimiento de forma manual y se guardará en este dispositivo.'
    );
  }

  let response: Response;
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

  const data = (await response.json().catch(() => null)) as
    | { command?: unknown; error?: string; message?: string }
    | null;

  if (!response.ok) {
    throw new VoiceInterpretError(
      data?.error ?? 'HTTP_ERROR',
      data?.message ?? 'No se pudo interpretar el comando de voz. Intenta nuevamente.'
    );
  }

  const parsed = VoiceCommandSchema.safeParse(data?.command);
  if (!parsed.success) {
    throw new VoiceInterpretError(
      'VALIDATION_ERROR',
      'La respuesta recibida no fue válida. Intenta repetir el comando o usa el registro manual.'
    );
  }

  return parsed.data;
}
