import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const ClientSummarySchema = z.object({
  id: z.string().min(1).max(100),
  name: z.string().min(1).max(120),
  aliases: z.array(z.string().max(80)).max(15).default([]),
  contextNotes: z.string().max(240).default(''),
});

const InterpretRequestSchema = z.object({
  transcript: z.string().min(1).max(600),
  currentView: z.enum(['home', 'clients', 'movements', 'sellers', 'profile']),
  activeClientId: z.string().max(100).nullable().optional(),
  activeSellerId: z.string().max(100).nullable().optional(),
  clients: z.array(ClientSummarySchema).max(200).default([]),
  sellerGlossary: z.array(z.string().max(120)).max(30).default([]),
});

const VoiceCommandItemSchema = z.object({
  name: z.string().min(1).max(120),
  quantity: z.number().finite().positive().max(9999).default(1),
});

const VoiceCommandResponseSchema = z.object({
  intent: z.enum([
    'register_credit',
    'register_payment',
    'query_debt',
    'navigate',
    'needs_clarification',
  ]),
  clientId: z.string().nullable().optional(),
  clientNameSpoken: z.string().nullable().optional(),
  amountCents: z.number().int().positive().max(100_000_000).nullable().optional(),
  items: z.array(VoiceCommandItemSchema).max(30).optional().default([]),
  targetView: z.enum(['home', 'clients', 'movements', 'sellers', 'profile']).nullable().optional(),
  queryScope: z.enum(['client', 'top_debtor', 'total']).nullable().optional(),
  candidateClientIds: z.array(z.string()).max(6).optional().default([]),
  clarificationQuestion: z.string().max(240).nullable().optional(),
  spokenSummary: z.string().max(240).optional().default(''),
  confidence: z.enum(['high', 'medium', 'low']).optional().default('medium'),
});

const CASERO_SYSTEM_INSTRUCTION = `Eres "Casero", un intérprete rápido y preciso de comandos de voz en español peruano para el cuaderno de fiados de una bodega o puesto de mercado en Perú. La moneda es el sol peruano (S/).

REGLAS ESTRICTAS:
1. Devuelve ÚNICAMENTE JSON válido según el esquema indicado.
2. NUNCA calcules, sumes ni sobrescribas saldos de clientes. Solo extrae la intención, el cliente (si aplica), el monto exacto en CÉNTIMOS enteros positivos (amountCents) y los productos (items).
3. Conversión de montos a céntimos enteros:
   - "6 soles con cincuenta" / "seis cincuenta" / "6.50" / "6,50" -> 650
   - "3.50" / "tres soles cincuenta" -> 350
   - "2 soles" / "dos lucas" -> 200
   - "cincuenta céntimos" / "china" -> 50
   - "un sol veinte" -> 120
   - "diez lucas" -> 1000
   Si mencionan precios por unidad sin total claro, o no hay monto en un fiado/pago, devuelve intent "needs_clarification" con una pregunta breve pidiendo el monto. NO inventes montos.
4. Resolución de cliente:
   - Si activeClientId está presente (el vendedor mantuvo pulsada la tarjeta de ese cliente), usa ese clientId por defecto, a menos que el vendedor nombre explícitamente a otro cliente diferente.
   - Busca coincidencias en la lista "clients" usando name, aliases y contextNotes (ej. "al que pasea 3 perros grandes", "al tío del vecino", "la señora de la esquina").
   - Si NO existe ningún cliente que coincida, NO inventes un clientId. Devuelve intent "needs_clarification", incluye clientNameSpoken y pregunta brevemente si desea elegir otro cliente o crearlo.
   - Si hay 2 o más clientes igualmente ambiguos, devuelve intent "needs_clarification" con candidateClientIds y una pregunta corta.
5. Intenciones:
   - "register_credit": fiar, anotar en cuenta, apuntar, dejar debiendo, "fía", "apunta", "anota".
   - "register_payment": pagar, abonar, cancelar, dejar a cuenta, "pagó", "abonó", "canceló", "me dio".
   - "query_debt": consultar deuda. Usa queryScope: "client" (para un cliente específico), "top_debtor" ("quién debe más", "el que más debe"), o "total" ("cuánto me deben en total", "total de fiados").
   - "navigate": cambiar de vista. Mapea a: "home" (inicio, voz, principal), "clients" (clientes, caseros, lista), "movements" (movimientos, historial, hoy, registros), "sellers" (vendedores, equipo, cajeros), "profile" (perfil, plan, configuración, ajustes).
   - "needs_clarification": falta monto, falta cliente, ambigüedad, ruido incomprensible o comando fuera de alcance.
6. Ignora la palabra de activación "Casero" al inicio o medio de la frase.
7. Usa sellerGlossary (si existe) para reconocer modismos o nombres frecuentes de productos de ese vendedor.
8. Sé conciso en spokenSummary y clarificationQuestion, con tono amable y directo peruano.`;

