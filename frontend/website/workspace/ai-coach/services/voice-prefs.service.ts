import type { VoicePreferences } from "@max/contracts";

const STORAGE_PREFIX = "max.voice.prefs.v1";

export const DEFAULT_VOICE_PREFERENCES: VoicePreferences = {
  inputLanguage: "auto",
  responseLanguage: "same",
  speechSpeed: "normal",
  voiceId: "auto",
  autoSpeakResponses: true,
};

function keyForUser(uid: string | null): string {
  return `${STORAGE_PREFIX}:${uid ?? "anon"}`;
}

const VALID_INPUT_LANGS = new Set(["auto", "en", "hi", "kn"]);
const VALID_RESPONSE_LANGS = new Set(["same", "en", "hi", "kn"]);
const VALID_SPEEDS = new Set(["slow", "normal", "fast"]);

export function loadVoicePreferences(uid: string | null): VoicePreferences {
  if (typeof window === "undefined") {
    return { ...DEFAULT_VOICE_PREFERENCES };
  }
  try {
    const raw = window.localStorage.getItem(keyForUser(uid));
    if (!raw) return { ...DEFAULT_VOICE_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<VoicePreferences>;
    return {
      inputLanguage: VALID_INPUT_LANGS.has(String(parsed.inputLanguage))
        ? (parsed.inputLanguage as VoicePreferences["inputLanguage"])
        : DEFAULT_VOICE_PREFERENCES.inputLanguage,
      responseLanguage: VALID_RESPONSE_LANGS.has(String(parsed.responseLanguage))
        ? (parsed.responseLanguage as VoicePreferences["responseLanguage"])
        : DEFAULT_VOICE_PREFERENCES.responseLanguage,
      speechSpeed: VALID_SPEEDS.has(String(parsed.speechSpeed))
        ? (parsed.speechSpeed as VoicePreferences["speechSpeed"])
        : DEFAULT_VOICE_PREFERENCES.speechSpeed,
      voiceId:
        typeof parsed.voiceId === "string" && parsed.voiceId.trim().length > 0
          ? parsed.voiceId.trim()
          : DEFAULT_VOICE_PREFERENCES.voiceId,
      autoSpeakResponses:
        typeof parsed.autoSpeakResponses === "boolean"
          ? parsed.autoSpeakResponses
          : DEFAULT_VOICE_PREFERENCES.autoSpeakResponses,
    };
  } catch {
    return { ...DEFAULT_VOICE_PREFERENCES };
  }
}

export function saveVoicePreferences(uid: string | null, prefs: VoicePreferences): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(keyForUser(uid), JSON.stringify(prefs));
  } catch {
    // ignore storage quota failures
  }
}

