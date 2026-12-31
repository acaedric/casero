import type { AppView, Client, VoiceCommand } from '../types/domain';
import { normalizeSearch } from '../utils/format';

export type LocalFastPathResult =
  | { kind: 'ui_action'; action: 'cancel' | 'back' | 'undo' }
  | { kind: 'command'; command: VoiceCommand };

export interface ClientMatchResult {
  client: Client | null;
  candidates: Client[];
}

const STOP_WORDS = new Set([
  'a', 'al', 'el', 'la', 'los', 'las', 'de', 'del', 'en', 'un', 'una', 'unos', 'unas',
  'que', 'con', 'por', 'para', 'su', 'sus', 'mi', 'le', 'lo', 'se', 'y', 'o',
  'senor', 'senora', 'sr', 'sra', 'don', 'dona', 'cliente', 'casero', 'casera',
]);

const WORD_NUMBERS: Record<string, number> = {
  cero: 0,
  un: 1,
  uno: 1,
  una: 1,
  dos: 2,
  tres: 3,
  cuatro: 4,
  cinco: 5,
  seis: 6,
  siete: 7,
  ocho: 8,
  nueve: 9,
  diez: 10,
  once: 11,
  doce: 12,
  trece: 13,
  catorce: 14,
  quince: 15,
  dieciseis: 16,
  diecisiete: 17,
  dieciocho: 18,
  diecinueve: 19,
  veinte: 20,
  veintiuno: 21,
  veintidos: 22,
  veintitres: 23,
  veinticuatro: 24,
  veinticinco: 25,
  treinta: 30,
  cuarenta: 40,
  cincuenta: 50,
  sesenta: 60,
  setenta: 70,
  ochenta: 80,
  noventa: 90,
  cien: 100,
};

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

function tokenize(text: string): string[] {
  return normalizeSearch(text)
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 0);
}

function meaningfulTokens(text: string): string[] {
  return tokenize(text).filter((t) => !STOP_WORDS.has(t));
}

/**
 * Resolves a spoken client reference (name, nickname, or contextual clue)
 * locally in the browser using normalized + fuzzy matching.
 */
export function matchClientLocally(
  clients: Client[],
  rawQuery: string | null | undefined
): ClientMatchResult {
  if (!rawQuery || !rawQuery.trim() || clients.length === 0) {
    return { client: null, candidates: [] };
  }

  const queryNorm = normalizeSearch(rawQuery).replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  const queryTokens = meaningfulTokens(queryNorm);
  if (!queryNorm) {
    return { client: null, candidates: [] };
  }

  const scored: { client: Client; score: number }[] = [];

  for (const client of clients) {
    let bestScore = 0;
    const namesToCheck = [client.name, ...client.aliases]
      .map((n) => normalizeSearch(n).replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim())
      .filter(Boolean);

    for (const label of namesToCheck) {
      if (label === queryNorm) {
        bestScore = Math.max(bestScore, 100);
        continue;
      }

      const labelMeaningful = meaningfulTokens(label);
      const labelJoined = labelMeaningful.join(' ');
      const queryJoined = queryTokens.join(' ');

      if (labelJoined && queryJoined && labelJoined === queryJoined) {
        bestScore = Math.max(bestScore, 96);
        continue;
      }

      if (queryJoined.length >= 3 && (label.includes(queryJoined) || queryJoined.includes(label))) {
        bestScore = Math.max(bestScore, 88);
      }

      // Token-level exact / prefix / fuzzy match on name & aliases
      if (queryTokens.length > 0 && labelMeaningful.length > 0) {
        let matchedCount = 0;
        let fuzzySum = 0;
        for (const qt of queryTokens) {
          let tokenBest = 0;
          for (const lt of labelMeaningful) {
            if (lt === qt) {
              tokenBest = 1;
              break;
            }
            if (qt.length >= 3 && (lt.startsWith(qt) || qt.startsWith(lt))) {
              tokenBest = Math.max(tokenBest, 0.9);
            } else if (qt.length >= 4 && lt.length >= 4) {
              const dist = levenshtein(qt, lt);
              const maxAllowed = Math.max(qt.length, lt.length) >= 6 ? 2 : 1;
              if (dist <= maxAllowed) {
                tokenBest = Math.max(tokenBest, 0.8 - dist * 0.08);
              }
            }
          }
          if (tokenBest > 0) {
            matchedCount += 1;
            fuzzySum += tokenBest;
          }
        }
        if (matchedCount > 0) {
          const coverage = fuzzySum / queryTokens.length;
          bestScore = Math.max(bestScore, Math.round(coverage * 90));
        }
      }
    }

    // Contextual notes matching (e.g. "pasea 3 perros grandes", "tío del vecino")
    if (client.contextNotes && queryTokens.length > 0) {
      const noteTokens = meaningfulTokens(client.contextNotes);
      if (noteTokens.length > 0) {
        let noteHits = 0;
        for (const qt of queryTokens) {
          const hit = noteTokens.some((nt) => {
            if (nt === qt) return true;
            if (qt.length >= 4 && (nt.startsWith(qt) || qt.startsWith(nt))) return true;
            if (qt.length >= 5 && nt.length >= 5 && levenshtein(qt, nt) <= 1) return true;
            return false;
          });
          if (hit) noteHits += 1;
        }
        if (noteHits > 0) {
          const ratio = noteHits / queryTokens.length;
          // Higher confidence when >= 2 contextual tokens match or 1 very distinctive token matches
          const noteScore =
            noteHits >= 2
              ? Math.round(62 + ratio * 28)
              : queryTokens.length === 1 && queryTokens[0].length >= 4
                ? 76
                : Math.round(ratio * 72);
          bestScore = Math.max(bestScore, noteScore);
        }
      }
    }

    if (bestScore >= 55) {
      scored.push({ client, score: bestScore });
    }
  }

  if (scored.length === 0) {
    return { client: null, candidates: [] };
  }

  scored.sort((a, b) => b.score - a.score);
  const top = scored[0];
  const close = scored.filter((item) => top.score - item.score <= 10);

  if (close.length === 1 && top.score >= 70) {
    return { client: top.client, candidates: [top.client] };
  }

  return {
    client: null,
    candidates: close.slice(0, 5).map((item) => item.client),
  };
}