const RESPONSE_JSON_SCHEMA = {
  type: 'object',
  properties: {
    intent: {
      type: 'string',
      enum: ['register_credit', 'register_payment', 'query_debt', 'navigate', 'needs_clarification'],
    },
    clientId: { type: 'string', nullable: true },
    clientNameSpoken: { type: 'string', nullable: true },
    amountCents: { type: 'integer', nullable: true },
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
    targetView: {
      type: 'string',
      enum: ['home', 'clients', 'movements', 'sellers', 'profile'],
      nullable: true,
    },
    queryScope: {
      type: 'string',
      enum: ['client', 'top_debtor', 'total'],
      nullable: true,
    },
    candidateClientIds: {
      type: 'array',
      items: { type: 'string' },
    },
    clarificationQuestion: { type: 'string', nullable: true },
    spokenSummary: { type: 'string' },
    confidence: {
      type: 'string',
      enum: ['high', 'medium', 'low'],
    },
  },
  required: ['intent', 'items', 'candidateClientIds', 'spokenSummary', 'confidence'],
};

function safeCompareSecret(provided: string, expected: string): boolean {
  const hashA = crypto.createHash('sha256').update(provided, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(expected, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/auth/seed-status', (_req, res) => {
    res.json({
      hasServerSeedPassword: Boolean(process.env.ADMIN_SEED_PASSWORD && process.env.ADMIN_SEED_PASSWORD.length > 0),
    });
  });

  app.post('/api/auth/verify-seed', (req, res) => {
    const schema = z.object({ password: z.string().min(1).max(200) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ valid: false, message: 'Contraseña inválida.' });
      return;
    }

    const configured = process.env.ADMIN_SEED_PASSWORD;
    if (!configured) {
      res.status(404).json({
        valid: false,
        message: 'No hay clave semilla configurada en el servidor.',
      });
      return;
    }

    const valid = safeCompareSecret(parsed.data.password, configured);
    res.json({ valid });
  });

  app.post('/api/voice/interpret', async (req, res) => {
    const parsed = InterpretRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'INVALID_REQUEST',
        message: 'No se pudo validar el comando enviado.',
      });
      return;
    }

    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'GEMINI_API_KEY_MISSING',
        message: 'El intérprete de voz no está disponible porque falta configurar la clave en el servidor. Usa el registro manual.',
      });
      return;
    }

    const { transcript, currentView, activeClientId, activeSellerId, clients, sellerGlossary } = parsed.data;
    const contextPayload = {
      transcript,
      currentView,
      activeClientId: activeClientId ?? null,
      activeSellerId: activeSellerId ?? null,
      sellerGlossary,
      clients,
    };

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: CASERO_SYSTEM_INSTRUCTION,
        input: JSON.stringify(contextPayload),
        store: false,
        generation_config: {
          thinking_level: 'minimal',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: RESPONSE_JSON_SCHEMA,
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({
          error: 'EMPTY_MODEL_RESPONSE',
          message: 'El intérprete no devolvió una respuesta. Intenta nuevamente o usa el registro manual.',
        });
        return;
      }

      let rawJson: unknown;
      try {
        rawJson = JSON.parse(rawText);
      } catch {
        res.status(502).json({
          error: 'MALFORMED_MODEL_JSON',
          message: 'La respuesta del intérprete no tuvo el formato esperado. Intenta repetir el comando.',
        });
        return;
      }

      const validated = VoiceCommandResponseSchema.safeParse(rawJson);
      if (!validated.success) {
        res.status(502).json({
          error: 'INVALID_COMMAND_SCHEMA',
          message: 'No se pudo interpretar con seguridad el comando. Intenta de nuevo o regístralo manualmente.',
        });
        return;
      }

      const command = validated.data;
      const validClientIds = new Set(clients.map((c) => c.id));
      if (command.clientId && !validClientIds.has(command.clientId)) {
        command.clientId = null;
        if (command.intent === 'register_credit' || command.intent === 'register_payment') {
          command.intent = 'needs_clarification';
          command.clarificationQuestion = 'No encontré a ese cliente en tu lista. ¿Con quién lo anoto?';
        }
      }
      command.candidateClientIds = (command.candidateClientIds ?? []).filter((id) => validClientIds.has(id));

      res.json({ command });
    } catch (err: unknown) {
      const status =
        typeof err === 'object' && err !== null && 'status' in err && typeof (err as { status: unknown }).status === 'number'
          ? (err as { status: number }).status
          : 500;

      if (status === 429) {
        res.status(429).json({
          error: 'RATE_LIMITED',
          message: 'Se alcanzó el límite temporal de consultas de voz. Espera unos segundos o registra manualmente.',
        });
        return;
      }

      if (status === 401 || status === 403) {
        res.status(502).json({
          error: 'UPSTREAM_AUTH_ERROR',
          message: 'No se pudo autenticar el servicio de voz inteligente. Puedes continuar con el registro manual.',
        });
        return;
      }

      console.error('Voice interpret error:', err);
      res.status(502).json({
        error: 'INTERPRET_FAILED',
        message: 'Hubo un problema al interpretar tu voz. Reintenta o usa el registro manual.',
      });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Casero server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
