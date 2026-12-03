import { meet } from '@googleworkspace/meet-addons/meet.addons';
import type {
  ActivityStartingState,
  MeetMainStageClient,
  MeetSidePanelClient,
} from '@googleworkspace/meet-addons/meet.addons';
import { CLOUD_PROJECT_NUMBER } from './config';

/**
 * Meet always loads add-on pages in an iframe. Opened directly in a browser tab
 * we are in "dev mode": no Meet SDK, and the session id travels in ?session=.
 */
export const inMeet = window.self !== window.top;

/** What we put in ActivityStartingState.additionalData. */
export interface StartingData {
  sessionId: string;
}

let sessionPromise: ReturnType<typeof meet.addon.createAddonSession> | undefined;
function addonSession() {
  sessionPromise ??= meet.addon.createAddonSession({ cloudProjectNumber: CLOUD_PROJECT_NUMBER });
  return sessionPromise;
}

export async function createSidePanelClient(): Promise<MeetSidePanelClient> {
  return (await addonSession()).createSidePanelClient();
}

export async function createMainStageClient(): Promise<MeetMainStageClient> {
  return (await addonSession()).createMainStageClient();
}

/** Reads our session id from the activity starting state, if an activity is running. */
export async function readSessionId(
  client: MeetSidePanelClient | MeetMainStageClient,
): Promise<string | null> {
  let state: ActivityStartingState;
  try {
    state = await client.getActivityStartingState();
  } catch {
    return null; // no activity in progress
  }
  return parseStartingData(state.additionalData)?.sessionId ?? null;
}

function parseStartingData(raw: string | undefined): StartingData | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as Partial<StartingData>;
    return typeof data.sessionId === 'string' ? { sessionId: data.sessionId } : null;
  } catch {
    return null;
  }
}

export function encodeStartingData(data: StartingData): string {
  return JSON.stringify(data);
}

/** Dev mode helpers: session id in the page URL. */
export function sessionIdFromUrl(): string | null {
  return new URLSearchParams(window.location.search).get('session');
}

export function setSessionIdInUrl(sessionId: string): void {
  const url = new URL(window.location.href);
  url.searchParams.set('session', sessionId);
  window.history.replaceState(null, '', url);
}
