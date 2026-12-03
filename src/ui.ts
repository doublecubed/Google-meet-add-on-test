import type { Poll, Votes } from './polls';

type Child = Node | string | null | undefined | false;

/** Tiny element builder. Text is always set via text nodes, never innerHTML. */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> & { class?: string; dataset?: Record<string, string> } = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  const { class: className, dataset, ...rest } = props;
  if (className) el.className = className;
  if (dataset) Object.assign(el.dataset, dataset);
  Object.assign(el, rest);
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child);
  }
  return el;
}

export function mount(root: HTMLElement, ...children: Child[]): void {
  root.replaceChildren(...children.filter((c): c is Node | string => !!c));
}

export function errorBox(message: string): HTMLElement {
  return h('div', { class: 'error', role: 'alert' }, message);
}

export function describeError(err: unknown): string {
  if (err instanceof Error) {
    const code = (err as { code?: string }).code;
    if (code === 'permission-denied') return 'Permission denied by the server.';
    if (code === 'auth/operation-not-allowed')
      return 'Anonymous sign-in is disabled. Enable it in Firebase console › Authentication › Sign-in method.';
    return err.message;
  }
  return String(err);
}

/** Results list: one row per option with a bar, count and percentage. */
export function resultsList(
  poll: Poll,
  votes: Votes | null,
  opts: { onVote?: (index: number) => void; disabled?: boolean } = {},
): HTMLElement {
  const total = votes?.total ?? 0;
  return h(
    'ol',
    { class: 'results' },
    ...poll.options.map((label, i) => {
      const count = votes?.counts[i] ?? 0;
      const pct = total ? Math.round((count / total) * 100) : 0;
      const mine = votes?.mine === i;
      const bar = h('span', { class: 'bar' });
      bar.style.width = `${pct}%`;
      const inner = [
        bar,
        h('span', { class: 'label' }, label),
        mine && h('span', { class: 'mine-tag' }, 'Your vote'),
        h('span', { class: 'count' }, `${count} · ${pct}%`),
      ];
      const row = opts.onVote
        ? h(
            'button',
            {
              type: 'button',
              class: `option${mine ? ' mine' : ''}`,
              disabled: !!opts.disabled,
              onclick: () => opts.onVote!(i),
            },
            ...inner,
          )
        : h('div', { class: `option static${mine ? ' mine' : ''}` }, ...inner);
      return h('li', {}, row);
    }),
  );
}