function stripWakeWord(raw: string): string {
  return raw
    .replace(/^\s*(?:oye\s+|hola\s+)?caser[oa]\b[,:.\s-]*/i, '')
    .trim();
}

function parseSpokenInteger(token: string): number | null {
  if (/^\d+$/.test(token)) return Number.parseInt(token, 10);
  if (token in WORD_NUMBERS) return WORD_NUMBERS[token];
  return null;
}

/**
 * Parses simple Peruvian Soles expressions into exact integer cents.
 * Supports: "3.50", "3,50", "5", "6 soles con cincuenta", "5 lucas", "2 lucas y media", "china", "50 céntimos".
 */
export function parsePeruvianAmountToCents(raw: string): number | null {
  const norm = normalizeSearch(raw)
    .replace(/s\/\s*/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!norm) return null;

  // "china" or "media" alone = S/ 0.50
  if (/^(?:una\s+)?china$/.test(norm) || /^cincuenta\s+centimos?$/.test(norm)) {
    return 50;
  }

  // Decimal format: "3.50", "3,5", "12.20"
  const decMatch = norm.match(/\b(\d+)[.,](\d{1,2})\b/);
  if (decMatch) {
    const whole = Number.parseInt(decMatch[1], 10);
    const frac = Number.parseInt((decMatch[2] + '00').slice(0, 2), 10);
    const cents = whole * 100 + frac;
    return cents > 0 && cents <= 100_000_000 ? cents : null;
  }

  // "X soles/lucas con/y cincuenta/media/20/..."
  const compoundMatch = norm.match(
    /\b([a-z0-9]+)\s*(?:soles?|lucas?)\s*(?:con\s+|y\s+)?(media|cincuenta|veinte|treinta|cuarenta|sesenta|setenta|ochenta|noventa|diez|\d{1,2})(?:\s+centimos?)?\b/
  );
  if (compoundMatch) {
    const whole = parseSpokenInteger(compoundMatch[1]);
    const fracToken = compoundMatch[2];
    const frac = fracToken === 'media' ? 50 : parseSpokenInteger(fracToken);
    if (whole !== null && frac !== null && frac < 100) {
      const cents = whole * 100 + frac;
      return cents > 0 && cents <= 100_000_000 ? cents : null;
    }
  }

  // "X con cincuenta" / "seis cincuenta"
  const implicitCompound = norm.match(
    /\b([a-z0-9]+)\s+(?:con\s+)?(cincuenta|veinte|treinta|cuarenta|sesenta|setenta|ochenta|noventa|diez)\b/
  );
  if (implicitCompound) {
    const whole = parseSpokenInteger(implicitCompound[1]);
    const frac = parseSpokenInteger(implicitCompound[2]);
    if (whole !== null && whole < 100 && frac !== null && frac < 100) {
      const cents = whole * 100 + frac;
      return cents > 0 && cents <= 100_000_000 ? cents : null;
    }
  }

  // "X centimos"
  const centsOnlyMatch = norm.match(/\b([a-z0-9]+)\s+centimos?\b/);
  if (centsOnlyMatch) {
    const val = parseSpokenInteger(centsOnlyMatch[1]);
    if (val !== null && val > 0 && val < 100) return val;
  }

  // Simple integer soles / lucas: "5", "5 soles", "cinco lucas"
  const simpleMatch = norm.match(/\b([a-z0-9]+)(?:\s*(?:soles?|lucas?))?\b/);
  if (simpleMatch) {
    const whole = parseSpokenInteger(simpleMatch[1]);
    if (whole !== null && whole > 0 && whole <= 1_000_000) {
      return whole * 100;
    }
  }

  return null;
}

