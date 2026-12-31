import { z } from 'zod';
import { WAKE_WORD_DISPLAY } from '../config/voiceAgent';
import type { Client, VoiceCommand, VoiceContextPayload } from '../types/domain';
import { matchClientLocally } from './localVoiceFastPath';

const GEMINI_VOICE_MODEL = 'gemini-3.5-flash-lite';

const MINIMAL_SYSTEM_INSTRUCTION = `Eres ${WAKE_WORD_DISPLAY}, extractor JSON para bodega en Perú (S/). Ignora "${WAKE_WORD_DISPLAY}" y saludos previos. Nunca calcules saldos.
action: credit (fiar/anotar/apuntar), payment (pagó/abonó/canceló), query_debt (cuánto debe/quién debe más/total), navigate (abrir vista), clarify (ruido o falta dato).
screen: home|clients|movements|sellers|profile|null.
customer: nombre/apodo/descripción del cliente tal como se dijo, "top_debtor" (quién debe más), "total" (cuánto me deben en total), o null.
amount: número en soles (luca=1, china/media=0.5, "6 soles con cincuenta"=6.5), o null si no se menciona.
items: [{name, quantity}] solo si se mencionan productos.`;

const MINIMAL_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    action: {
      type: 'string',
      enum: ['credit', 'payment', 'query_debt', 'navigate', 'clarify'],
    },
    screen: {
      type: 'string',
      enum: ['home', 'clients', 'movements', 'sellers', 'profile'],
      nullable: true,
    },
    customer: { type: 'string', nullable: true },
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          quantity: { type: 'number' },
        },
        required: ['name', 'quantity'],
      },
    },
    amount: { type: 'number', nullable: true },
  },
  required: ['action', 'items'],
};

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

type GenAIModule = typeof import('@google/genai');
let cachedClient: {
  apiKey: string;
  ai: InstanceType<GenAIModule['GoogleGenAI']>;
} | null = null;

function getGeminiApiKey(): string {
  return (import.meta.env.VITE_GEMINI_API_KEY ?? '').trim();
}

export function isGeminiVoiceConfigured(): boolean {
  return getGeminiApiKey().length > 0;
}

async function getGeminiClient(apiKey: string) {
  if (cachedClient && cachedClient.apiKey === apiKey) {
    return cachedClient.ai;
  }
  const { GoogleGenAI } = await import('@google/genai');
  const ai = new GoogleGenAI({ apiKey });
  cachedClient = { apiKey, ai };
  return ai;
}

function extractHttpStatus(err: unknown): number | null {
  if (typeof err === 'object' && err !== null) {
    if ('status' in err && typeof (err as { status: unknown }).status === 'number') {
      return (err as { status: number }).status;
    }
    if ('statusCode' in err && typeof (err as { statusCode: unknown }).statusCode === 'number') {
      return (err as { statusCode: number }).statusCode;
    }
  }
  return null;
}

/**
 * Calls Gemini directly from the browser using VITE_GEMINI_API_KEY with ONLY the compact transcript
 * (no client list), then resolves exact/fuzzy client matches locally in the browser.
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

  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new VoiceInterpretError(
      'GEMINI_API_KEY_MISSING',
      'Falta configurar VITE_GEMINI_API_KEY para interpretar comandos complejos por voz. Los comandos rápidos de navegación y el registro manual siguen funcionando.'
    );
  }

  const compactInput = payload.hasActiveClient
    ? `[cliente_fijado] ${payload.transcript}`
    : payload.transcript;

  console.time(GEMINI_API_TIMER_LABEL);
  let rawText: string | undefined;
  try {
    const ai = await getGeminiClient(apiKey);
    const interaction = await ai.interactions.create({
      model: GEMINI_VOICE_MODEL,
      system_instruction: MINIMAL_SYSTEM_INSTRUCTION,
      input: compactInput,
      store: false,
      generation_config: {
        thinking_level: 'minimal',
        temperature: 0,
        max_output_tokens: 150,
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: MINIMAL_RESPONSE_SCHEMA,
      },
    });
    rawText = interaction.output_text?.trim();
  } catch (err: unknown) {
    console.error(`[${WAKE_WORD_DISPLAY}] Gemini error:`, err);
    const status = extractHttpStatus(err);
    const errMsg = err instanceof Error ? err.message : '';

    if (status === 400 || status === 401 || status === 403 || /API_KEY_INVALID|API key not valid|PERMISSION_DENIED/i.test(errMsg)) {
      throw new VoiceInterpretError(
        'API_KEY_INVALID',
        'La clave VITE_GEMINI_API_KEY no es válida o no tiene permisos. Verifica la configuración del despliegue o usa el registro manual.'
      );
    }

    if (status === 402) {
      throw new VoiceInterpretError(
        'BILLING_REQUIRED',
        'Se agotaron los créditos de tu clave de Gemini. Revisa tu facturación o usa el registro manual.'
      );
    }

    if (status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(errMsg)) {
      throw new VoiceInterpretError(
        'RATE_LIMITED',
        'Se alcanzó el límite temporal de consultas a Gemini. Espera unos segundos o registra el movimiento manualmente.'
      );
    }

    if (status === 404 || /NOT_FOUND/i.test(errMsg)) {
      throw new VoiceInterpretError(
        'MODEL_NOT_FOUND',
        `El modelo de voz (${GEMINI_VOICE_MODEL}) no está disponible para esta clave de API. Usa el registro manual.`
      );
    }

    if (err instanceof TypeError || /Failed to fetch|NetworkError/i.test(errMsg)) {
      throw new VoiceInterpretError(
        'NETWORK_ERROR',
        'No se pudo conectar con Gemini. Revisa tu conexión a internet o usa el registro manual.'
      );
    }

    throw new VoiceInterpretError(
      'INTERPRET_FAILED',
      'Hubo un problema al interpretar tu voz con Gemini. Intenta nuevamente o usa el registro manual.'
    );
  } finally {
    console.timeEnd(GEMINI_API_TIMER_LABEL);
  }

  if (!rawText) {
    throw new VoiceInterpretError(
      'EMPTY_MODEL_RESPONSE',
      'El intérprete no devolvió una respuesta. Intenta nuevamente o usa el registro manual.'
    );
  }

  let rawJson: unknown;
  try {
    rawJson = JSON.parse(rawText);
  } catch {
    throw new VoiceInterpretError(
      'MALFORMED_MODEL_JSON',
      'La respuesta del intérprete no tuvo el formato esperado. Intenta repetir el comando.'
    );
  }

  const parsed = CompactResultSchema.safeParse(rawJson);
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
