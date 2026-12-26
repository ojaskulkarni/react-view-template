// ------------------------------------------------------ ask voice
// The Ask panel's voice controls (Dec 24, 2026) — Web Speech
// APIs only, no new runtime dependency.
//
// SPEAKER — PORTED from the React Dashboard Template's tested
// Ask panel (source/react-dashboard-template/client/src/App.tsx,
// speakAnswer + the per-answer "Speak answer" button): cancel
// whatever is speaking, then speak the text as one utterance,
// guarded by the API's presence. Adapted only in shape: the
// synthesis/utterance are injectable so tests can mock them.
//
// MICROPHONE — NEW (with reason): no speech-recognition code
// exists in any of the three reuse sources (the Dashboard tree
// was searched — its voice-compat note is requirement capture
// only), so the dictation wiring is written here against the
// same Web Speech approach: SpeechRecognition /
// webkitSpeechRecognition where available; where unsupported,
// dictationSupported() is false and the control renders
// disabled with a tooltip (AskVoiceControls.tsx).
// Final result indexes are deduplicated, and Ask schedules the
// settled transcript after a short editable pause.
//
// NEW file (Dec 24, 2026). Reintegration inventory:
// DELIVERY-ask-layer.md, "For Copilot reintegration".

export interface SpeechSynthesisLike {
  cancel(): void;
  speak(utterance: unknown): void;
}

export interface RecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: RecognitionEventLike) => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  start(): void;
  stop(): void;
  abort?(): void;
}

export interface RecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
}

export interface SpeechEnv {
  synthesis?: SpeechSynthesisLike | null;
  utteranceCtor?: (new (text: string) => unknown) | null;
  recognitionCtor?: (new () => RecognitionLike) | null;
}

/** The live environment (browser globals), read lazily so the
 * module is importable anywhere, tests included. */
export function defaultSpeechEnv(): SpeechEnv {
  if (typeof window === "undefined") return {};
  const w = window as unknown as Record<string, unknown>;
  return {
    synthesis: (w.speechSynthesis as SpeechSynthesisLike | undefined) ?? null,
    utteranceCtor: (w.SpeechSynthesisUtterance as SpeechEnv["utteranceCtor"]) ?? null,
    recognitionCtor:
      (w.SpeechRecognition as SpeechEnv["recognitionCtor"]) ??
      (w.webkitSpeechRecognition as SpeechEnv["recognitionCtor"]) ??
      null,
  };
}

/** Speak a text aloud — the Dashboard's speakAnswer, ported.
 * Returns false (silently) where speech synthesis is absent. */
export function speakAnswer(text: string, env: SpeechEnv = defaultSpeechEnv()): boolean {
  if (!text.trim()) return false;
  if (env.synthesis && env.utteranceCtor) {
    env.synthesis.cancel();
    env.synthesis.speak(new env.utteranceCtor(text));
    return true;
  }
  return false;
}

/** Whether dictation can work in this environment at all. */
export function dictationSupported(env: SpeechEnv = defaultSpeechEnv()): boolean {
  return env.recognitionCtor != null;
}

export interface DictationCallbacks {
  /** Full final transcript so far; repeated final result events are deduped. */
  onText: (text: string) => void;
  onEnd: () => void;
  onError?: (error: string) => void;
}

export const ASK_AUTO_SUBMIT_DELAY_MS = 1_200;

export interface DictationAutoSubmit {
  schedule(text: string): void;
  cancel(): void;
}

/** Delay speech submission so the recognized text is visible and
 * editable before Ask runs it. Re-scheduling the same pending text
 * is ignored; callers cancel when the user edits or dismisses it.
 * A busy consumer keeps the request pending until it can submit. */
export function createDictationAutoSubmit(
  submitText: (text: string) => void,
  delayMs = ASK_AUTO_SUBMIT_DELAY_MS,
  timers: Pick<typeof globalThis, "setTimeout" | "clearTimeout"> = globalThis,
  canSubmit: () => boolean = () => true,
): DictationAutoSubmit {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pendingText = "";
  const cancel = () => {
    if (timer !== null) timers.clearTimeout(timer);
    timer = null;
    pendingText = "";
  };
  const schedule = (text: string) => {
    const next = text.trim();
    if (!next || (timer !== null && next === pendingText)) return;
    cancel();
    pendingText = next;
    timer = timers.setTimeout(() => {
      timer = null;
      const request = pendingText;
      pendingText = "";
      if (!request) return;
      if (!canSubmit()) {
        schedule(request);
        return;
      }
      submitText(request);
    }, Math.max(0, delayMs));
  };
  return {
    schedule,
    cancel,
  };
}

/** Start dictating into the callbacks; null when unsupported.
 * Interim results are ignored — only final transcripts are
 * delivered, so the prompt receives settled text. */
export function startDictation(
  callbacks: DictationCallbacks,
  env: SpeechEnv = defaultSpeechEnv(),
): { stop(): void; cancel(): void } | null {
  const Ctor = env.recognitionCtor;
  if (!Ctor) return null;
  const recognition = new Ctor();
  recognition.lang = "en-US";
  recognition.interimResults = false;
  recognition.continuous = false;
  const finalByIndex = new Map<number, string>();
  let finished = false;
  let cancelled = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    if (!cancelled) callbacks.onEnd();
  };
  recognition.onresult = (event) => {
    if (finished || cancelled) return;
    let changed = false;
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const result = event.results[i];
      if (!result?.isFinal) continue;
      const text = result[0].transcript.trim();
      if (text && finalByIndex.get(i) !== text) {
        finalByIndex.set(i, text);
        changed = true;
      }
    }
    if (changed) {
      const text = [...finalByIndex.entries()]
        .sort(([left], [right]) => left - right)
        .map(([, value]) => value)
        .join(" ");
      callbacks.onText(text);
    }
  };
  recognition.onend = finish;
  recognition.onerror = (event) => {
    if (cancelled) return;
    callbacks.onError?.(event.error ?? "unknown");
    finish();
  };
  recognition.start();
  return {
    stop: () => recognition.stop(),
    cancel: () => {
      cancelled = true;
      finished = true;
      recognition.abort?.();
    },
  };
}
