// Firestore data model (see firestore.rules for what each user may write):
//
//   sessions/{sessionId}                         one per Meet activity
//     ownerUid:    string   – the teacher who started the activity
//     createdAt:   timestamp
//     currentPoll: Poll | null
//
//     code:        string?  – short join code for students outside Meet (see codes/)
//
//   codes/{CODE}                                 short join code -> session (create-only)
//     sessionId, ownerUid, createdAt
//
//   sessions/{sessionId}/polls/{pollId}/votes/{uid}
//     optionIndex: number   – doc id is the voter's uid, so one vote per person
//     votedAt:     timestamp

import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from './firebase';

export const MIN_OPTIONS = 2;
export const MAX_OPTIONS = 6;
export const MAX_QUESTION_LENGTH = 300;
export const MAX_OPTION_LENGTH = 100;

export type PollStatus = 'open' | 'closed';

export interface Poll {
  id: string;
  question: string;
  options: string[];
  status: PollStatus;
}

export interface Session {
  ownerUid: string;
  currentPoll: Poll | null;
  code?: string;
}

/** Join codes: 4 letters, no I or O (easily confused with 1 and 0). Must match firestore.rules. */
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const CODE_LENGTH = 4;

export function normalizeCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z]/g, '');
}

function randomCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  return [...bytes].map((b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
}

/**
 * Reserves a fresh join code for the session and stores it on the session doc.
 * Codes are create-only in the rules, so a taken code fails and we try another.
 */
export async function claimCode(sessionId: string, ownerUid: string): Promise<string> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = randomCode();
    try {
      await setDoc(doc(db, 'codes', code), { sessionId, ownerUid, createdAt: serverTimestamp() });
    } catch (err) {
      lastErr = err; // most likely already taken
      continue;
    }
    await updateDoc(doc(db, 'sessions', sessionId), { code });
    return code;
  }
  throw lastErr instanceof Error ? lastErr : new Error('Could not reserve a join code.');
}

/** Looks up the session for a join code; null if the code doesn't exist. */
export async function resolveCode(code: string): Promise<string | null> {
  const snap = await getDoc(doc(db, 'codes', code));
  const id = snap.exists() ? snap.get('sessionId') : null;
  return typeof id === 'string' ? id : null;
}

/** Short random id, safe for document ids. */
export function newId(): string {
  return crypto.randomUUID().replaceAll('-', '').slice(0, 20);
}

export async function createSession(sessionId: string, ownerUid: string): Promise<void> {
  await setDoc(doc(db, 'sessions', sessionId), {
    ownerUid,
    createdAt: serverTimestamp(),
    currentPoll: null,
  });
}

/** Replaces the session's current poll with a new, open one. */
export async function startPoll(
  sessionId: string,
  question: string,
  options: string[],
): Promise<Poll> {
  const poll: Poll = { id: newId(), question, options, status: 'open' };
  await updateDoc(doc(db, 'sessions', sessionId), { currentPoll: poll });
  return poll;
}

export async function setPollStatus(sessionId: string, poll: Poll, status: PollStatus): Promise<void> {
  await updateDoc(doc(db, 'sessions', sessionId), { currentPoll: { ...poll, status } });
}

export async function castVote(
  sessionId: string,
  pollId: string,
  uid: string,
  optionIndex: number,
): Promise<void> {
  await setDoc(doc(db, 'sessions', sessionId, 'polls', pollId, 'votes', uid), {
    optionIndex,
    votedAt: serverTimestamp(),
  });
}

export function watchSession(
  sessionId: string,
  onChange: (session: Session | null) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  return onSnapshot(
    doc(db, 'sessions', sessionId),
    (snap) => onChange(snap.exists() ? (snap.data() as Session) : null),
    onError,
  );
}

export interface Votes {
  /** Number of votes per option index. */
  counts: number[];
  total: number;
  /** Option index the given user voted for, if any. */
  mine: number | null;
}

export function watchVotes(
  sessionId: string,
  poll: Poll,
  uid: string,
  onChange: (votes: Votes) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  return onSnapshot(
    collection(db, 'sessions', sessionId, 'polls', poll.id, 'votes'),
    (snap) => {
      const counts = poll.options.map(() => 0);
      let mine: number | null = null;
      snap.forEach((d) => {
        const i = d.get('optionIndex');
        if (typeof i === 'number' && i >= 0 && i < counts.length) counts[i]++;
        if (d.id === uid) mine = i;
      });
      onChange({ counts, total: snap.size, mine });
    },
    onError,
  );
}
