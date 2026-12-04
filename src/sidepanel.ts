import './styles.css';
import type { MeetSidePanelClient } from '@googleworkspace/meet-addons/meet.addons';
import type { Unsubscribe } from 'firebase/firestore';
import { isConfigured, joinLink, MAIN_STAGE_URL } from './config';
import { ensureUser } from './firebase';
import {
  createSidePanelClient,
  encodeStartingData,
  inMeet,
  readSessionId,
  sessionIdFromUrl,
  setSessionIdInUrl,
} from './meet';
import {
  claimCode,
  createSession,
  MAX_OPTION_LENGTH,
  MAX_OPTIONS,
  MAX_QUESTION_LENGTH,
  MIN_OPTIONS,
  newId,
  setPollStatus,
  startPoll,
  watchSession,
  watchVotes,
  type Poll,
  type Session,
  type Votes,
} from './polls';
import { describeError, errorBox, h, mount, resultsList } from './ui';

const root = document.getElementById('app')!;

let uid = '';
let client: MeetSidePanelClient | null = null;
let sessionId: string | null = null;
let session: Session | null = null;
let votes: Votes | null = null;
let votesPollId: string | null = null;
let unsubVotes: Unsubscribe | null = null;
let claimingCode = false;
let shownCode: string | null = null;

// Regions that update independently, so live vote updates never wipe the form.
const liveRegion = h('section', { class: 'card live', ariaLive: 'polite' });
const shareRegion = h('section', { class: 'card share' });
const formRegion = h('section', { class: 'card' });
const statusLine = h('p', { class: 'status', role: 'status' });
const footer = h('footer', { class: 'footer' });

void main();

async function main(): Promise<void> {
  if (!isConfigured) {
    mount(root, errorBox('Not configured yet: fill in src/config.ts (Firebase config and Cloud project number).'));
    return;
  }
  mount(root, h('p', { class: 'muted' }, 'Connecting…'));
  try {
    uid = (await ensureUser()).uid;
    if (inMeet) {
      client = await createSidePanelClient();
      sessionId = await readSessionId(client);
    } else {
      sessionId = sessionIdFromUrl();
    }
  } catch (err) {
    mount(root, errorBox(`Could not start: ${describeError(err)}`));
    return;
  }

  if (sessionId) {
    attachSession(sessionId);
  } else {
    renderTeacherShell();
  }
}

/** Subscribes to the session doc and decides between teacher and student view. */
function attachSession(id: string): void {
  sessionId = id;
  let firstSnapshot = true;
  watchSession(
    id,
    (s) => {
      session = s;
      if (firstSnapshot) {
        firstSnapshot = false;
        if (s && s.ownerUid !== uid) {
          renderStudentView();
          return;
        }
        renderTeacherShell();
      }
      if (s && s.ownerUid !== uid) return; // student view is static
      if (s && !s.code) void ensureCode();
      syncVotes();
      renderShare();
      renderLive();
      renderFooter();
    },
    (err) => setStatus(describeError(err), true),
  );
}

function syncVotes(): void {
  const poll = session?.currentPoll ?? null;
  if (poll?.id === votesPollId) return;
  unsubVotes?.();
  unsubVotes = null;
  votes = null;
  votesPollId = poll?.id ?? null;
  if (poll && sessionId) {
    unsubVotes = watchVotes(
      sessionId,
      poll,
      uid,
      (v) => {
        votes = v;
        renderLive();
      },
      (err) => setStatus(describeError(err), true),
    );
  }
}

// ---------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------

function renderStudentView(): void {
  mount(
    root,
    h('h1', {}, 'Live Poll'),
    h(
      'section',
      { class: 'card' },
      h('p', {}, 'Your teacher is running a live poll.'),
      h('p', { class: 'muted' }, 'Vote on the main stage. This panel is only for the teacher.'),
    ),
  );
}

function renderTeacherShell(): void {
  renderForm();
  renderLive();
  renderFooter();
  renderShare();
  mount(root, h('h1', {}, 'Live Poll'), liveRegion, shareRegion, formRegion, statusLine, footer);
}

function renderLive(): void {
  const poll = session?.currentPoll ?? null;
  if (!poll) {
    mount(
      liveRegion,
      h('h2', {}, 'Current poll'),
      h('p', { class: 'muted' }, 'No poll running. Create one below.'),
    );
    return;
  }
  const open = poll.status === 'open';
  mount(
    liveRegion,
    h(
      'div',
      { class: 'live-head' },
      h('h2', {}, 'Current poll'),
      h('span', { class: `badge ${poll.status}` }, open ? 'Open' : 'Closed'),
    ),
    h('p', { class: 'question' }, poll.question),
    resultsList(poll, votes),
    h('p', { class: 'muted' }, `${votes?.total ?? 0} vote(s)`),
    h(
      'button',
      {
        type: 'button',
        class: open ? 'secondary' : 'primary',
        onclick: () => void toggleStatus(poll),
      },
      open ? 'Close voting' : 'Reopen voting',
    ),
  );
}

