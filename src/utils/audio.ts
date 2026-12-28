let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(frequency: number, durationMs: number, volume = 0.08, delayMs = 0): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime + delayMs / 1000;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(frequency, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationMs / 1000);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + durationMs / 1000 + 0.02);
}

export function triggerHaptic(pattern: number | number[], enabled = true): void {
  if (!enabled || typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
    return;
  }
  try {
    navigator.vibrate(pattern);
  } catch {
    // Ignore on unsupported devices
  }
}

export function playListenStartFeedback(soundEnabled: boolean, hapticsEnabled: boolean): void {
  triggerHaptic(35, hapticsEnabled);
  if (soundEnabled) {
    playTone(580, 90, 0.07, 0);
    playTone(780, 110, 0.07, 70);
  }
}

export function playSuccessFeedback(soundEnabled: boolean, hapticsEnabled: boolean): void {
  triggerHaptic([25, 40, 25], hapticsEnabled);
  if (soundEnabled) {
    playTone(523.25, 90, 0.07, 0);
    playTone(659.25, 90, 0.07, 75);
    playTone(783.99, 140, 0.08, 150);
  }
}

export function playErrorFeedback(soundEnabled: boolean, hapticsEnabled: boolean): void {
  triggerHaptic([50, 40, 70], hapticsEnabled);
  if (soundEnabled) {
    playTone(300, 160, 0.07, 0);
    playTone(240, 180, 0.07, 130);
  }
}

export function speakBrief(text: string, soundEnabled: boolean): void {
  if (!soundEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return;
  }
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'es-PE';
    utterance.rate = 1.08;
    window.speechSynthesis.speak(utterance);
  } catch {
    // Ignore TTS failures silently
  }
}
