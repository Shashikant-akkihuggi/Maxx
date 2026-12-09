import { getApp, getApps, initializeApp } from "firebase/app";
import type { FirebaseApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import type { Auth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import type { Firestore } from "firebase/firestore";

import { readFirebaseConfig } from "./config";
import type { FirebaseEnvInput } from "./config";

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let cachedDb: Firestore | null = null;

/**
 * Initializes and returns the singleton Firebase App instance.
 * Ensures `initializeApp` is invoked at most once per runtime.
 */
export function getFirebaseApp(env?: FirebaseEnvInput): FirebaseApp {
  if (cachedApp) return cachedApp;

  if (getApps().length > 0) {
    cachedApp = getApp();
    return cachedApp;
  }

  const config = readFirebaseConfig(env);
  cachedApp = initializeApp(config);
  return cachedApp;
}

/** Returns the singleton Firebase Auth instance bound to the MAX Firebase App. */
export function getFirebaseAuth(env?: FirebaseEnvInput): Auth {
  if (!cachedAuth) {
    cachedAuth = getAuth(getFirebaseApp(env));
  }
  return cachedAuth;
}

/** Returns the singleton Cloud Firestore instance bound to the MAX Firebase App. */
export function getFirebaseDb(env?: FirebaseEnvInput): Firestore {
  if (!cachedDb) {
    cachedDb = getFirestore(getFirebaseApp(env));
  }
  return cachedDb;
}

