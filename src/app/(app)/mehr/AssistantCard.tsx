'use client';

import { useTransition } from 'react';
import { useT } from '@/i18n/client';
import { disconnectAssistantsAction } from '../../actions';

/** Claude / ChatGPT connected through the MCP connector, with a button to cut them off. */
export function AssistantCard({ connections }: { connections: { name: string; since: string }[] }) {
  const t = useT();
  const [pending, start] = useTransition();
  return (
    <div className="card space-y-2">
      <div className="font-semibold text-navy">{t('KI-Assistent (Claude, ChatGPT)')}</div>
      {connections.length === 0 ? (
        <p className="text-sm text-charcoal-muted">{t('Kein Assistent verbunden. Anleitung bei der Leitung.')}</p>
      ) : (
        <>
          <ul className="text-sm">
            {connections.map((c) => (
              <li key={c.name + c.since}>
                {c.name} <span className="text-charcoal-muted">· {t('seit')} {c.since}</span>
              </li>
            ))}
          </ul>
          <button className="btn-secondary w-full" disabled={pending} onClick={() => start(() => disconnectAssistantsAction())}>
            {t('Alle Assistenten trennen')}
          </button>
        </>
      )}
    </div>
  );
}
