/**
 * Centralized voice agent identity, wake word aliases, and robust detection/stripping helpers.
 * All UI copy, wake-word detection, local fast-path, and server prompts read from this module.
 */

export const WAKE_WORD_DISPLAY = 'Kipu';

export const WAKE_WORD_ALIASES = [
  'kipu',
  'quipu',
  'kipo',
  'quipo',
  'kipú',
  'quipú',
  'ki pu',
  'qui pu',
  'keep u',
] as const;

export const WAKE_WORD_GREETINGS = ['oye', 'hola', 'hey'] as const;

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Normalizes text for wake-word matching: lowercase, strips diacritics/tildes,
 * replaces punctuation with spaces, and collapses whitespace.
 */
export function normalizeForWakeWord(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const NORMALIZED_ALIASES: string[] = Array.from(
  new Set(WAKE_WORD_ALIASES.map((alias) => normalizeForWakeWord(alias)).filter(Boolean))
).sort((a, b) => b.length - a.length);

const NORMALIZED_GREETINGS: string[] = Array.from(
  new Set(WAKE_WORD_GREETINGS.map((g) => normalizeForWakeWord(g)).filter(Boolean))
).sort((a, b) => b.length - a.length);

// Strict word-boundary (\b) matcher over normalized ASCII text (prevents "equipo" / "tipo" false positives)
const NORMALIZED_GREETING_GROUP = NORMALIZED_GREETINGS.map(escapeRegex).join('|');
const NORMALIZED_ALIAS_GROUP = NORMALIZED_ALIASES.map((a) =>
  escapeRegex(a).replace(/\s+/g, '\\s+')
).join('|');

export const WAKE_WORD_REGEX = new RegExp(
  `\\b(?:(?:${NORMALIZED_GREETING_GROUP})\\s+)?(?:${NORMALIZED_ALIAS_GROUP})\\b`,
  'i'
);

/**
 * Builds an accent-tolerant regex fragment from a normalized ASCII token so we can strip
 * the wake word directly from raw transcripts while preserving decimals (e.g. "3.50") and accents.
 */
function accentTolerantPattern(normalizedToken: string): string {
  const vowelMap: Record<string, string> = {
    a: '[aáàäâ]',
    e: '[eéèëê]',
    i: '[iíìïî]',
    o: '[oóòöô]',
    u: '[uúùüû]',
  };
  return normalizedToken
    .split(/\s+/)
    .map((word) =>
      word
        .split('')
        .map((ch) => vowelMap[ch] ?? escapeRegex(ch))
        .join('')
    )
    .join('[\\s,.:;¡!¿?-]+');
}

const RAW_GREETING_GROUP = NORMALIZED_GREETINGS.map(accentTolerantPattern).join('|');
const RAW_ALIAS_GROUP = NORMALIZED_ALIASES.map(accentTolerantPattern).join('|');

// Unicode-safe letter/digit boundary lookarounds so "equipo" or "tipo" never match, while "Kipú" does
const WORD_START_BOUNDARY = '(?<![a-zA-Z0-9\\u00C0-\\u024F])';
const WORD_END_BOUNDARY = '(?![a-zA-Z0-9\\u00C0-\\u024F])';

const RAW_WAKE_ANYWHERE_REGEX = new RegExp(
  `${WORD_START_BOUNDARY}(?:(?:${RAW_GREETING_GROUP})[\\s,.:;¡!¿?-]+)?(?:${RAW_ALIAS_GROUP})${WORD_END_BOUNDARY}[\\s,.:;¡!¿?-]*`,
  'i'
);

const RAW_LEADING_WAKE_REGEX = new RegExp(
  `^[\\s¡¿"'«(-]*(?:(?:${RAW_GREETING_GROUP})[\\s,.:;¡!¿?-]+)?(?:${RAW_ALIAS_GROUP})${WORD_END_BOUNDARY}[\\s,.:;¡!¿?-]*`,
  'i'
);

export interface WakeWordDetectionResult {
  matched: boolean;
  matchedPhrase: string | null;
  normalized: string;
  /** The real instruction after removing optional greeting + wake word. Empty if only wake word was spoken. */
  command: string;
}

/**
 * Detects whether a raw transcript contains the wake word (with optional greeting),
 * and extracts the real command after the wake word while preserving decimals and accents.
 */
export function detectWakeWord(rawTranscript: string): WakeWordDetectionResult {
  const normalized = normalizeForWakeWord(rawTranscript);
  const normMatch = WAKE_WORD_REGEX.exec(normalized);

  if (!normMatch) {
    return {
      matched: false,
      matchedPhrase: null,
      normalized,
      command: rawTranscript.trim(),
    };
  }

  const rawMatch = RAW_WAKE_ANYWHERE_REGEX.exec(rawTranscript);
  let command = '';
  if (rawMatch && rawMatch.index !== undefined) {
    command = rawTranscript
      .slice(rawMatch.index + rawMatch[0].length)
      .replace(/^[\s,.:;¡!¿?-]+/, '')
      .trim();
  } else {
    command = normalized
      .slice(normMatch.index + normMatch[0].length)
      .trim();
  }

  return {
    matched: true,
    matchedPhrase: normMatch[0],
    normalized,
    command,
  };
}

/**
 * Strips an optional greeting + wake word from the start of a transcript/command
 * before passing it to the local fast path or Gemini API.
 */
export function stripLeadingWakeWord(rawTranscript: string): string {
  const trimmed = rawTranscript.trim();
  if (!trimmed) return '';
  const stripped = trimmed.replace(RAW_LEADING_WAKE_REGEX, '').trim();
  return stripped;
}
