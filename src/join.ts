// Student join page: works on any device without the Meet add-on.
//   /?c=ABCD  -> look up the code and go straight to the voting page
//   /         -> show a big "enter code" box
import './styles.css';
import { isConfigured, MAIN_STAGE_URL } from './config';
import { ensureUser } from './firebase';
import { CODE_LENGTH, normalizeCode, resolveCode } from './polls';
import { describeError, errorBox, h, mount } from './ui';

const root = document.getElementById('app')!;

void main();

async function main(): Promise<void> {
  if (!isConfigured) {
    mount(root, errorBox('Not configured yet: fill in src/config.ts.'));
    return;
  }
  const fromLink = normalizeCode(new URLSearchParams(window.location.search).get('c') ?? '');
  if (fromLink.length === CODE_LENGTH) {
    mount(root, h('p', { class: 'muted center big' }, 'Joining…'));
    const problem = await join(fromLink);
    renderForm(fromLink, problem);
  } else {
    renderForm();
  }
}

/** Resolves the code and navigates to the voting page; returns an error message on failure. */
async function join(code: string): Promise<string> {
  try {
    await ensureUser();
    const sessionId = await resolveCode(code);
    if (!sessionId) return `There's no poll with code ${code}. Check the code with your teacher.`;
    window.location.replace(`${MAIN_STAGE_URL}?session=${encodeURIComponent(sessionId)}`);
    return '';
  } catch (err) {
    return `Could not join: ${describeError(err)}`;
  }
}

function renderForm(initial = '', problem = ''): void {
  const input = h('input', {
    type: 'text',
    class: 'code-input',
    value: initial,
    maxLength: CODE_LENGTH,
    autocomplete: 'off',
    autocapitalize: 'characters',
    spellcheck: false,
    placeholder: '····',
    ariaLabel: 'Poll code',
  });
  const submit = h('button', { type: 'submit', class: 'primary big-button' }, 'Join');
  const message = h('div', {});
  if (problem) mount(message, errorBox(problem));

  input.oninput = () => {
    input.value = normalizeCode(input.value);
  };

  const form = h(
    'form',
    {
      class: 'join-form',
      onsubmit: async (e: SubmitEvent) => {
        e.preventDefault();
        const code = normalizeCode(input.value);
        if (code.length !== CODE_LENGTH) {
          mount(message, errorBox(`The code has ${CODE_LENGTH} letters.`));
          return;
        }
        submit.disabled = true;
        mount(message);
        const err = await join(code);
        if (err) mount(message, errorBox(err));
        submit.disabled = false;
      },
    },
    h('label', { htmlFor: 'code' }, 'Enter the code from your teacher'),
    input,
    submit,
    message,
  );
  input.id = 'code';

  mount(
    root,
    h(
      'div',
      { class: 'stage join' },
      h('img', { src: `${import.meta.env.BASE_URL}logo.svg`, alt: '', width: 72, height: 72 }),
      h('h1', { class: 'big' }, 'Live Poll'),
      form,
    ),
  );
  if (!initial) input.focus();
}
