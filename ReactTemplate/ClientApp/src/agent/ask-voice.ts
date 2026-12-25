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
  /** Final transcripts, as they arrive (one call per result batch). */
  onText: (text: string) => void;
  onEnd: () => void;
  onError?: (error: string) => void;
}

/** Start dictating into the callbacks; null when unsupported.
 * Interim results are ignored — only final transcripts are
 * delivered, so the prompt receives settled text. */
export function startDictation(
  callbacks: DictationCallbacks,
  env: SpeechEnv = defaultSpeechEnv(),
): { stop(): void } | null {
  const Ctor = env.recognitionCtor;
  if (!Ctor) return null;
  const recognition = new Ctor();
  recognition.lang = "en-US";
  recognition.interimResults = false;
  recognition.continuous = false;
  recognition.onresult = (event) => {
    const finals: string[] = [];
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const result = event.results[i];
      if (result?.isFinal) finals.push(result[0].transcript.trim());
    }
    const text = finals.filter(Boolean).join(" ");
    if (text) callbacks.onText(text);
  };
  recognition.onend = () => callbacks.onEnd();
  recognition.onerror = (event) => {
    callbacks.onError?.(event.error ?? "unknown");
    callbacks.onEnd();
  };
  recognition.start();
  return { stop: () => recognition.stop() };
}
