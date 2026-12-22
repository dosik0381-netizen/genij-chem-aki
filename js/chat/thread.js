import { useEffect, useRef, useState } from '../../vendor/preact-hooks.js';
import { loadThread, useLoad, useNearEnd } from '../data.js';
import { html } from '../html.js';
import { useStore } from '../store.js';
import { ErrorNotice, Loading } from '../ui/basics.js';
import { Message } from './message.js';

/** The conversation. `keepPlace` is called before older messages appear above. */
export function Thread({ chatId, keepPlace }) {
  const { loading, error, reload } = useLoad(() => loadThread(chatId), [chatId]);
  const thread = useStore((s) => s.threads[chatId]);
  const messages = useStore((s) => s.messages);
  const [older, setOlder] = useState({ loading: false, error: null });
  const top = useRef(null);

  const loadOlder = async () => {
    setOlder({ loading: true, error: null });
    try {
      await loadThread(chatId, { older: true, beforeChange: keepPlace });
      setOlder({ loading: false, error: null });
    } catch (problem) {
      setOlder({ loading: false, error: problem });
    }
  };
  useNearEnd(top, loadOlder, Boolean(thread?.hasMore) && !older.loading && !older.error);
  useEffect(() => setOlder({ loading: false, error: null }), [chatId]);

  const items = (thread?.ids ?? []).map((id) => messages[id]).filter(Boolean);
  if (items.length === 0) {
    if (error) return html`<div class="thread"><${ErrorNotice} error=${error} onRetry=${reload} /></div>`;
    return loading ? html`<${Loading} label="Открываю чат" />` : null;
  }
  return html`<div class="thread" role="log" aria-label="Переписка">
    <div ref=${top} class="thread__top">
      ${older.loading ? html`<${Loading} label="Загружаю раньше" />` : null}
      ${older.error ? html`<${ErrorNotice} error=${older.error} onRetry=${loadOlder} />` : null}
    </div>
    ${items.map((message, i) => html`<${Message} key=${message.id} message=${message} last=${i === items.length - 1} />`)}
    ${error ? html`<${ErrorNotice} error=${error} onRetry=${reload} />` : null}
  </div>`;
}
