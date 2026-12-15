import { useCallback, useEffect, useRef, useState } from "react";

import {
  getCurrentUserIdToken,
  probeVoiceStatus,
  synthesizeVoiceSpeech,
  transcribeVoiceAudio,
} from "@/workspace/ai-coach/services/ai-coach.service";
import {
  loadVoicePreferences,
  saveVoicePreferences,
} from "@/workspace/ai-coach/services/voice-prefs.service";
import type {
  AiCoachTurnOutcome,
  AskCoachStreamOptions,
} from "@/workspace/ai-coach/hooks/useAiCoach";
import type {
  VoiceLanguageCode,
  VoicePreferences,
  VoiceStatusResponse,
} from "@/workspace/ai-coach/types/ai-coach.types";
import { OrderedAudioQueue, base64WavToBlob } from "@/workspace/ai-coach/utils/audio-queue";
import { computeFrameRms, encodePcm16WavBlob } from "@/workspace/ai-coach/utils/wav-encoder";

export type VoiceMode = "idle" | "ptt" | "hands_free";
export type VoicePhase =
  | "idle"
  | "listening"
  | "recording"
  | "transcribing"
  | "thinking"
  | "speaking"
  | "error";

const BUFFER_SIZE = 2048;
const SPEECH_RMS_THRESHOLD = 0.018;
const BARGE_IN_RMS_THRESHOLD = 0.048;
const ONSET_FRAMES_REQUIRED = 2;
const BARGE_IN_FRAMES_REQUIRED = 3;
const END_SILENCE_MS = 950;
const MAX_UTTERANCE_MS = 18000;
const PRE_ROLL_FRAME_LIMIT = 8;

function formatMicrophoneError(err: unknown): string {
  if (err instanceof DOMException) {
    if (err.name === "NotAllowedError" || err.name === "SecurityError") {
      return "Microphone permission was denied. Allow microphone access in browser settings or continue typing.";
    }
    if (err.name === "NotFoundError" || err.name === "DevicesNotFoundError") {
      return "No microphone device was detected on this system.";
    }
    if (err.name === "NotReadableError") {
      return "Microphone is busy in another application. Close the other app and try again.";
    }
  }
  return "Could not access microphone. Check audio permissions and try again.";
}

export interface UseVoiceConversationResult {
  voiceStatus: VoiceStatusResponse | null;
  preferences: VoicePreferences;
  updatePreference: <K extends keyof VoicePreferences>(key: K, value: VoicePreferences[K]) => void;
  voiceMode: VoiceMode;
  voicePhase: VoicePhase;
  audioLevel: number;
  lastDetectedLanguage: VoiceLanguageCode | null;
  lastLanguageUncertain: boolean;
  voiceError: string | null;
  speakingTurnId: string | null;
  clearVoiceError: () => void;
  refreshVoiceStatus: () => Promise<void>;
  startPushToTalk: () => Promise<void>;
  stopPushToTalk: () => void;
  toggleHandsFree: () => Promise<void>;
  stopSpeaking: () => void;
  speakReply: (turnId: string, text: string, language?: VoiceLanguageCode) => Promise<void>;
  stopAllVoice: () => void;
}

