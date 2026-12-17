import { initializeApp, getApps, type FirebaseApp } from "firebase/app";
import { getAuth, type Auth } from "firebase/auth";
import { getDatabase, type Database } from "firebase/database";
import { getFunctions, type Functions } from "firebase/functions";

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  databaseURL: import.meta.env.VITE_FIREBASE_DATABASE_URL as string | undefined,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined,
  appId: import.meta.env.VITE_FIREBASE_APP_ID as string | undefined,
};

export const firebaseConfigured = Boolean(config.apiKey && config.projectId);

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let database: Database | null = null;
let functions: Functions | null = null;

if (firebaseConfigured) {
  app = getApps().length ? getApps()[0] : initializeApp(config);
  auth = getAuth(app);
  if (config.databaseURL) database = getDatabase(app);
  try {
    functions = getFunctions(app);
  } catch {
    functions = null;
  }
}

// Debug: confirm which Firebase project and database the app uses.
console.info("[firebase] init", {
  projectId: config.projectId ?? null,
  databaseURL: config.databaseURL ?? null,
  authDomain: config.authDomain ?? null,
  realtimeDatabaseConnected: Boolean(database),
  cloudFunctionsConnected: Boolean(functions),
  firestore: "not used (no firebase/firestore import)",
});

export { app, auth, database, functions };
export function getFunctionsBaseUrl(): string {
  return (import.meta.env.VITE_FUNCTIONS_URL as string | undefined) ?? "";
}
