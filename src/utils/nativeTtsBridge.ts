/**
 * Native Capacitor Text-to-Speech Bridge for Android (and any native WebView lacking Web Speech API).
 *
 * Android System WebView does not implement `window.speechSynthesis`, whereas iOS WKWebView does.
 * On Android native Capacitor builds (or any native runtime missing `window.speechSynthesis`),
 * this module installs a spec-compatible `window.speechSynthesis` and `window.SpeechSynthesisUtterance`
 * backed directly by `@capacitor-community/text-to-speech` (Android's built-in offline TTS engine),
 * complete with device voice enumeration, voice selection, speed/pitch/volume, and real-time
 * word-level `onRangeStart` -> `onboundary` Follow-Along highlighting.
 */
import { Capacitor } from '@capacitor/core';
import { QueueStrategy, TextToSpeech } from '@capacitor-community/text-to-speech';

interface NativeVoiceEntry {
  voice: SpeechSynthesisVoice;
  nativeIndex: number;
}

const LANG_REGION_FALLBACKS: Record<string, string> = {
  en: 'en-US',
  es: 'es-ES',
  fr: 'fr-FR',
  de: 'de-DE',
  it: 'it-IT',
  pt: 'pt-BR',
  ru: 'ru-RU',
  ja: 'ja-JP',
  ko: 'ko-KR',
  zh: 'zh-CN',
  ar: 'ar-SA',
  hi: 'hi-IN',
  nl: 'nl-NL',
  pl: 'pl-PL',
  tr: 'tr-TR',
  sv: 'sv-SE',
  da: 'da-DK',
  no: 'nb-NO',
  fi: 'fi-FI',
  el: 'el-GR',
  he: 'he-IL',
  th: 'th-TH',
  vi: 'vi-VN',
  id: 'id-ID',
  uk: 'uk-UA',
  cs: 'cs-CZ',
  ro: 'ro-RO',
  hu: 'hu-HU',
};

function normalizeBcp47Lang(rawLang?: string): string {
  const cleaned = String(rawLang || '').trim().replace(/_/g, '-');
  if (!cleaned) return 'en-US';
  if (cleaned.includes('-')) return cleaned;
  const lower = cleaned.toLowerCase();
  return LANG_REGION_FALLBACKS[lower] || `${lower}-${lower.toUpperCase()}`;
}

function buildFriendlyAndroidVoiceName(
  rawName: string,
  voiceURI: string,
  lang: string,
  localService: boolean,
  duplicateCount: number,
  duplicateIndex: number
): string {
  const baseName = (rawName || lang || 'System Voice').trim();
  if (duplicateCount <= 1) {
    return localService ? `${baseName} (Offline)` : baseName;
  }

  // Extract a clean short identifier from Android voiceURIs like "en-us-x-sfg-local" or "en-US-SMTf00"
  const uri = String(voiceURI || '');
  let tag = '';
  const xMatch = uri.match(/-x-([a-z0-9]+)(?:-(?:local|network))?$/i);
  if (xMatch && xMatch[1]) {
    tag = xMatch[1].toUpperCase();
  } else {
    const parts = uri.split(/[-_./:]+/).filter(Boolean);
    const candidate = parts.length > 0 ? parts[parts.length - 1] : '';
    if (candidate && candidate.toLowerCase() !== 'local' && candidate.toLowerCase() !== 'network') {
      tag = candidate.toUpperCase().slice(0, 8);
    } else if (parts.length > 1) {
      tag = parts[parts.length - 2].toUpperCase().slice(0, 8);
    }
  }

  const labelSuffix = tag ? `${tag}` : `Voice ${duplicateIndex + 1}`;
  return localService ? `${baseName} · ${labelSuffix} (Offline)` : `${baseName} · ${labelSuffix}`;
}

class NativeSpeechSynthesisUtterance {
  text: string;
  lang: string = '';
  voice: SpeechSynthesisVoice | null = null;
  volume: number = 1;
  rate: number = 1;
  pitch: number = 1;

  onstart: ((ev: any) => void) | null = null;
  onend: ((ev: any) => void) | null = null;
  onerror: ((ev: any) => void) | null = null;
  onpause: ((ev: any) => void) | null = null;
  onresume: ((ev: any) => void) | null = null;
  onmark: ((ev: any) => void) | null = null;
  onboundary: ((ev: any) => void) | null = null;

  private listeners = new Map<string, Set<(ev: any) => void>>();

  constructor(text?: string) {
    this.text = text !== undefined ? String(text) : '';
  }

  addEventListener(type: string, listener: (ev: any) => void): void {
    if (!listener) return;
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(listener);
  }

  removeEventListener(type: string, listener: (ev: any) => void): void {
    this.listeners.get(type)?.delete(listener);
  }

