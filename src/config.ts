// ---------------------------------------------------------------------------
// Fill these in after creating your Firebase / Google Cloud project.
// Both values are safe to publish: access is controlled by firestore.rules.
// ---------------------------------------------------------------------------

/** Firebase console › Project settings › Your apps › Web app › SDK setup (Config). */
export const firebaseConfig = {
  apiKey: 'REPLACE_ME',
  authDomain: 'REPLACE_ME.firebaseapp.com',
  projectId: 'REPLACE_ME',
  storageBucket: 'REPLACE_ME.firebasestorage.app',
  messagingSenderId: 'REPLACE_ME',
  appId: 'REPLACE_ME',
};

/**
 * Google Cloud console › Dashboard › "Project number" (digits only, NOT the project ID).
 * Must be the project that holds the Meet add-on deployment.
 */
export const CLOUD_PROJECT_NUMBER = 'REPLACE_ME';

// ---------------------------------------------------------------------------

/** `npm run dev:emulator`: talk to local Firebase emulators instead of the real project. */
export const useEmulators = import.meta.env.VITE_USE_EMULATORS === 'true';

export const isConfigured =
  useEmulators ||
  (!firebaseConfig.apiKey.includes('REPLACE_ME') && !CLOUD_PROJECT_NUMBER.includes('REPLACE_ME'));

/** Absolute URL of the main stage page, e.g. https://user.github.io/repo/mainstage.html */
export const MAIN_STAGE_URL = new URL(
  `${import.meta.env.BASE_URL}mainstage.html`,
  window.location.origin,
).toString();
