// ---------------------------------------------------------------------------
// Fill these in after creating your Firebase / Google Cloud project.
// Both values are safe to publish: access is controlled by firestore.rules.
// ---------------------------------------------------------------------------

/** Firebase console › Project settings › Your apps › Web app › SDK setup (Config). */
export const firebaseConfig = {
  apiKey: 'AIzaSyD3eh6YS_VRwxM8A6S-HLORsDyhxIquRW8',
  authDomain: 'meet-add-on-test-af0a2.firebaseapp.com',
  projectId: 'meet-add-on-test-af0a2',
  storageBucket: 'meet-add-on-test-af0a2.firebasestorage.app',
  messagingSenderId: '550968855611',
  appId: '1:550968855611:web:dc89220fa650d67b7fa01e',
};

/**
 * Google Cloud console › Dashboard › "Project number" (digits only, NOT the project ID).
 * Must be the project that holds the Meet add-on deployment.
 */
export const CLOUD_PROJECT_NUMBER = '550968855611';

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

/** Student join page (works on any device, no add-on needed), e.g. https://user.github.io/repo/ */
export const JOIN_URL = new URL(import.meta.env.BASE_URL, window.location.origin).toString();

/** Join link with the code filled in, e.g. https://user.github.io/repo/?c=ABCD */
export function joinLink(code: string): string {
  return `${JOIN_URL}?c=${encodeURIComponent(code)}`;
}
