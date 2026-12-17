import { useState } from "react";

import { Button, cn } from "@max/ui";

import { SpeederLoader } from "@/components/ui/SpeederLoader";

import type { UseVoiceConversationResult } from "@/workspace/ai-coach/hooks/useVoiceConversation";
import type {
  VoiceInputLanguage,
  VoiceLanguageCode,
  VoiceResponseLanguage,
  VoiceSpeechSpeed,
} from "@/workspace/ai-coach/types/ai-coach.types";

const LANG_DISPLAY: Record<VoiceLanguageCode, string> = {
  en: "English",
  kn: "ಕನ್ನಡ (Kannada)",
  hi: "हिन्दी (Hindi)",
};

export interface VoiceControlsBarProps {
  voice: UseVoiceConversationResult;
  disabled?: boolean;
}

export function VoiceControlsBar({ voice, disabled = false }: VoiceControlsBarProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const {
    voiceStatus,
    preferences,
    updatePreference,
    voiceMode,
    voicePhase,
    audioLevel,
    lastDetectedLanguage,
    lastLanguageUncertain,
    voiceError,
    speakingTurnId,
    clearVoiceError,
    startPushToTalk,
    stopPushToTalk,
    toggleHandsFree,
    stopSpeaking,
  } = voice;

  const isPttRecording = voiceMode === "ptt" && voicePhase === "recording";
  const isHandsFreeActive = voiceMode === "hands_free";
  const isSpeaking = voicePhase === "speaking" || speakingTurnId !== null;
  const isBusyProcessing = voicePhase === "transcribing" || voicePhase === "thinking";

  const sttReady = voiceStatus ? voiceStatus.stt.available : true;
  const ttsReady = voiceStatus ? voiceStatus.tts.available : true;
  const installedVoices =
    voiceStatus?.tts.voices && voiceStatus.tts.voices.length > 0
      ? voiceStatus.tts.voices
      : [
          {
            id: "auto",
            label: "Auto (Best Natural Voice per Language)",
            provider: "kokoro-onnx,mithi-tiny",
            languages: ["en", "hi", "kn"] as VoiceLanguageCode[],
            gender: "female",
          },
          {
            id: "heart",
            label: "Heart (Natural English Female)",
            provider: "kokoro-onnx",
            languages: ["en", "hi"] as VoiceLanguageCode[],
            gender: "female",
          },
          {
            id: "adam",
            label: "Adam (Natural English Male)",
            provider: "kokoro-onnx",
            languages: ["en", "hi"] as VoiceLanguageCode[],
            gender: "male",
          },
          {
            id: "ananya",
            label: "Ananya (Natural Hindi Female)",
            provider: "kokoro-onnx",
            languages: ["hi", "en"] as VoiceLanguageCode[],
            gender: "female",
          },
          {
            id: "kabir",
            label: "Kabir (Natural Hindi Male)",
            provider: "kokoro-onnx",
            languages: ["hi", "en"] as VoiceLanguageCode[],
            gender: "male",
          },
          {
            id: "charvi",
            label: "Charvi (Mithi Kannada/Hindi/EN Female)",
            provider: "mithi-tiny",
            languages: ["en", "hi", "kn"] as VoiceLanguageCode[],
            gender: "female",
          },
          {
            id: "satvik",
            label: "Satvik (Mithi Kannada/Hindi/EN Male)",
            provider: "mithi-tiny",
            languages: ["en", "hi", "kn"] as VoiceLanguageCode[],
            gender: "male",
          },
        ];

  const handlePttClick = () => {
    if (isPttRecording) {
      stopPushToTalk();
    } else {
      void startPushToTalk();
    }
  };

  return (
    <div className="space-y-2.5 border-t border-border pt-3" data-testid="voice-controls-bar">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant={isPttRecording ? "danger" : "outline"}
            disabled={(disabled && !isPttRecording) || isBusyProcessing || !sttReady}
            onClick={handlePttClick}
            data-testid="voice-ptt-btn"
            aria-pressed={isPttRecording}
            className="h-8 gap-1.5 text-xs"
          >
            <span
              className={cn(
                "inline-block h-2 w-2 rounded-full",
                isPttRecording ? "animate-pulse bg-white" : "bg-primary",
              )}
            />
            {isPttRecording ? "Stop & send" : "Push to talk"}
          </Button>

          <Button
            type="button"
            size="sm"
            variant={isHandsFreeActive ? "primary" : "outline"}
            disabled={(disabled && !isHandsFreeActive) || !sttReady}
            onClick={() => void toggleHandsFree()}
            data-testid="voice-handsfree-btn"
            aria-pressed={isHandsFreeActive}
            className="h-8 gap-1.5 text-xs"
          >
            <span
              className={cn(
                "inline-block h-2 w-2 rounded-full",
                isHandsFreeActive ? "animate-pulse bg-emerald-300" : "bg-muted-foreground",
              )}
            />
            {isHandsFreeActive ? "End hands-free" : "Hands-free voice"}
          </Button>

          {isSpeaking && (
            <Button
              type="button"
              size="sm"
              variant="danger"
              onClick={stopSpeaking}
              data-testid="voice-stop-speaking-btn"
              className="h-8 text-xs"
            >
              Stop speaking
            </Button>
          )}
        </div>

        <div className="flex items-center gap-2">
          {lastDetectedLanguage && (
            <span
              data-testid="voice-detected-lang"
              className="rounded-md border border-border bg-background-secondary px-2 py-0.5 text-[11px] text-muted-foreground"
            >
              Detected: <strong className="text-foreground">{LANG_DISPLAY[lastDetectedLanguage]}</strong>
              {lastLanguageUncertain ? " (uncertain)" : ""}
            </span>
          )}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => setSettingsOpen((prev) => !prev)}
            data-testid="voice-settings-toggle"
            aria-expanded={settingsOpen}
            className="h-8 text-xs text-muted-foreground hover:text-foreground"
          >
            Voice settings {settingsOpen ? "▲" : "▼"}
          </Button>
        </div>
      </div>

      {/* Live status & microphone level meter */}
      {(voicePhase !== "idle" || voiceError) && (
        <div
          data-testid="voice-status-row"
          className={cn(
            "flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs",
            voiceError
              ? "border-destructive/40 bg-destructive/10 text-foreground"
              : "border-border bg-background-secondary text-foreground",
          )}
        >
          <div className="flex items-center gap-2">
            {isBusyProcessing && <SpeederLoader variant="inline" label="Processing local voice" />}
            <span>
              {voiceError
                ? voiceError
                : voicePhase === "listening"
                  ? "Hands-free active — listening locally (speak naturally)…"
                  : voicePhase === "recording"
                    ? "Recording voice locally…"
                    : voicePhase === "transcribing"
                      ? `Transcribing locally with Whisper (${voiceStatus?.stt.model ?? "small-q5_1"})…`
                      : voicePhase === "thinking"
                        ? "Thinking…"
                        : voicePhase === "speaking"
                          ? "Speaking locally (say something or click Stop to interrupt)…"
                          : "Voice ready."}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {(voicePhase === "listening" || voicePhase === "recording" || voicePhase === "speaking") && (
              <div
                className="h-1.5 w-20 overflow-hidden rounded-full bg-border"
                aria-label="Microphone level"
              >
                <div
                  className="h-full bg-primary transition-all duration-75"
                  style={{ width: `${Math.max(6, Math.round(audioLevel * 100))}%` }}
                />
              </div>
            )}
            {voiceError && (
              <button
                type="button"
                onClick={clearVoiceError}
                className="text-[11px] font-medium text-primary hover:underline"
              >
                Dismiss
              </button>
            )}
          </div>
        </div>
      )}

      {/* Language, Voice & Speed Settings Panel */}
      {settingsOpen && (
        <div
          data-testid="voice-settings-panel"
          className="space-y-3 rounded-lg border border-border bg-background-secondary p-3 text-xs"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="space-y-1">
              <span className="block text-[11px] font-medium text-muted-foreground">
                Input language
              </span>
              <select
                data-testid="voice-input-lang"
                value={preferences.inputLanguage}
                onChange={(e) =>
                  updatePreference("inputLanguage", e.target.value as VoiceInputLanguage)
                }
                className="h-8 w-full rounded-md border border-border bg-card px-2 text-xs text-foreground"
              >
                <option value="auto">Auto Detect (kn / en / hi)</option>
                <option value="kn">Kannada (ಕನ್ನಡ)</option>
                <option value="en">English</option>
                <option value="hi">Hindi (हिन्दी)</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="block text-[11px] font-medium text-muted-foreground">
                Response language
              </span>
              <select
                data-testid="voice-response-lang"
                value={preferences.responseLanguage}
                onChange={(e) =>
                  updatePreference("responseLanguage", e.target.value as VoiceResponseLanguage)
                }
                className="h-8 w-full rounded-md border border-border bg-card px-2 text-xs text-foreground"
              >
                <option value="same">Same as input</option>
                <option value="kn">Kannada (ಕನ್ನಡ)</option>
                <option value="en">English</option>
                <option value="hi">Hindi (हिन्दी)</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="block text-[11px] font-medium text-muted-foreground">
                Speech speed
              </span>
              <select
                data-testid="voice-speed"
                value={preferences.speechSpeed}
                onChange={(e) =>
                  updatePreference("speechSpeed", e.target.value as VoiceSpeechSpeed)
                }
                className="h-8 w-full rounded-md border border-border bg-card px-2 text-xs text-foreground"
              >
                <option value="slow">Slow</option>
                <option value="normal">Normal</option>
                <option value="fast">Fast</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="block text-[11px] font-medium text-muted-foreground">
                Voice
              </span>
              <select
                data-testid="voice-id"
                value={preferences.voiceId}
                onChange={(e) => updatePreference("voiceId", e.target.value)}
                disabled={!ttsReady}
                className="h-8 w-full rounded-md border border-border bg-card px-2 text-xs text-foreground"
              >
                {installedVoices.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-foreground">
              <input
                type="checkbox"
                data-testid="voice-autospeak"
                checked={preferences.autoSpeakResponses}
                onChange={(e) => updatePreference("autoSpeakResponses", e.target.checked)}
                className="h-3.5 w-3.5 rounded border-border accent-primary"
              />
              <span>Speak voice replies automatically</span>
            </label>

            <span className="text-[11px] text-muted-foreground">
              100% local voice: {sttReady ? `Whisper (${voiceStatus?.stt.model ?? "small-q5_1"})` : "STT offline"}{" "}
              · {ttsReady ? `TTS (${voiceStatus?.tts.providers?.join(" + ") ?? "Kokoro ONNX + Mithi Tiny"})` : "TTS offline"}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