export function useVoiceConversation(params: {
  uid: string | null;
  workspaceId: string;
  askCoachStream: (
    prompt: string,
    options?: AskCoachStreamOptions,
  ) => Promise<AiCoachTurnOutcome | null>;
}): UseVoiceConversationResult {
  const { uid, workspaceId, askCoachStream } = params;

  const [voiceStatus, setVoiceStatus] = useState<VoiceStatusResponse | null>(null);
  const [preferences, setPreferences] = useState<VoicePreferences>(() =>
    loadVoicePreferences(uid),
  );
  const [voiceMode, setVoiceMode] = useState<VoiceMode>("idle");
  const [voicePhase, setVoicePhase] = useState<VoicePhase>("idle");
  const [audioLevel, setAudioLevel] = useState(0);
  const [lastDetectedLanguage, setLastDetectedLanguage] = useState<VoiceLanguageCode | null>(null);
  const [lastLanguageUncertain, setLastLanguageUncertain] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [speakingTurnId, setSpeakingTurnId] = useState<string | null>(null);

  const prefsRef = useRef(preferences);
  prefsRef.current = preferences;
  const modeRef = useRef<VoiceMode>(voiceMode);
  modeRef.current = voiceMode;
  const phaseRef = useRef<VoicePhase>(voicePhase);
  phaseRef.current = voicePhase;

  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const zeroGainRef = useRef<GainNode | null>(null);

  const preRollRef = useRef<Float32Array[]>([]);
  const capturedChunksRef = useRef<Float32Array[]>([]);
  const speechActiveRef = useRef(false);
  const consecutiveSpeechRef = useRef(0);
  const consecutiveBargeInRef = useRef(0);
  const silenceStartMsRef = useRef<number>(0);
  const captureStartMsRef = useRef<number>(0);
  const processingLockRef = useRef(false);

  const audioQueueRef = useRef<OrderedAudioQueue>(new OrderedAudioQueue());
  const streamAbortRef = useRef<AbortController | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    setPreferences(loadVoicePreferences(uid));
  }, [uid]);

  const refreshVoiceStatus = useCallback(async () => {
    const status = await probeVoiceStatus();
    if (mountedRef.current) {
      setVoiceStatus(status);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void refreshVoiceStatus();
    return () => {
      mountedRef.current = false;
    };
  }, [refreshVoiceStatus]);

  const updatePreference = useCallback(
    <K extends keyof VoicePreferences>(key: K, value: VoicePreferences[K]) => {
      setPreferences((prev) => {
        const next = { ...prev, [key]: value };
        saveVoicePreferences(uid, next);
        return next;
      });
    },
    [uid],
  );

  const resetPostPlaybackPhase = useCallback(() => {
    if (!mountedRef.current) return;
    setSpeakingTurnId(null);
    if (modeRef.current === "hands_free" && streamRef.current) {
      speechActiveRef.current = false;
      capturedChunksRef.current = [];
      consecutiveSpeechRef.current = 0;
      consecutiveBargeInRef.current = 0;
      setVoicePhase("listening");
    } else if (phaseRef.current === "speaking") {
      setVoicePhase("idle");
    }
  }, []);

  const interruptPlaybackOnly = useCallback(() => {
    if (streamAbortRef.current) {
      streamAbortRef.current.abort();
      streamAbortRef.current = null;
    }
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
      ttsAbortRef.current = null;
    }
    audioQueueRef.current.stop();
    if (mountedRef.current) {
      setSpeakingTurnId(null);
    }
  }, []);

  const teardownMic = useCallback(() => {
    if (processorRef.current) {
      processorRef.current.onaudioprocess = null;
      try {
        processorRef.current.disconnect();
      } catch {
        // ignore disconnect errors
      }
      processorRef.current = null;
    }
    if (sourceNodeRef.current) {
      try {
        sourceNodeRef.current.disconnect();
      } catch {
        // ignore
      }
      sourceNodeRef.current = null;
    }
    if (zeroGainRef.current) {
      try {
        zeroGainRef.current.disconnect();
      } catch {
        // ignore
      }
      zeroGainRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
    preRollRef.current = [];
    capturedChunksRef.current = [];
    speechActiveRef.current = false;
    consecutiveSpeechRef.current = 0;
    consecutiveBargeInRef.current = 0;
    if (mountedRef.current) {
      setAudioLevel(0);
    }
  }, []);

  const stopAllVoice = useCallback(() => {
    interruptPlaybackOnly();
    teardownMic();
    processingLockRef.current = false;
    setVoiceMode("idle");
    setVoicePhase("idle");
  }, [interruptPlaybackOnly, teardownMic]);

  const stopSpeaking = useCallback(() => {
    interruptPlaybackOnly();
    resetPostPlaybackPhase();
    if (modeRef.current === "idle") {
      setVoicePhase("idle");
    }
  }, [interruptPlaybackOnly, resetPostPlaybackPhase]);

  useEffect(() => {
    return () => {
      interruptPlaybackOnly();
      teardownMic();
    };
  }, [interruptPlaybackOnly, teardownMic]);

  const playSynthesizedReply = useCallback(
    async (
      turnId: string,
      text: string,
      language: VoiceLanguageCode | undefined,
      resumeHandsFreeAfter: boolean,
    ) => {
      const clean = text.trim();
      if (!clean) {
        if (resumeHandsFreeAfter && modeRef.current === "hands_free") {
          setVoicePhase("listening");
        } else if (modeRef.current !== "ptt") {
          setVoicePhase("idle");
        }
        return;
      }

      const idToken = uid ? await getCurrentUserIdToken() : null;
      if (!idToken) {
        setVoiceError("Sign in to synthesize local voice output.");
        return;
      }

      interruptPlaybackOnly();
      const abort = new AbortController();
      ttsAbortRef.current = abort;
      setSpeakingTurnId(turnId);
      setVoicePhase("speaking");

      const currentPrefs = prefsRef.current;
      const explicitLang =
        currentPrefs.responseLanguage !== "same"
          ? currentPrefs.responseLanguage
          : language;

      const ttsResult = await synthesizeVoiceSpeech({
        idToken,
        request: {
          workspaceId,
          text: clean,
          language: explicitLang,
          voice: currentPrefs.voiceId,
          speed: currentPrefs.speechSpeed,
        },
        signal: abort.signal,
      });

      if (!mountedRef.current || abort.signal.aborted) {
        return;
      }

      if (!ttsResult.ok) {
        setSpeakingTurnId(null);
        if (!ttsResult.aborted) {
          setVoiceError(ttsResult.error);
        }
        resetPostPlaybackPhase();
        return;
      }

      await new Promise<void>((resolve) => {
        audioQueueRef.current.resetForNewTurn();
        audioQueueRef.current.configure({
          onStart: () => {
            if (mountedRef.current) setVoicePhase("speaking");
          },
          onDrain: () => {
            resetPostPlaybackPhase();
            resolve();
          },
        });
        audioQueueRef.current.enqueue(ttsResult.audioBlob);
        audioQueueRef.current.markStreamComplete();
      });
    },
    [interruptPlaybackOnly, resetPostPlaybackPhase, uid, workspaceId],
  );

  const speakReply = useCallback(
    async (turnId: string, text: string, language?: VoiceLanguageCode) => {
      setVoiceError(null);
      await playSynthesizedReply(
        turnId,
        text,
        language,
        modeRef.current === "hands_free",
      );
    },
    [playSynthesizedReply],
  );

  const processCapturedAudio = useCallback(
    async (chunks: Float32Array[], sampleRate: number, keepMicOpen: boolean) => {
      if (processingLockRef.current) return;
      processingLockRef.current = true;

      try {
        if (!uid) {
          setVoiceError("Sign in to use MAX voice commands.");
          setVoicePhase("error");
          return;
        }
        const idToken = await getCurrentUserIdToken();
        if (!idToken) {
          setVoiceError("Session expired. Sign in again to use voice.");
          setVoicePhase("error");
          return;
        }

        const wavBlob = encodePcm16WavBlob(chunks, sampleRate);
        if (wavBlob.size < 4500) {
          if (keepMicOpen && modeRef.current === "hands_free") {
            setVoicePhase("listening");
          } else {
            setVoiceError("Recording was too brief. Hold or speak clearly to transcribe.");
            setVoiceMode("idle");
            setVoicePhase("idle");
          }
          return;
        }

        setVoicePhase("transcribing");
        setVoiceError(null);
        const currentPrefs = prefsRef.current;
        const stt = await transcribeVoiceAudio({
          idToken,
          workspaceId,
          language: currentPrefs.inputLanguage,
          audioBlob: wavBlob,
          filename: "max-voice.wav",
        });

        if (!mountedRef.current) return;
        if (!stt.ok) {
          setVoiceError(stt.error);
          if (keepMicOpen && modeRef.current === "hands_free") {
            setVoicePhase("listening");
          } else {
            setVoiceMode("idle");
            setVoicePhase("error");
          }
          return;
        }

        setLastDetectedLanguage(stt.data.detectedLanguage);
        setLastLanguageUncertain(stt.data.languageUncertain);

        setVoicePhase("thinking");
        const resolvedInputLang =
          currentPrefs.inputLanguage === "auto"
            ? stt.data.detectedLanguage
            : currentPrefs.inputLanguage;

        const streamAbort = new AbortController();
        streamAbortRef.current = streamAbort;
        let audioDrainPromise: Promise<void> | null = null;
        let resolveAudioDrain: (() => void) | null = null;

        audioQueueRef.current.resetForNewTurn();
        audioQueueRef.current.configure({
          onStart: () => {
            if (mountedRef.current) {
              setVoicePhase("speaking");
            }
          },
          onDrain: () => {
            resolveAudioDrain?.();
            resolveAudioDrain = null;
          },
        });

        const outcome = await askCoachStream(stt.data.text, {
          inputLanguage: resolvedInputLang,
          responseLanguage: currentPrefs.responseLanguage,
          speechUncertain: stt.data.transcriptUncertain || stt.data.languageUncertain,
          interactionMode: "voice",
          voice: currentPrefs.voiceId,
          speed: currentPrefs.speechSpeed,
          autoSpeak: currentPrefs.autoSpeakResponses,
          signal: streamAbort.signal,
          onAudioChunk: ({ turnId, wavBase64 }) => {
            if (!mountedRef.current || streamAbort.signal.aborted) return;
            setSpeakingTurnId(turnId);
            if (!audioDrainPromise) {
              audioDrainPromise = new Promise<void>((res) => {
                resolveAudioDrain = res;
              });
            }
            audioQueueRef.current.enqueue(base64WavToBlob(wavBase64));
          },
        });

        if (!mountedRef.current || streamAbort.signal.aborted) {
          audioQueueRef.current.stop();
          return;
        }

        if (!outcome || !outcome.replyText.trim()) {
          audioQueueRef.current.markStreamComplete();
          setVoicePhase(keepMicOpen && modeRef.current === "hands_free" ? "listening" : "idle");
          return;
        }

        if (outcome.streamAudioDelivered && audioDrainPromise) {
          audioQueueRef.current.markStreamComplete();
          await audioDrainPromise;
          if (mountedRef.current && !streamAbort.signal.aborted) {
            resetPostPlaybackPhase();
          }
          return;
        }

        // Action execution / navigation replies execute client Firestore first, then speak once saved
        if (currentPrefs.autoSpeakResponses) {
          await playSynthesizedReply(
            outcome.turnId,
            outcome.replyText,
            outcome.responseLanguage,
            keepMicOpen,
          );
        } else {
          setVoicePhase(keepMicOpen && modeRef.current === "hands_free" ? "listening" : "idle");
        }
      } finally {
        if (streamAbortRef.current) {
          streamAbortRef.current = null;
        }
        processingLockRef.current = false;
      }
    },
    [askCoachStream, playSynthesizedReply, resetPostPlaybackPhase, uid, workspaceId],
  );

  const ensureMicPipeline = useCallback(
    async (mode: "ptt" | "hands_free") => {
      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        throw new Error("Browser audio capture (getUserMedia) is not supported in this browser.");
      }
      if (streamRef.current && audioCtxRef.current && processorRef.current) {
        return;
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      });
      streamRef.current = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;

      const source = ctx.createMediaStreamSource(stream);
      sourceNodeRef.current = source;

      const processor = ctx.createScriptProcessor(BUFFER_SIZE, 1, 1);
      processorRef.current = processor;

      const zeroGain = ctx.createGain();
      zeroGain.gain.value = 0;
      zeroGainRef.current = zeroGain;

      processor.onaudioprocess = (event) => {
        const input = event.inputBuffer.getChannelData(0);
        const frame = new Float32Array(input.length);
        frame.set(input);
        const rms = computeFrameRms(frame);
        if (mountedRef.current) {
          setAudioLevel(Math.min(1, rms * 10));
        }

        const now = performance.now();
        const activeMode = modeRef.current;
        const activePhase = phaseRef.current;

        if (activeMode === "ptt" && activePhase === "recording") {
          capturedChunksRef.current.push(frame);
          if (now - captureStartMsRef.current >= MAX_UTTERANCE_MS) {
            const chunks = capturedChunksRef.current;
            const rate = ctx.sampleRate;
            capturedChunksRef.current = [];
            speechActiveRef.current = false;
            teardownMic();
            setVoiceMode("idle");
            void processCapturedAudio(chunks, rate, false);
          }
          return;
        }

        if (activeMode !== "hands_free") {
          return;
        }

        // Barge-in detection while assistant is speaking or streaming TTS
        const canBargeIn =
          activePhase === "speaking" ||
          (activePhase === "thinking" && streamAbortRef.current !== null);
        if (canBargeIn) {
          if (rms >= BARGE_IN_RMS_THRESHOLD) {
            consecutiveBargeInRef.current += 1;
            if (consecutiveBargeInRef.current >= BARGE_IN_FRAMES_REQUIRED) {
              interruptPlaybackOnly();
              consecutiveBargeInRef.current = 0;
              speechActiveRef.current = true;
              silenceStartMsRef.current = 0;
              captureStartMsRef.current = now;
              capturedChunksRef.current = [...preRollRef.current, frame];
              preRollRef.current = [];
              setVoicePhase("recording");
            }
          } else {
            consecutiveBargeInRef.current = 0;
            preRollRef.current.push(frame);
            if (preRollRef.current.length > PRE_ROLL_FRAME_LIMIT) {
              preRollRef.current.shift();
            }
          }
          return;
        }

        if (activePhase === "transcribing" || activePhase === "thinking") {
          return;
        }

        if (!speechActiveRef.current) {
          preRollRef.current.push(frame);
          if (preRollRef.current.length > PRE_ROLL_FRAME_LIMIT) {
            preRollRef.current.shift();
          }
          if (rms >= SPEECH_RMS_THRESHOLD) {
            consecutiveSpeechRef.current += 1;
            if (consecutiveSpeechRef.current >= ONSET_FRAMES_REQUIRED) {
              speechActiveRef.current = true;
              silenceStartMsRef.current = 0;
              captureStartMsRef.current = now;
              capturedChunksRef.current = [...preRollRef.current];
              preRollRef.current = [];
              setVoicePhase("recording");
            }
          } else {
            consecutiveSpeechRef.current = 0;
          }
          return;
        }

        capturedChunksRef.current.push(frame);
        if (rms >= SPEECH_RMS_THRESHOLD) {
          silenceStartMsRef.current = 0;
        } else if (silenceStartMsRef.current === 0) {
          silenceStartMsRef.current = now;
        }

        const silenceElapsed =
          silenceStartMsRef.current > 0 ? now - silenceStartMsRef.current : 0;
        const totalElapsed = now - captureStartMsRef.current;

        if (silenceElapsed >= END_SILENCE_MS || totalElapsed >= MAX_UTTERANCE_MS) {
          const chunks = capturedChunksRef.current;
          const rate = ctx.sampleRate;
          capturedChunksRef.current = [];
          speechActiveRef.current = false;
          consecutiveSpeechRef.current = 0;
          silenceStartMsRef.current = 0;
          void processCapturedAudio(chunks, rate, true);
        }
      };

      source.connect(processor);
      processor.connect(zeroGain);
      zeroGain.connect(ctx.destination);
      if (mode === "ptt") {
        captureStartMsRef.current = performance.now();
      }
    },
    [interruptPlaybackOnly, processCapturedAudio, teardownMic],
  );

  const startPushToTalk = useCallback(async () => {
    setVoiceError(null);
    interruptPlaybackOnly();
    if (modeRef.current === "hands_free") {
      teardownMic();
    }
    capturedChunksRef.current = [];
    preRollRef.current = [];
    speechActiveRef.current = true;
    captureStartMsRef.current = performance.now();
    setVoiceMode("ptt");
    setVoicePhase("recording");
    try {
      await ensureMicPipeline("ptt");
    } catch (err) {
      teardownMic();
      setVoiceMode("idle");
      setVoicePhase("error");
      setVoiceError(formatMicrophoneError(err));
    }
  }, [ensureMicPipeline, interruptPlaybackOnly, teardownMic]);

  const stopPushToTalk = useCallback(() => {
    if (modeRef.current !== "ptt" || phaseRef.current !== "recording") return;
    const chunks = capturedChunksRef.current;
    const sampleRate = audioCtxRef.current?.sampleRate ?? 16000;
    teardownMic();
    setVoiceMode("idle");
    void processCapturedAudio(chunks, sampleRate, false);
  }, [processCapturedAudio, teardownMic]);

  const toggleHandsFree = useCallback(async () => {
    setVoiceError(null);
    if (modeRef.current === "hands_free") {
      stopAllVoice();
      return;
    }
    interruptPlaybackOnly();
    teardownMic();
    setVoiceMode("hands_free");
    setVoicePhase("listening");
    try {
      await ensureMicPipeline("hands_free");
    } catch (err) {
      teardownMic();
      setVoiceMode("idle");
      setVoicePhase("error");
      setVoiceError(formatMicrophoneError(err));
    }
  }, [ensureMicPipeline, interruptPlaybackOnly, stopAllVoice, teardownMic]);

  return {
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
    clearVoiceError: () => setVoiceError(null),
    refreshVoiceStatus,
    startPushToTalk,
    stopPushToTalk,
    toggleHandsFree,
    stopSpeaking,
    speakReply,
    stopAllVoice,
  };
}