const NAV_RULES: { view: AppView; pattern: RegExp }[] = [
  {
    view: 'clients',
    pattern:
      /^(?:(?:muestra|muestrame|abre|abreme|ir\s+a|ve\s+a|llevame\s+a|ver|lista\s+de)\s+)?(?:mis\s+|los\s+)?(?:clientes|caseros|deudores)$/,
  },
  {
    view: 'movements',
    pattern:
      /^(?:(?:muestra|muestrame|abre|abreme|ir\s+a|ve\s+a|llevame\s+a|ver)\s+)?(?:mis\s+|los\s+|el\s+)?(?:movimientos|fiados|historial|registros|cuaderno)$/,
  },
  {
    view: 'home',
    pattern:
      /^(?:(?:muestra|muestrame|abre|abreme|ir\s+a|ve\s+a|llevame\s+a|ver|vuelve\s+a)\s+)?(?:el\s+|al\s+)?(?:inicio|principal|voz|home|portada)$/,
  },
  {
    view: 'sellers',
    pattern:
      /^(?:(?:muestra|muestrame|abre|abreme|ir\s+a|ve\s+a|llevame\s+a|ver)\s+)?(?:mis\s+|los\s+|el\s+)?(?:vendedores|equipo|cajeros|ayudantes)$/,
  },
  {
    view: 'profile',
    pattern:
      /^(?:(?:muestra|muestrame|abre|abreme|ir\s+a|ve\s+a|llevame\s+a|ver)\s+)?(?:mi\s+|el\s+|la\s+)?(?:perfil|plan|configuracion|ajustes|cuenta|negocio)$/,
  },
];

/**
 * Evaluates a transcript locally in <1ms before making any network/AI request.
 * Handles navigation, UI actions, debt queries, and direct locked-client amounts.
 */
