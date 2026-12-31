import { useCallback, useEffect, useRef, useState } from 'react';
import {
  WAKE_WORD_DISPLAY,
  detectWakeWord,
  stripLeadingWakeWord,
} from '../config/voiceAgent';
import type { Client } from '../types/domain';
import { playListenStartFeedback } from '../utils/audio';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
  message?: string;
}

interface SpeechRecognitionLike extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onspeechstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const TRANSCRIPTION_TIMER_LABEL = `${WAKE_WORD_DISPLAY}:transcripcion`;

interface UseVoiceEngineOptions {
  soundEnabled: boolean;
  hapticsEnabled: boolean;
  onTranscriptReady: (transcript: string, contextClient: Client | null) => void;
  onWakeLockChange?: (shouldLock: boolean) => void;
}

export function useVoiceEngine({
  soundEnabled,
  hapticsEnabled,
  onTranscriptReady,
  onWakeLockChange,
}: UseVoiceEngineOptions) {
  const isSupported = Boolean(getSpeechRecognitionCtor());
  const [isListening, setIsListening] = useState(false);
  const [isActiveMode, setIsActiveMode] = useState(false);
  const [isWakeArmed, setIsWakeArmed] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [micError, setMicError] = useState<string | null>(null);
  const [contextClient, setContextClient] = useState<Client | null>(null);
  const [noiseFilterReady, setNoiseFilterReady] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const activeModeRef = useRef(false);
  const directModeRef = useRef(false);
  const wakeArmedRef = useRef(false);
  const wakeTimerRef = useRef<number | null>(null);
  const contextClientRef = useRef<Client | null>(null);
  const onTranscriptRef = useRef(onTranscriptReady);
  const soundRef = useRef(soundEnabled);
  const hapticsRef = useRef(hapticsEnabled);
  const restartTimeoutRef = useRef<number | null>(null);
  const noiseFilterReadyRef = useRef(false);
  const transcriptionTimerActiveRef = useRef(false);

  onTranscriptRef.current = onTranscriptReady;
  soundRef.current = soundEnabled;
  hapticsRef.current = hapticsEnabled;

  const startTranscriptionTimer = useCallback(() => {
    if (transcriptionTimerActiveRef.current) {
      console.timeEnd(TRANSCRIPTION_TIMER_LABEL);
    }
    transcriptionTimerActiveRef.current = true;
    console.time(TRANSCRIPTION_TIMER_LABEL);
  }, []);

  const endTranscriptionTimer = useCallback(() => {
    if (transcriptionTimerActiveRef.current) {
      transcriptionTimerActiveRef.current = false;
      console.timeEnd(TRANSCRIPTION_TIMER_LABEL);
    }
  }, []);

  const clearWakeTimer = useCallback(() => {
    if (wakeTimerRef.current !== null) {
      window.clearTimeout(wakeTimerRef.current);
      wakeTimerRef.current = null;
    }
  }, []);

  const clearRestartTimer = useCallback(() => {
    if (restartTimeoutRef.current !== null) {
      window.clearTimeout(restartTimeoutRef.current);
      restartTimeoutRef.current = null;
    }
  }, []);

  /**
   * Primes microphone permissions & browser DSP noise suppression ONCE per session
   * so subsequent taps start SpeechRecognition immediately with 0ms hardware setup delay.
   */
  const primeMicrophoneOnce = useCallback(async (): Promise<boolean> => {
    if (noiseFilterReadyRef.current) {
      return true;
    }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      noiseFilterReadyRef.current = true;
      return true;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          noiseSuppression: true,
          echoCancellation: true,
          autoGainControl: true,
        },
      });
      noiseFilterReadyRef.current = true;
      setNoiseFilterReady(true);
      stream.getTracks().forEach((track) => track.stop());
      return true;
    } catch (err: unknown) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setMicError('Permiso de micrófono denegado. Actívalo en el navegador o usa el registro manual.');
      } else if (name === 'NotFoundError') {
        setMicError('No se detectó un micrófono disponible en este dispositivo.');
      } else {
        setMicError('No se pudo acceder al micrófono. Puedes escribir el comando o registrar manualmente.');
      }
      return false;
    }
  }, []);

  const stopRecognitionInstance = useCallback(() => {
    clearRestartTimer();
    const rec = recognitionRef.current;
    if (rec) {
      rec.onend = null;
      rec.onerror = null;
      rec.onresult = null;
      rec.onstart = null;
      rec.onspeechstart = null;
      try {
        rec.abort();
      } catch {
        // Ignore abort error
      }
      recognitionRef.current = null;
    }
    setIsListening(false);
    setInterimTranscript('');
  }, [clearRestartTimer]);

  const startRecognitionInstance = useCallback(
    (continuous: boolean) => {
      const Ctor = getSpeechRecognitionCtor();
      if (!Ctor) {
        setMicError('Tu navegador no admite dictado de voz. Escribe el comando o usa el registro manual.');
        return;
      }

      stopRecognitionInstance();

      const rec = new Ctor();
      rec.lang = 'es-PE';
      rec.continuous = continuous;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      rec.onstart = () => {
        setIsListening(true);
        setMicError(null);
        if (!continuous) {
          startTranscriptionTimer();
        }
      };

      rec.onspeechstart = () => {
        if (continuous) {
          startTranscriptionTimer();
        }
      };

      rec.onresult = (event: SpeechRecognitionEventLike) => {
        let interim = '';
        let finalChunk = '';

        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          const text = result[0]?.transcript ?? '';
          if (result.isFinal) {
            finalChunk += `${text} `;
          } else {
            interim += text;
          }
        }

        // Instant visual feedback with partial speech
        const livePreview = (finalChunk + interim).trim();
        if (livePreview) {
          setInterimTranscript(livePreview);
        }

        const cleanedFinal = finalChunk.trim();
        if (!cleanedFinal) return;

        const wake = detectWakeWord(cleanedFinal);
        console.debug(`[${WAKE_WORD_DISPLAY}:mic]`, {
          raw: cleanedFinal,
          normalized: wake.normalized,
          wakeMatched: wake.matched,
          matchedPhrase: wake.matchedPhrase,
          command: wake.command,
          mode: directModeRef.current ? 'direct' : activeModeRef.current ? 'active' : 'idle',
        });

        // Direct mode (continuous = false): dispatch IMMEDIATELY on isFinal with zero artificial timeouts
        if (directModeRef.current) {
          endTranscriptionTimer();
          const lockedClient = contextClientRef.current;
          directModeRef.current = false;
          contextClientRef.current = null;
          setContextClient(null);
          stopRecognitionInstance();
          const commandToSend =
            (wake.matched ? wake.command : stripLeadingWakeWord(cleanedFinal)) || cleanedFinal;
          onTranscriptRef.current(commandToSend, lockedClient);

          if (activeModeRef.current) {
            restartTimeoutRef.current = window.setTimeout(() => {
              if (activeModeRef.current && !directModeRef.current) {
                startRecognitionInstance(true);
              }
            }, 100);
          }
          return;
        }

        // Active wake-word mode (centralized WAKE_WORD_DISPLAY / WAKE_WORD_ALIASES)
        if (activeModeRef.current) {
          if (wakeArmedRef.current) {
            endTranscriptionTimer();
            wakeArmedRef.current = false;
            setIsWakeArmed(false);
            clearWakeTimer();
            setInterimTranscript('');
            const commandToSend =
              (wake.matched ? wake.command : stripLeadingWakeWord(cleanedFinal)) || cleanedFinal;
            onTranscriptRef.current(commandToSend, null);
            return;
          }

          if (wake.matched) {
            if (wake.command.length >= 2) {
              endTranscriptionTimer();
              setInterimTranscript('');
              onTranscriptRef.current(wake.command, null);
            } else {
              endTranscriptionTimer();
              wakeArmedRef.current = true;
              setIsWakeArmed(true);
              playListenStartFeedback(soundRef.current, hapticsRef.current);
              clearWakeTimer();
              wakeTimerRef.current = window.setTimeout(() => {
                wakeArmedRef.current = false;
                setIsWakeArmed(false);
              }, 7000);
            }
          }
        }
      };

      rec.onerror = (event: SpeechRecognitionErrorEventLike) => {
        endTranscriptionTimer();
        if (event.error === 'aborted') return;
        if (event.error === 'no-speech') {
          if (directModeRef.current) {
            directModeRef.current = false;
            contextClientRef.current = null;
            setContextClient(null);
            setIsListening(false);
          }
          return;
        }
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setMicError('Permiso de micrófono bloqueado. Habilítalo para usar comandos de voz.');
          activeModeRef.current = false;
          directModeRef.current = false;
          setIsActiveMode(false);
          onWakeLockChange?.(false);
          setIsListening(false);
          return;
        }
        if (event.error === 'network') {
          setMicError('El dictado de voz necesita conexión en este navegador. Usa el registro manual.');
          directModeRef.current = false;
          setIsListening(false);
          return;
        }
        if (directModeRef.current) {
          setMicError('No pude escucharte bien. Intenta nuevamente o escribe el comando.');
          directModeRef.current = false;
          contextClientRef.current = null;
          setContextClient(null);
          setIsListening(false);
        }
      };

      rec.onend = () => {
        endTranscriptionTimer();
        setIsListening(false);
        setInterimTranscript('');
        if (activeModeRef.current && !directModeRef.current) {
          clearRestartTimer();
          restartTimeoutRef.current = window.setTimeout(() => {
            if (activeModeRef.current && !directModeRef.current) {
              startRecognitionInstance(true);
            }
          }, 120);
        }
      };

      recognitionRef.current = rec;
      try {
        rec.start();
      } catch {
        endTranscriptionTimer();
        setMicError('No se pudo iniciar el reconocimiento de voz. Intenta de nuevo.');
        setIsListening(false);
      }
    },
    [
      clearRestartTimer,
      clearWakeTimer,
      endTranscriptionTimer,
      onWakeLockChange,
      startTranscriptionTimer,
      stopRecognitionInstance,
    ]
  );

  const startDirectListening = useCallback(
    async (client: Client | null = null) => {
      setMicError(null);
      if (!isSupported) {
        setContextClient(client);
        setMicError('Tu navegador no admite dictado de voz directo. Escribe el comando aquí abajo.');
        return;
      }

      const ok = await primeMicrophoneOnce();
      if (!ok) return;

      directModeRef.current = true;
      contextClientRef.current = client;
      setContextClient(client);
      wakeArmedRef.current = false;
      setIsWakeArmed(false);
      clearWakeTimer();
      playListenStartFeedback(soundRef.current, hapticsRef.current);
      // Direct command mode strictly uses continuous = false for immediate isFinal dispatch
      startRecognitionInstance(false);
    },
    [clearWakeTimer, isSupported, primeMicrophoneOnce, startRecognitionInstance]
  );

  const stopDirectListening = useCallback(() => {
    endTranscriptionTimer();
    directModeRef.current = false;
    contextClientRef.current = null;
    setContextClient(null);
    stopRecognitionInstance();
    if (activeModeRef.current) {
      restartTimeoutRef.current = window.setTimeout(() => {
        if (activeModeRef.current && !directModeRef.current) {
          startRecognitionInstance(true);
        }
      }, 100);
    }
  }, [endTranscriptionTimer, startRecognitionInstance, stopRecognitionInstance]);

  const toggleActiveMode = useCallback(async () => {
    setMicError(null);
    if (activeModeRef.current) {
      endTranscriptionTimer();
      activeModeRef.current = false;
      directModeRef.current = false;
      wakeArmedRef.current = false;
      setIsActiveMode(false);
      setIsWakeArmed(false);
      clearWakeTimer();
      stopRecognitionInstance();
      onWakeLockChange?.(false);
      return;
    }

    if (!isSupported) {
      setMicError('El modo escucha activa requiere un navegador compatible con reconocimiento de voz (como Chrome).');
      return;
    }

    const ok = await primeMicrophoneOnce();
    if (!ok) return;

    activeModeRef.current = true;
    directModeRef.current = false;
    setIsActiveMode(true);
    onWakeLockChange?.(true);
    playListenStartFeedback(soundRef.current, hapticsRef.current);
    startRecognitionInstance(true);
  }, [
    clearWakeTimer,
    endTranscriptionTimer,
    isSupported,
    onWakeLockChange,
    primeMicrophoneOnce,
    startRecognitionInstance,
    stopRecognitionInstance,
  ]);

  const clearMicError = useCallback(() => setMicError(null), []);

  useEffect(() => {
    return () => {
      activeModeRef.current = false;
      directModeRef.current = false;
      clearWakeTimer();
      endTranscriptionTimer();
      stopRecognitionInstance();
    };
  }, [clearWakeTimer, endTranscriptionTimer, stopRecognitionInstance]);

  return {
    isSupported,
    isListening,
    isDirectListening: isListening && directModeRef.current,
    isActiveMode,
    isWakeArmed,
    interimTranscript,
    micError,
    contextClient,
    noiseFilterReady,
    startDirectListening,
    stopDirectListening,
    toggleActiveMode,
    clearMicError,
  };
}
