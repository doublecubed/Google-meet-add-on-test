// Security-rules tests. Run with: npm run test:rules  (starts the Firestore emulator; needs Java)
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, test } from 'node:test';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';

let env;
const poll = { id: 'p1', question: 'Q?', options: ['A', 'B', 'C'], status: 'open' };

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-live-poll',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  });
});
after(() => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled((ctx) =>
    setDoc(doc(ctx.firestore(), 'sessions/s1'), { ownerUid: 'teacher', createdAt: new Date(), currentPoll: poll }),
  );
});

const as = (uid) => env.authenticatedContext(uid).firestore();
const vote = (db, uid, optionIndex, pollId = 'p1') =>
  setDoc(doc(db, `sessions/s1/polls/${pollId}/votes/${uid}`), { optionIndex, votedAt: serverTimestamp() });

test('unauthenticated users cannot read sessions', async () => {
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'sessions/s1')));
});

test('signed-in users can read sessions', async () => {
  await assertSucceeds(getDoc(doc(as('student'), 'sessions/s1')));
});

test('teacher can create a session for themselves only', async () => {
  const db = as('teacher');
  await assertSucceeds(setDoc(doc(db, 'sessions/s2'), { ownerUid: 'teacher', createdAt: serverTimestamp(), currentPoll: null }));
  await assertFails(setDoc(doc(db, 'sessions/s3'), { ownerUid: 'someone-else', createdAt: serverTimestamp(), currentPoll: null }));
});

test('session creation rejects invalid polls', async () => {
  const db = as('teacher');
  const bad = { ...poll, options: ['only one'] };
  await assertFails(setDoc(doc(db, 'sessions/s4'), { ownerUid: 'teacher', createdAt: serverTimestamp(), currentPoll: bad }));
});

test('owner can change the current poll; others cannot', async () => {
  await assertSucceeds(updateDoc(doc(as('teacher'), 'sessions/s1'), { currentPoll: { ...poll, status: 'closed' } }));
  await assertFails(updateDoc(doc(as('student'), 'sessions/s1'), { currentPoll: { ...poll, status: 'closed' } }));
});

test('owner cannot transfer ownership', async () => {
  await assertFails(updateDoc(doc(as('teacher'), 'sessions/s1'), { ownerUid: 'student' }));
});

test('student can vote for themselves and change their vote', async () => {
  const db = as('student');
  await assertSucceeds(vote(db, 'student', 0));
  await assertSucceeds(vote(db, 'student', 2));
});

test('student cannot vote as someone else', async () => {
  await assertFails(vote(as('student'), 'other-student', 0));
});

test('vote index must be in range and an integer', async () => {
  const db = as('student');
  await assertFails(vote(db, 'student', 3));
  await assertFails(vote(db, 'student', -1));
  await assertFails(vote(db, 'student', 1.5));
});

test('cannot vote on a poll that is not current', async () => {
  await assertFails(vote(as('student'), 'student', 0, 'old-poll'));
});

test('cannot vote once the poll is closed', async () => {
  await updateDoc(doc(as('teacher'), 'sessions/s1'), { currentPoll: { ...poll, status: 'closed' } });
  await assertFails(vote(as('student'), 'student', 0));
});

test('votes cannot be deleted', async () => {
  const { deleteDoc } = await import('firebase/firestore');
  await assertSucceeds(vote(as('student'), 'student', 0));
  await assertFails(deleteDoc(doc(as('student'), 'sessions/s1/polls/p1/votes/student')));
});

// --- Join codes -------------------------------------------------------------
const code = (db, id, data = {}) =>
  setDoc(doc(db, `codes/${id}`), { sessionId: 's1', ownerUid: 'teacher', createdAt: serverTimestamp(), ...data });

test('owner can reserve a code for their session and store it on the session', async () => {
  const db = as('teacher');
  await assertSucceeds(code(db, 'ABCD'));
  await assertSucceeds(updateDoc(doc(db, 'sessions/s1'), { code: 'ABCD' }));
});

test('others cannot reserve a code for a session they do not own', async () => {
  await assertFails(code(as('student'), 'ABCD', { ownerUid: 'student' }));
  await assertFails(code(as('student'), 'ABCD'));
});

test('codes must be 4 letters without I or O', async () => {
  const db = as('teacher');
  await assertFails(code(db, 'ABC'));
  await assertFails(code(db, 'ABCO'));
  await assertFails(code(db, 'abcd'));
});

test('existing codes cannot be overwritten or deleted', async () => {
  const { deleteDoc } = await import('firebase/firestore');
  await assertSucceeds(code(as('teacher'), 'ABCD'));
  await assertFails(code(as('teacher'), 'ABCD'));
  await assertFails(deleteDoc(doc(as('teacher'), 'codes/ABCD')));
});

test('session can only point at a code reserved for it', async () => {
  await env.withSecurityRulesDisabled((ctx) =>
    setDoc(doc(ctx.firestore(), 'codes/WXYZ'), { sessionId: 'other', ownerUid: 'teacher', createdAt: new Date() }),
  );
  await assertFails(updateDoc(doc(as('teacher'), 'sessions/s1'), { code: 'WXYZ' }));
  await assertFails(updateDoc(doc(as('teacher'), 'sessions/s1'), { code: 'NONE' }));
});

test('signed-in users can look up a code but not list them', async () => {
  const { collection, getDocs } = await import('firebase/firestore');
  await assertSucceeds(code(as('teacher'), 'ABCD'));
  await assertSucceeds(getDoc(doc(as('student'), 'codes/ABCD')));
  await assertFails(getDocs(collection(as('student'), 'codes')));
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'codes/ABCD')));
});