  dispatchEvent(ev: any): boolean {
    const type = ev?.type;
    if (!type) return false;
    const handler = (this as any)[`on${type}`];
    if (typeof handler === 'function') {
      try {
        handler.call(this, ev);
      } catch (err) {
        console.warn('Native TTS utterance handler error:', err);
      }
    }
    const set = this.listeners.get(type);
    if (set) {
      for (const fn of Array.from(set)) {
        try {
          fn.call(this, ev);
        } catch (err) {
          console.warn('Native TTS utterance listener error:', err);
        }
      }
    }
    return true;
  }
}

export function installNativeTtsBridgeIfNeeded(): void {
  if (typeof window === 'undefined') return;
  if ((window as any).__LEAFFUSE_NATIVE_TTS_INSTALLED__) return;

  const isNative = Capacitor.isNativePlatform();
  if (!isNative) return;

  const platform = Capacitor.getPlatform();
  const hasWorkingWebSpeech =
    'speechSynthesis' in window &&
    Boolean(window.speechSynthesis) &&
    typeof window.speechSynthesis.speak === 'function' &&
    typeof (window as any).SpeechSynthesisUtterance === 'function';

  // Keep iOS WKWebView's native Web Speech API untouched when present (already verified working on iPad/iPhone).
  // Always install the native Capacitor bridge on Android (where Android System WebView lacks Web Speech API)
  // or on any native platform where window.speechSynthesis is missing.
  if (platform !== 'android' && hasWorkingWebSpeech) {
    return;
  }

  (window as any).__LEAFFUSE_NATIVE_TTS_INSTALLED__ = true;

  let cachedEntries: NativeVoiceEntry[] = [];
  const voiceIndexByURI = new Map<string, number>();
  let isLoadingVoices = false;

  let isSpeakingState = false;
  let isPausedState = false;
  let sessionGen = 0;
  let activeUtterance: NativeSpeechSynthesisUtterance | null = null;
  let pausedUtterance: NativeSpeechSynthesisUtterance | null = null;
  let activeCharOffsetBase = 0;
  let activeLastCharIndex = 0;
  let activeStartTime = 0;
  let activeGen = 0;

  const synthListeners = new Map<string, Set<(ev: any) => void>>();

  const notifyVoicesChanged = () => {
    const ev = { type: 'voiceschanged' };
    if (typeof nativeSpeechSynthesis.onvoiceschanged === 'function') {
      try {
        nativeSpeechSynthesis.onvoiceschanged(ev);
      } catch {}
    }
    const set = synthListeners.get('voiceschanged');
    if (set) {
      for (const fn of Array.from(set)) {
        try {
          fn(ev);
        } catch {}
      }
    }
  };

  const loadNativeVoices = async (): Promise<SpeechSynthesisVoice[]> => {
    if (isLoadingVoices) {
      return cachedEntries.map((e) => e.voice);
    }
    isLoadingVoices = true;
    try {
      const res = await TextToSpeech.getSupportedVoices();
      const rawVoices = Array.isArray(res?.voices) ? res.voices : [];
      if (rawVoices.length > 0) {
        const nameTotals = new Map<string, number>();
        for (const rv of rawVoices) {
          const key = (rv.name || rv.lang || 'Voice').trim();
          nameTotals.set(key, (nameTotals.get(key) || 0) + 1);
        }
        const nameSeen = new Map<string, number>();
        const browserLang = (navigator.language || 'en-US').toLowerCase();
        const browserBase = browserLang.split('-')[0];
        let markedDefault = false;

        voiceIndexByURI.clear();
        const nextEntries: NativeVoiceEntry[] = rawVoices.map((rv, idx) => {
          const rawName = (rv.name || rv.lang || `Voice ${idx + 1}`).trim();
          const seenIdx = nameSeen.get(rawName) || 0;
          nameSeen.set(rawName, seenIdx + 1);
          const totalForName = nameTotals.get(rawName) || 1;

          const voiceURI = rv.voiceURI || `android-tts-${idx}`;
          const lang = normalizeBcp47Lang(rv.lang || 'en-US');
          const localService = rv.localService !== false;
          const friendlyName = buildFriendlyAndroidVoiceName(
            rawName,
            voiceURI,
            lang,
            localService,
            totalForName,
            seenIdx
          );

          const isDefault =
            !markedDefault &&
            localService &&
            (lang.toLowerCase() === browserLang || lang.toLowerCase().startsWith(`${browserBase}-`));
          if (isDefault) markedDefault = true;

          voiceIndexByURI.set(voiceURI, idx);

          const voiceObj: SpeechSynthesisVoice = {
            default: Boolean(rv.default || isDefault),
            lang,
            localService,
            name: friendlyName,
            voiceURI,
          };

          return { voice: voiceObj, nativeIndex: idx };
        });

        const changed =
          nextEntries.length !== cachedEntries.length ||
          nextEntries.some((e, i) => cachedEntries[i]?.voice.voiceURI !== e.voice.voiceURI);

        cachedEntries = nextEntries;
        if (changed) {
          notifyVoicesChanged();
        }
      }
    } catch {
      // Android TextToSpeech.OnInitListener may still be initializing; retries below will pick it up.
    } finally {
      isLoadingVoices = false;
    }
    return cachedEntries.map((e) => e.voice);
  };

  // Register live word-boundary listener from Android native UtteranceProgressListener.onRangeStart
  void TextToSpeech.addListener('onRangeStart', (info) => {
    if (!activeUtterance || !isSpeakingState || activeGen !== sessionGen) return;
    const relStart = typeof info?.start === 'number' && info.start >= 0 ? info.start : 0;
    const relEnd =
      typeof info?.end === 'number' && info.end > relStart
        ? info.end
        : relStart + (info?.spokenWord?.length || 1);
    const absCharIndex = activeCharOffsetBase + relStart;
    activeLastCharIndex = absCharIndex;
    activeUtterance.dispatchEvent({
      type: 'boundary',
      name: 'word',
      charIndex: absCharIndex,
      charLength: Math.max(1, relEnd - relStart),
      elapsedTime: Math.max(0, (performance.now() - activeStartTime) / 1000),
      utterance: activeUtterance,
    });
  }).catch(() => {});

  // Poll Android TTS voice engine right after app boot so Phone Voice dropdown fills automatically
  void loadNativeVoices();
  for (const delay of [350, 900, 1800, 3500]) {
    window.setTimeout(() => {
      if (cachedEntries.length === 0) {
        void loadNativeVoices();
      }
    }, delay);
  }

  const speakWithRetry = async (
    utterance: NativeSpeechSynthesisUtterance,
    myGen: number,
    initRetryCount = 0,
    charOffsetBase = 0
  ): Promise<void> => {
    if (myGen !== sessionGen) return;

    const fullText = String(utterance.text || '');
    const sliceOffset = Math.max(0, Math.min(charOffsetBase, fullText.length));
    const rawText = sliceOffset > 0 ? fullText.slice(sliceOffset) : fullText;
    const trimmed = rawText.trim();

    // Handle silent / priming utterances instantly without disrupting native Android audio focus
    if (!trimmed || (typeof utterance.volume === 'number' && utterance.volume <= 0)) {
      window.setTimeout(() => {
        if (myGen !== sessionGen) return;
        utterance.dispatchEvent({ type: 'start', elapsedTime: 0, utterance });
        isSpeakingState = false;
        if (activeUtterance === utterance) activeUtterance = null;
        utterance.dispatchEvent({ type: 'end', elapsedTime: 0, utterance });
      }, 0);
      return;
    }

    // Ensure voices are loaded if the user picked a voice URI
    if (utterance.voice?.voiceURI && cachedEntries.length === 0) {
      await loadNativeVoices();
      if (myGen !== sessionGen) return;
    }

    const rate = Math.max(0.25, Math.min(3.0, Number(utterance.rate) || 1.0));
    const pitch = Math.max(0.5, Math.min(2.0, Number(utterance.pitch) || 1.0));
    const volume = Math.max(0.05, Math.min(1.0, Number(utterance.volume) || 1.0));
    const selectedURI = utterance.voice?.voiceURI || '';
    const resolvedVoiceIndex =
      selectedURI && voiceIndexByURI.has(selectedURI)
        ? voiceIndexByURI.get(selectedURI)
        : undefined;
    const primaryLang = normalizeBcp47Lang(utterance.voice?.lang || utterance.lang || 'en-US');

    activeUtterance = utterance;
    pausedUtterance = null;
    activeCharOffsetBase = sliceOffset;
    activeLastCharIndex = sliceOffset;
    activeGen = myGen;
    activeStartTime = performance.now();
    isSpeakingState = true;
    isPausedState = false;

    if (sliceOffset === 0) {
      utterance.dispatchEvent({ type: 'start', elapsedTime: 0, utterance });
    } else {
      utterance.dispatchEvent({ type: 'resume', elapsedTime: 0, utterance });
    }

    const invokeNativeSpeak = async (langToUse: string, voiceIdx?: number) => {
      await TextToSpeech.speak({
        text: rawText,
        lang: langToUse,
        rate,
        pitch,
        volume,
        ...(typeof voiceIdx === 'number' && voiceIdx >= 0 ? { voice: voiceIdx } : {}),
        category: 'playback',
        queueStrategy: QueueStrategy.Flush,
      });
    };

    try {
      await invokeNativeSpeak(primaryLang, resolvedVoiceIndex);
      if (myGen !== sessionGen) return;
      isSpeakingState = false;
      isPausedState = false;
      if (activeUtterance === utterance) activeUtterance = null;
      utterance.dispatchEvent({
        type: 'end',
        elapsedTime: Math.max(0, (performance.now() - activeStartTime) / 1000),
        utterance,
      });
    } catch (err: any) {
      if (myGen !== sessionGen) return;
      const msg = String(err?.message || err || '').toLowerCase();

      // Android TextToSpeech.OnInitListener can still be warming up right after cold launch
      if (msg.includes('not yet initialized') && initRetryCount < 4) {
        window.setTimeout(() => {
          void speakWithRetry(utterance, myGen, initRetryCount + 1, sliceOffset);
        }, 400);
        return;
      }

      // If the chosen language pack isn't installed on the Android device, retry with en-US OS default
      if (msg.includes('language is not supported') && primaryLang.toLowerCase() !== 'en-us') {
        try {
          await invokeNativeSpeak('en-US', undefined);
          if (myGen !== sessionGen) return;
          isSpeakingState = false;
          isPausedState = false;
          if (activeUtterance === utterance) activeUtterance = null;
          utterance.dispatchEvent({
            type: 'end',
            elapsedTime: Math.max(0, (performance.now() - activeStartTime) / 1000),
            utterance,
          });
          return;
        } catch {}
      }

      isSpeakingState = false;
      isPausedState = false;
      if (activeUtterance === utterance) activeUtterance = null;
      utterance.dispatchEvent({
        type: 'error',
        error: msg.includes('language') ? 'language-unavailable' : 'synthesis-failed',
        elapsedTime: Math.max(0, (performance.now() - activeStartTime) / 1000),
        utterance,
      });
    }
  };

  const nativeSpeechSynthesis: any = {
    get speaking() {
      return isSpeakingState;
    },
    get pending() {
      return false;
    },
    get paused() {
      return isPausedState;
    },
    onvoiceschanged: null as ((ev: any) => void) | null,

    getVoices(): SpeechSynthesisVoice[] {
      if (cachedEntries.length === 0) {
        void loadNativeVoices();
      }
      return cachedEntries.map((e) => e.voice);
    },

    speak(utterance: NativeSpeechSynthesisUtterance): void {
      if (!utterance) return;
      sessionGen += 1;
      const myGen = sessionGen;
      void speakWithRetry(utterance, myGen, 0, 0);
    },

    cancel(): void {
      sessionGen += 1;
      activeUtterance = null;
      pausedUtterance = null;
      activeCharOffsetBase = 0;
      activeLastCharIndex = 0;
      isSpeakingState = false;
      isPausedState = false;
      void TextToSpeech.stop().catch(() => {});
    },

    pause(): void {
      if (!isSpeakingState) return;
      sessionGen += 1;
      isSpeakingState = false;
      isPausedState = true;
      const prev = activeUtterance;
      pausedUtterance = prev;
      activeUtterance = null;
      void TextToSpeech.stop().catch(() => {});
      if (prev) {
        prev.dispatchEvent({ type: 'pause', utterance: prev });
      }
    },

    resume(): void {
      if (!isPausedState) return;
      isPausedState = false;
      const toResume = pausedUtterance;
      pausedUtterance = null;
      if (toResume) {
        sessionGen += 1;
        const myGen = sessionGen;
        void speakWithRetry(toResume, myGen, 0, activeLastCharIndex);
      }
    },

    addEventListener(type: string, listener: (ev: any) => void): void {
      if (!listener) return;
      let set = synthListeners.get(type);
      if (!set) {
        set = new Set();
        synthListeners.set(type, set);
      }
      set.add(listener);
    },

    removeEventListener(type: string, listener: (ev: any) => void): void {
      synthListeners.get(type)?.delete(listener);
    },

    dispatchEvent(ev: any): boolean {
      const set = synthListeners.get(ev?.type);
      if (set) {
        for (const fn of Array.from(set)) {
          try {
            fn(ev);
          } catch {}
        }
      }
      return true;
    },
  };

  try {
    Object.defineProperty(window, 'speechSynthesis', {
      value: nativeSpeechSynthesis,
      configurable: true,
      writable: true,
    });
  } catch {
    (window as any).speechSynthesis = nativeSpeechSynthesis;
  }

  try {
    Object.defineProperty(window, 'SpeechSynthesisUtterance', {
      value: NativeSpeechSynthesisUtterance,
      configurable: true,
      writable: true,
    });
  } catch {
    (window as any).SpeechSynthesisUtterance = NativeSpeechSynthesisUtterance;
  }
}

// Install immediately on module import (before React mounts App.tsx)
installNativeTtsBridgeIfNeeded();
