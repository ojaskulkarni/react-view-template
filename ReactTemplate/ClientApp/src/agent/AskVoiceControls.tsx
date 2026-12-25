// ----------------------------------------------- ask voice controls
// The Ask panel's microphone + speaker buttons (Dec 24, 2026).
// Presentational: the Ask block (Launcher.tsx) owns the state
// and the wiring (ask-voice.ts); this component renders the two
// controls so their rendering is testable in isolation.
//
// The SPEAKER button mirrors the Dashboard Ask panel's
// per-answer "Speak answer" control (same aria-label); here it
// speaks the latest Ask response as one text, including the
// structured validation readout. The MICROPHONE button degrades
// exactly as specified: disabled, with a tooltip naming the
// reason, where speech recognition is unsupported.
//
// NEW file (Dec 24, 2026). Reintegration inventory:
// DELIVERY-ask-layer.md, "For Copilot reintegration".

import type { ReactElement } from "react";

export interface AskVoiceControlsProps {
  micSupported: boolean;
  listening: boolean;
  onToggleMic: () => void;
  onSpeak: () => void;
  speakDisabled: boolean;
}

function MicIcon(): ReactElement {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 2a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
      <path d="M19 10v1a7 7 0 0 1-14 0v-1" />
      <path d="M12 18v4" />
    </svg>
  );
}

function SpeakerIcon(): ReactElement {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M11 5 6 9H2v6h4l5 4V5Z" />
      <path d="M15.5 8.5a5 5 0 0 1 0 7" />
      <path d="M18.6 5.4a9 9 0 0 1 0 13.2" />
    </svg>
  );
}

export function AskVoiceControls(props: AskVoiceControlsProps): ReactElement {
  return (
    <span className="ask-voice-controls">
      <button
        type="button"
        aria-label="Dictate prompt"
        aria-pressed={props.listening}
        title={
          props.micSupported
            ? props.listening
              ? "Stop dictation"
              : "Dictate prompt"
            : "Voice input is not supported in this browser"
        }
        disabled={!props.micSupported}
        onClick={props.onToggleMic}
        className={props.listening ? "btn btn-sm btn-danger" : "btn btn-sm btn-outline-secondary"}
      >
        <MicIcon />
      </button>
      <button
        type="button"
        aria-label="Speak answer"
        title="Speak the latest answer"
        disabled={props.speakDisabled}
        onClick={props.onSpeak}
        className="btn btn-sm btn-outline-secondary"
      >
        <SpeakerIcon />
      </button>
    </span>
  );
}
