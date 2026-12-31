import 'dotenv/config';
import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { WAKE_WORD_DISPLAY } from './src/config/voiceAgent';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const InterpretRequestSchema = z.object({
  transcript: z.string().min(1).max(400),
  hasActiveClient: z.boolean().optional().default(false),
});

const CompactItemSchema = z.object({
  name: z.string().min(1).max(100),
  quantity: z.number().finite().positive().max(9999).default(1),
});

const CompactVoiceResponseSchema = z.object({
  action: z.enum(['credit', 'payment', 'query_debt', 'navigate', 'clarify']),
  screen: z.enum(['home', 'clients', 'movements', 'sellers', 'profile']).nullable().optional(),
  customer: z.string().max(120).nullable().optional(),
  items: z.array(CompactItemSchema).max(20).optional().default([]),
  amount: z.number().finite().positive().max(1_000_000).nullable().optional(),
});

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

function safeCompareSecret(provided: string, expected: string): boolean {
  const hashA = crypto.createHash('sha256').update(provided, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(expected, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/auth/seed-status', (_req, res) => {
    res.json({
      hasServerSeedPassword: Boolean(
        process.env.ADMIN_SEED_PASSWORD && process.env.ADMIN_SEED_PASSWORD.length > 0
      ),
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
        message:
          'El intérprete de voz no está disponible porque falta configurar la clave en el servidor. Usa el registro manual.',
      });
      return;
    }

    const { transcript, hasActiveClient } = parsed.data;
    const compactInput = hasActiveClient ? `[cliente_fijado] ${transcript}` : transcript;
    const timerLabel = `${WAKE_WORD_DISPLAY}:server-gemini:${Date.now()}`;
    console.time(timerLabel);

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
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

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({
          error: 'EMPTY_MODEL_RESPONSE',
          message:
            'El intérprete no devolvió una respuesta. Intenta nuevamente o usa el registro manual.',
        });
        return;
      }

      let rawJson: unknown;
      try {
        rawJson = JSON.parse(rawText);
      } catch {
        res.status(502).json({
          error: 'MALFORMED_MODEL_JSON',
          message:
            'La respuesta del intérprete no tuvo el formato esperado. Intenta repetir el comando.',
        });
        return;
      }

      const validated = CompactVoiceResponseSchema.safeParse(rawJson);
      if (!validated.success) {
        res.status(502).json({
          error: 'INVALID_COMMAND_SCHEMA',
          message:
            'No se pudo interpretar con seguridad el comando. Intenta de nuevo o regístralo manualmente.',
        });
        return;
      }

      res.json({ result: validated.data });
    } catch (err: unknown) {
      const status =
        typeof err === 'object' &&
        err !== null &&
        'status' in err &&
        typeof (err as { status: unknown }).status === 'number'
          ? (err as { status: number }).status
          : 500;

      if (status === 402) {
        res.status(402).json({
          error: 'BILLING_REQUIRED',
          message:
            'Se agotaron los créditos de tu clave de API en AI Studio. Revisa tu facturación o usa el registro manual.',
        });
        return;
      }

      if (status === 429) {
        res.status(429).json({
          error: 'RATE_LIMITED',
          message:
            'Se alcanzó el límite temporal de consultas de voz. Espera unos segundos o registra manualmente.',
        });
        return;
      }

      if (status === 401 || status === 403) {
        res.status(502).json({
          error: 'UPSTREAM_AUTH_ERROR',
          message:
            'No se pudo autenticar el servicio de voz inteligente. Puedes continuar con el registro manual.',
        });
        return;
      }

      console.error('Voice interpret error:', err);
      res.status(502).json({
        error: 'INTERPRET_FAILED',
        message: 'Hubo un problema al interpretar tu voz. Reintenta o usa el registro manual.',
      });
    } finally {
      console.timeEnd(timerLabel);
    }
  });

  const httpServer = http.createServer(app);

  app.get('/', (_req, res) => {
    res.redirect('/casero/');
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use('/casero', express.static(distPath));
    app.get('/casero/*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`${WAKE_WORD_DISPLAY} server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