/** "Share with students": join code + link for students outside Meet (tablets, phones, no add-on). */
function renderShare(): void {
  const code = session?.code ?? null;
  shareRegion.hidden = !sessionId;
  if (code === shownCode && shareRegion.childElementCount) return; // keep copy feedback intact
  shownCode = code;
  if (!code) {
    mount(shareRegion, h('h2', {}, 'Share with students'), h('p', { class: 'muted' }, 'Preparing join code…'));
    return;
  }
  const link = joinLink(code);
  const linkField = h('input', { type: 'text', value: link, readOnly: true, ariaLabel: 'Student link' });
  linkField.onfocus = () => linkField.select();
  const feedback = h('span', { class: 'muted small', role: 'status' });
  const copyBtn = h(
    'button',
    {
      type: 'button',
      class: 'primary',
      onclick: async () => {
        try {
          await navigator.clipboard.writeText(link);
          feedback.textContent = 'Copied! Paste it into the Meet chat.';
        } catch {
          // Clipboard access can be blocked inside the Meet iframe: let the teacher copy manually.
          linkField.focus();
          linkField.select();
          feedback.textContent = 'Press Ctrl+C (Cmd+C on Mac) to copy, then paste into the Meet chat.';
        }
      },
    },
    'Copy student link',
  );
  mount(
    shareRegion,
    h('h2', {}, 'Share with students'),
    h('p', { class: 'muted small' }, 'For tablets, phones, or anyone without the add-on. They tap the link in the chat, or open the site and type the code.'),
    h('p', { class: 'join-code', ariaLabel: `Join code ${code.split('').join(' ')}` }, code),
    linkField,
    h('div', { class: 'row' }, copyBtn, feedback),
  );
}

async function ensureCode(): Promise<void> {
  if (claimingCode || !sessionId) return;
  claimingCode = true;
  try {
    await claimCode(sessionId, uid); // the session snapshot then re-renders the share card
  } catch (err) {
    setStatus(`Could not create a join code: ${describeError(err)}`, true);
  } finally {
    claimingCode = false;
  }
}

function renderForm(): void {
  const question = h('textarea', {
    id: 'question',
    rows: 2,
    maxLength: MAX_QUESTION_LENGTH,
    placeholder: 'e.g. Which tense is used in "I have been waiting"?',
    required: true,
  });
  const optionList = h('div', { class: 'option-inputs' });
  const addBtn = h('button', { type: 'button', class: 'link' }, '+ Add option');

  const addOption = (value = ''): void => {
    const input = h('input', {
      type: 'text',
      value,
      maxLength: MAX_OPTION_LENGTH,
      placeholder: `Option ${optionList.children.length + 1}`,
    });
    const remove = h(
      'button',
      {
        type: 'button',
        class: 'icon',
        title: 'Remove option',
        ariaLabel: 'Remove option',
        onclick: () => {
          if (optionList.children.length > MIN_OPTIONS) row.remove();
          refresh();
        },
      },
      '×',
    );
    const row = h('div', { class: 'option-input' }, input, remove);
    optionList.append(row);
    refresh();
  };

  const refresh = (): void => {
    const n = optionList.children.length;
    addBtn.disabled = n >= MAX_OPTIONS;
    optionList.querySelectorAll<HTMLButtonElement>('button.icon').forEach((b) => (b.disabled = n <= MIN_OPTIONS));
  };

  addBtn.onclick = () => {
    addOption();
    (optionList.lastElementChild?.querySelector('input') as HTMLInputElement | null)?.focus();
  };

  const submit = h('button', { type: 'submit', class: 'primary' }, 'Start poll');

  const form = h(
    'form',
    {
      onsubmit: async (e: SubmitEvent) => {
        e.preventDefault();
        const q = question.value.trim();
        const opts = [...optionList.querySelectorAll('input')].map((i) => i.value.trim()).filter(Boolean);
        if (!q) return setStatus('Write a question first.', true);
        if (opts.length < MIN_OPTIONS) return setStatus(`Add at least ${MIN_OPTIONS} options.`, true);
        submit.disabled = true;
        try {
          await launchPoll(q, opts);
          question.value = '';
          optionList.replaceChildren();
          addOption();
          addOption();
          setStatus('Poll is live.');
        } catch (err) {
          setStatus(`Could not start poll: ${describeError(err)}`, true);
        } finally {
          submit.disabled = false;
        }
      },
    },
    h('label', { htmlFor: 'question' }, 'Question'),
    question,
    h('span', { class: 'label' }, 'Options'),
    optionList,
    addBtn,
    submit,
  );

  addOption();
  addOption();
  mount(formRegion, h('h2', {}, 'New poll'), form);
}

function renderFooter(): void {
  const items: (Node | false)[] = [];
  if (!inMeet && sessionId) {
    items.push(
      h(
        'a',
        { href: `${MAIN_STAGE_URL}?session=${encodeURIComponent(sessionId)}`, target: '_blank' },
        'Open main stage (dev mode)',
      ),
    );
  }
  if (client && sessionId) {
    items.push(
      h(
        'button',
        {
          type: 'button',
          class: 'link danger',
          onclick: async () => {
            try {
              await client!.endActivity();
              setStatus('Activity ended.');
            } catch (err) {
              setStatus(describeError(err), true);
            }
          },
        },
        'End activity for everyone',
      ),
    );
  }
  if (!inMeet) items.push(h('p', { class: 'muted small' }, 'Dev mode: not running inside Google Meet.'));
  mount(footer, ...items);
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

async function launchPoll(question: string, options: string[]): Promise<void> {
  if (sessionId) {
    // Activity already running: just swap the poll; every main stage follows along.
    await startPoll(sessionId, question, options);
    return;
  }
  // First poll: create the session, then open the main stage for everyone.
  const id = newId();
  await createSession(id, uid);
  await startPoll(id, question, options);
  if (client) {
    await client.startActivity({
      mainStageUrl: MAIN_STAGE_URL,
      additionalData: encodeStartingData({ sessionId: id }),
    });
  } else {
    setSessionIdInUrl(id);
  }
  attachSession(id);
}

async function toggleStatus(poll: Poll): Promise<void> {
  if (!sessionId) return;
  try {
    await setPollStatus(sessionId, poll, poll.status === 'open' ? 'closed' : 'open');
  } catch (err) {
    setStatus(describeError(err), true);
  }
}

function setStatus(message: string, isError = false): void {
  statusLine.textContent = message;
  statusLine.classList.toggle('error-text', isError);
}
