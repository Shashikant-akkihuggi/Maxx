export {
  FirebaseConfigError,
  REQUIRED_FIREBASE_ENV_KEYS,
  isFirebaseConfigured,
  readFirebaseConfig,
} from "./config";
export type {
  FirebaseEnvInput,
  FirebaseEnvKey,
  FirebaseWebConfig,
  OptionalFirebaseEnvKey,
  RequiredFirebaseEnvKey,
} from "./config";
export { getFirebaseApp, getFirebaseAuth, getFirebaseDb } from "./client";

