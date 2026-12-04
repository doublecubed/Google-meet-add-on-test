import './styles.css';
import type { Unsubscribe } from 'firebase/firestore';
import { isConfigured, JOIN_URL } from './config';
import { ensureUser } from './firebase';
import { createMainStageClient, inMeet, readSessionId, sessionIdFromUrl } from './meet';
import { castVote, watchSession, watchVotes, type Session, type Votes } from './polls';
import { describeError, errorBox, h, mount, resultsList } from './ui';

const root = document.getElementById('app')!;

let uid = '';
let sessionId = '';
let session: Session | null = null;
let votes: Votes | null = null;
let votesPollId: string | null = null;
let unsubVotes: Unsubscribe | null = null;
let voting = false;
let error = '';

void main();

async function main(): Promise<void> {
  if (!isConfigured) {
    mount(root, errorBox('Not configured yet: fill in src/config.ts.'));
    return;
  }
  mount(root, h('p', { class: 'muted center' }, 'Connecting…'));
  let id: string | null;
  try {
    uid = (await ensureUser()).uid;
    id = inMeet ? await readSessionId(await createMainStageClient()) : sessionIdFromUrl();
  } catch (err) {
    mount(root, errorBox(`Could not start: ${describeError(err)}`));
    return;
  }
  if (!id) {
    mount(root, h('p', { class: 'muted center' }, 'No live poll session. The teacher starts one from the side panel.'));
    return;
  }
  sessionId = id;
  watchSession(
    sessionId,
    (s) => {
      session = s;
      syncVotes();
      render();
    },
    (err) => {
      error = describeError(err);
      render();
    },
  );
}

function syncVotes(): void {
  const poll = session?.currentPoll ?? null;
  if (poll?.id === votesPollId) return;
  unsubVotes?.();
  unsubVotes = null;
  votes = null;
  votesPollId = poll?.id ?? null;
  if (poll) {
    unsubVotes = watchVotes(
      sessionId,
      poll,
      uid,
      (v) => {
        votes = v;
        render();
      },
      (err) => {
        error = describeError(err);
        render();
      },
    );
  }
}

/** Inside Meet: tell everyone how students on tablets/phones can join (visible if the teacher presents it). */
function joinStrip(): HTMLElement | false {
  const code = session?.code;
  if (!inMeet || !code) return false;
  const site = JOIN_URL.replace(/^https?:\/\//, '').replace(/\/$/, '');
  return h(
    'p',
    { class: 'join-strip' },
    'On a tablet or phone? Go to ',
    h('strong', {}, site),
    ' and enter code ',
    h('strong', { class: 'code' }, code),
  );
}

function render(): void {
  const poll = session?.currentPoll ?? null;
  if (!poll) {
    mount(
      root,
      h('div', { class: 'stage' }, h('p', { class: 'muted center big' }, 'Waiting for the teacher to start a poll…')),
      joinStrip(),
      error && errorBox(error),
    );
    return;
  }
  const open = poll.status === 'open';
  const hint = !open
    ? 'Voting is closed. Final results:'
    : votes?.mine != null
      ? 'Thanks! You can change your vote until voting closes.'
      : 'Tap an answer to vote.';

  mount(
    root,
    h(
      'div',
      { class: 'stage' },
      h(
        'div',
        { class: 'live-head' },
        h('span', { class: `badge ${poll.status}` }, open ? 'Live poll' : 'Closed'),
        h('span', { class: 'muted' }, `${votes?.total ?? 0} vote(s)`),
      ),
      h('h1', { class: 'question big' }, poll.question),
      h('p', { class: 'muted' }, hint),
      resultsList(poll, votes, {
        disabled: !open || voting,
        onVote: (i) => void vote(poll.id, i),
      }),
      error && errorBox(error),
    ),
    joinStrip(),
  );
}

async function vote(pollId: string, optionIndex: number): Promise<void> {
  voting = true;
  error = '';
  render();
  try {
    await castVote(sessionId, pollId, uid, optionIndex);
  } catch (err) {
    error = `Vote not saved: ${describeError(err)}`;
  } finally {
    voting = false;
    render();
  }
}
