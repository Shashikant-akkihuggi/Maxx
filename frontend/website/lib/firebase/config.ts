import type { FirebaseOptions } from "firebase/app";

/** Required Vite environment variable keys for Firebase Web initialization. */
export const REQUIRED_FIREBASE_ENV_KEYS = [
  "VITE_FIREBASE_API_KEY",
  "VITE_FIREBASE_AUTH_DOMAIN",
  "VITE_FIREBASE_PROJECT_ID",
  "VITE_FIREBASE_STORAGE_BUCKET",
  "VITE_FIREBASE_MESSAGING_SENDER_ID",
  "VITE_FIREBASE_APP_ID",
] as const;

export type RequiredFirebaseEnvKey = (typeof REQUIRED_FIREBASE_ENV_KEYS)[number];
export type OptionalFirebaseEnvKey = "VITE_FIREBASE_MEASUREMENT_ID";
export type FirebaseEnvKey = RequiredFirebaseEnvKey | OptionalFirebaseEnvKey;

export type FirebaseEnvInput = Partial<Record<FirebaseEnvKey, unknown>>;

export interface FirebaseWebConfig extends FirebaseOptions {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  measurementId?: string;
}

/** Raised when required Firebase environment configuration is missing or blank. */
export class FirebaseConfigError extends Error {
  readonly missingKeys: readonly RequiredFirebaseEnvKey[];

  constructor(missingKeys: readonly RequiredFirebaseEnvKey[]) {
    super(
      `Missing required Firebase environment configuration: ${missingKeys.join(", ")}. ` +
        "Set these variables in `.env.local` (see `.env.example`).",
    );
    this.name = "FirebaseConfigError";
    this.missingKeys = missingKeys;
  }
}

function readTrimmedEnvValue(env: FirebaseEnvInput, key: FirebaseEnvKey): string {
  const raw = env[key];
  return typeof raw === "string" ? raw.trim() : "";
}

function defaultEnv(): FirebaseEnvInput {
  return (import.meta.env ?? {}) as FirebaseEnvInput;
}

/**
 * Reads and validates the Firebase Web SDK configuration from Vite environment
 * variables. Throws `FirebaseConfigError` if any required variable is missing.
 */
export function readFirebaseConfig(env: FirebaseEnvInput = defaultEnv()): FirebaseWebConfig {
  const missingKeys = REQUIRED_FIREBASE_ENV_KEYS.filter(
    (key) => readTrimmedEnvValue(env, key).length === 0,
  );

  if (missingKeys.length > 0) {
    throw new FirebaseConfigError(missingKeys);
  }

  const config: FirebaseWebConfig = {
    apiKey: readTrimmedEnvValue(env, "VITE_FIREBASE_API_KEY"),
    authDomain: readTrimmedEnvValue(env, "VITE_FIREBASE_AUTH_DOMAIN"),
    projectId: readTrimmedEnvValue(env, "VITE_FIREBASE_PROJECT_ID"),
    storageBucket: readTrimmedEnvValue(env, "VITE_FIREBASE_STORAGE_BUCKET"),
    messagingSenderId: readTrimmedEnvValue(env, "VITE_FIREBASE_MESSAGING_SENDER_ID"),
    appId: readTrimmedEnvValue(env, "VITE_FIREBASE_APP_ID"),
  };

  const measurementId = readTrimmedEnvValue(env, "VITE_FIREBASE_MEASUREMENT_ID");
  if (measurementId.length > 0) {
    config.measurementId = measurementId;
  }

  return config;
}

/** Returns true when all required Firebase environment variables are present. */
export function isFirebaseConfigured(env: FirebaseEnvInput = defaultEnv()): boolean {
  return REQUIRED_FIREBASE_ENV_KEYS.every((key) => readTrimmedEnvValue(env, key).length > 0);
}