export function tryLocalFastPath(
  transcript: string,
  contextClient: Client | null,
  clients: Client[]
): LocalFastPathResult | null {
  const stripped = stripWakeWord(transcript);
  const norm = normalizeSearch(stripped)
    .replace(/[?!;:]/g, '')
    .replace(/(?<!\d)[.,]|[.,](?!\d)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!norm) return null;

  // 1. Direct UI actions (cancel / back / undo)
  if (/^(?:cancelar|cancela|cerrar|cierra|detener|deten|salir|nada|olvidalo)$/.test(norm)) {
    return { kind: 'ui_action', action: 'cancel' };
  }
  if (/^(?:volver|vuelve|atras|regresar|regresa)$/.test(norm)) {
    return { kind: 'ui_action', action: 'back' };
  }
  if (/^(?:deshacer|deshaz|anular\s+ultimo|revertir|borra\s+eso|anula\s+eso)$/.test(norm)) {
    return { kind: 'ui_action', action: 'undo' };
  }

  // 2. Navigation fast path
  for (const rule of NAV_RULES) {
    if (rule.pattern.test(norm)) {
      return {
        kind: 'command',
        command: {
          intent: 'navigate',
          targetView: rule.view,
          items: [],
          candidateClientIds: [],
          spokenSummary: '',
          confidence: 'high',
        },
      };
    }
  }

  // 3. Global debt queries (total & top debtor)
  if (
    /^(?:cuanto\s+me\s+deben(?:\s+en\s+total)?|total\s+de\s+(?:fiados|deudas)|cuanto\s+hay\s+por\s+cobrar|total\s+por\s+cobrar)$/.test(
      norm
    )
  ) {
    return {
      kind: 'command',
      command: {
        intent: 'query_debt',
        queryScope: 'total',
        items: [],
        candidateClientIds: [],
        spokenSummary: '',
        confidence: 'high',
      },
    };
  }

  if (
    /^(?:quien\s+(?:me\s+)?debe\s+mas|el\s+que\s+mas\s+debe|quien\s+tiene\s+mas\s+deuda)$/.test(norm)
  ) {
    return {
      kind: 'command',
      command: {
        intent: 'query_debt',
        queryScope: 'top_debtor',
        items: [],
        candidateClientIds: [],
        spokenSummary: '',
        confidence: 'high',
      },
    };
  }

  // 4. Single-client debt query ("cuánto debe Carmen", "saldo de Don Lucho", or locked client "cuánto debe")
  const clientDebtMatch = norm.match(
    /^(?:cuanto\s+(?:me\s+)?debe|su\s+cuenta\s+de|cuenta\s+de|saldo\s+de|deuda\s+de)(?:\s+(.+))?$/
  );
  if (clientDebtMatch) {
    const targetText = clientDebtMatch[1]?.trim();
    if (!targetText && contextClient) {
      return {
        kind: 'command',
        command: {
          intent: 'query_debt',
          queryScope: 'client',
          clientId: contextClient.id,
          items: [],
          candidateClientIds: [],
          spokenSummary: '',
          confidence: 'high',
        },
      };
    }
    if (targetText) {
      const matched = matchClientLocally(clients, targetText);
      if (matched.client) {
        return {
          kind: 'command',
          command: {
            intent: 'query_debt',
            queryScope: 'client',
            clientId: matched.client.id,
            clientNameSpoken: targetText,
            items: [],
            candidateClientIds: [],
            spokenSummary: '',
            confidence: 'high',
          },
        };
      }
      if (matched.candidates.length > 1) {
        return {
          kind: 'command',
          command: {
            intent: 'query_debt',
            queryScope: 'client',
            clientId: null,
            clientNameSpoken: targetText,
            items: [],
            candidateClientIds: matched.candidates.map((c) => c.id),
            clarificationQuestion: `Encontré varios clientes parecidos a «${targetText}». ¿A quién te refieres?`,
            spokenSummary: '',
            confidence: 'medium',
          },
        };
      }
    }
  }

  // 5. Direct locked-client credit/payment (e.g. long-press on Carmen -> "Fía 3.50" or "Pagó 5 soles")
  if (contextClient) {
    const creditDirect = norm.match(
      /^(?:fia|fiale|fiar|anota|anotale|apunta|apuntale|carga|cargale|ponle)(?:\s+(.+))$/
    );
    const paymentDirect = norm.match(
      /^(?:pago|paga|abono|abona|cancelo|cancela|dejo\s+a\s+cuenta|me\s+dio)(?:\s+(.+))$/
    );

    const match = creditDirect ?? paymentDirect;
    if (match) {
      const rest = match[1].trim();
      // Only fast-path when `rest` is a pure amount (no product descriptions like "de leche" or "productos")
      const looksLikePureAmount =
        /^(?:s\/?\s*)?(?:una\s+china|china|(?:\d+(?:[.,]\d{1,2})?|[a-z]+)(?:\s*(?:soles?|lucas?|centimos?))?(?:\s*(?:con|y)?\s*(?:media|cincuenta|veinte|treinta|cuarenta|sesenta|setenta|ochenta|noventa|diez|\d{1,2})(?:\s+centimos?)?)?)$/.test(
          rest
        );

      if (looksLikePureAmount) {
        const cents = parsePeruvianAmountToCents(rest);
        if (cents !== null) {
          return {
            kind: 'command',
            command: {
              intent: creditDirect ? 'register_credit' : 'register_payment',
              clientId: contextClient.id,
              amountCents: cents,
              items: [],
              candidateClientIds: [],
              spokenSummary: '',
              confidence: 'high',
            },
          };
        }
      }
    }
  }

  return null;
}
