// Firestore data model (see firestore.rules for what each user may write):
//
//   sessions/{sessionId}                         one per Meet activity
//     ownerUid:    string   – the teacher who started the activity
//     createdAt:   timestamp
//     currentPoll: Poll | null
//
//   sessions/{sessionId}/polls/{pollId}/votes/{uid}
//     optionIndex: number   – doc id is the voter's uid, so one vote per person
//     votedAt:     timestamp

import {
  collection,
  doc,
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
