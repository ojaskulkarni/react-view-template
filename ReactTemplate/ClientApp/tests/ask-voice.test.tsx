// Ask voice-control tests (Dec 24, 2026): the speaker (ported
// from the Dashboard Template's tested speakAnswer) speaks the
// latest response through a mocked synthesis; the microphone
// wires mocked recognition results into the prompt text and
// degrades to unsupported where no recognition exists; both
// controls render on the Ask panel (server-rendered markup of
// the real AskVoiceControls component); the visibility flag
// resolves its three modes.

import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  createDictationAutoSubmit,
  dictationSupported,
  speakAnswer,
  startDictation,
  type RecognitionLike,
  type SpeechEnv,
} from "../src/agent/ask-voice";
import { AskVoiceControls } from "../src/agent/AskVoiceControls";
import { askSurfaceMode, DEFAULT_ASK_SETTINGS } from "../src/agent/ask-core";

describe("speaker (ported speakAnswer)", () => {
  test("cancels current speech and speaks the text as one utterance", () => {
    const spoken: unknown[] = [];
    let cancels = 0;
    class FakeUtterance {
      constructor(public text: string) {}
    }
    const env: SpeechEnv = {
      synthesis: {
        cancel: () => cancels++,
        speak: (u) => spoken.push(u),
      },
      utteranceCtor: FakeUtterance,
    };
    const text = "Saved. Validation: Name: The Name field is required.";
    expect(speakAnswer(text, env)).toBe(true);
    expect(cancels).toBe(1);
    expect(spoken.length).toBe(1);
    expect((spoken[0] as FakeUtterance).text).toBe(text);
  });

  test("no synthesis → speaks nothing, returns false, never throws", () => {
    expect(speakAnswer("hello", {})).toBe(false);
    expect(speakAnswer("hello", { synthesis: null, utteranceCtor: null })).toBe(false);
    expect(speakAnswer("   ", { synthesis: { cancel() {}, speak() {} }, utteranceCtor: class {} })).toBe(false);
  });
});

class FakeRecognition implements RecognitionLike {
  lang = "";
  interimResults = false;
  continuous = false;
  onresult: RecognitionLike["onresult"] = null;
  onend: RecognitionLike["onend"] = null;
  onerror: RecognitionLike["onerror"] = null;
  started = false;
  stopped = false;
  start(): void {
    this.started = true;
  }
  stop(): void {
    this.stopped = true;
    this.onend?.();
  }
  emitFinal(transcript: string): void {
    this.onresult?.({
      resultIndex: 0,
      results: [{ isFinal: true, 0: { transcript } }] as never,
    });
  }
  emitInterim(transcript: string): void {
    this.onresult?.({
      resultIndex: 0,
      results: [{ isFinal: false, 0: { transcript } }] as never,
    });
  }
}

describe("microphone (dictation wiring)", () => {
  test("final transcripts flow to onText; interim results are ignored", () => {
    const recognition = new FakeRecognition();
    const texts: string[] = [];
    let ended = false;
    const env: SpeechEnv = { recognitionCtor: class extends FakeRecognition {
      constructor() {
        super();
        Object.assign(this, recognition);
        return recognition;
      }
    } as never };
    const session = startDictation(
      { onText: (t) => texts.push(t), onEnd: () => (ended = true) },
      env,
    );
    expect(session).not.toBeNull();
    expect(recognition.started).toBe(true);
    expect(recognition.lang).toBe("en-US");
    recognition.emitInterim("crea");
    expect(texts).toEqual([]);
    recognition.emitFinal("create business");
    expect(texts).toEqual(["create business"]);
    recognition.emitFinal("create business");
    expect(texts).toEqual(["create business"]);
    session!.stop();
    expect(recognition.stopped).toBe(true);
    expect(ended).toBe(true);
  });

  test("automatic submission waits for the delay and can be cancelled", async () => {
    const calls: string[] = [];
    const scheduler = createDictationAutoSubmit((text) => calls.push(text), 20);
    scheduler.schedule("create business");
    scheduler.schedule("create business");
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(calls).toEqual([]);
    await new Promise((resolve) => setTimeout(resolve, 25));
    expect(calls).toEqual(["create business"]);

    scheduler.schedule("delete contact 3");
    scheduler.cancel();
    await new Promise((resolve) => setTimeout(resolve, 25));
    expect(calls).toEqual(["create business"]);
  });

  test("automatic submission remains pending while Ask is busy", async () => {
    const calls: string[] = [];
    let canSubmit = false;
    const scheduler = createDictationAutoSubmit(
      (text) => calls.push(text),
      10,
      globalThis,
      () => canSubmit,
    );
    scheduler.schedule("search contacts");
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(calls).toEqual([]);
    canSubmit = true;
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(calls).toEqual(["search contacts"]);
  });

  test("unsupported environment: dictationSupported false, startDictation null", () => {
    expect(dictationSupported({})).toBe(false);
    expect(dictationSupported({ recognitionCtor: FakeRecognition as never })).toBe(true);
    expect(startDictation({ onText: () => {}, onEnd: () => {} }, {})).toBeNull();
  });
});

describe("controls render on the Ask panel", () => {
  const base = {
    listening: false,
    onToggleMic: () => {},
    onSpeak: () => {},
    speakDisabled: false,
  };

  test("both controls render with their labels", () => {
    const html = renderToStaticMarkup(createElement(AskVoiceControls, { ...base, micSupported: true }));
    expect(html).toContain('aria-label="Dictate prompt"');
    expect(html).toContain('aria-label="Speak answer"');
    expect(html).not.toContain("disabled");
  });

  test("unsupported mic renders disabled with the reason as its tooltip", () => {
    const html = renderToStaticMarkup(createElement(AskVoiceControls, { ...base, micSupported: false }));
    expect(html).toContain('aria-label="Dictate prompt"');
    expect(html).toContain("disabled");
    expect(html).toContain("Voice input is not supported in this browser");
  });

  test("speaker disables when there is no answer yet; mic shows the listening state", () => {
    const html = renderToStaticMarkup(
      createElement(AskVoiceControls, { ...base, micSupported: true, speakDisabled: true, listening: true }),
    );
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain("Stop dictation");
  });
});

describe("Ask visibility flag", () => {
  test("default is shown; deemphasized and hidden resolve; unknown reads as shown", () => {
    expect(askSurfaceMode(DEFAULT_ASK_SETTINGS)).toBe("shown");
    expect(askSurfaceMode({ ...DEFAULT_ASK_SETTINGS, surface: "deemphasized" })).toBe("deemphasized");
    expect(askSurfaceMode({ ...DEFAULT_ASK_SETTINGS, surface: "Hidden" })).toBe("hidden");
    expect(askSurfaceMode({ ...DEFAULT_ASK_SETTINGS, surface: "banana" })).toBe("shown");
    expect(askSurfaceMode({ ...DEFAULT_ASK_SETTINGS, surface: "" })).toBe("shown");
  });
});
