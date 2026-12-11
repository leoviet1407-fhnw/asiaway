'use client';

import { useState, useTransition } from 'react';
import { useT } from '@/i18n/client';
import type { AuthorizeRequest } from '@/server/auth/oauth';
import { decideAction } from './actions';

export function Decision({ request }: { request: AuthorizeRequest & { state: string } }) {
  const t = useT();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const go = (allow: boolean) =>
    start(async () => {
      const r = await decideAction(request, allow);
      if (r.url) window.location.href = r.url;
      else setError(r.error ?? t('Fehler'));
    });
  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <button className="btn-primary flex-1" disabled={pending} onClick={() => go(true)}>{t('Erlauben')}</button>
        <button className="btn-secondary flex-1" disabled={pending} onClick={() => go(false)}>{t('Ablehnen')}</button>
      </div>
      {error && <p role="alert" className="rounded-btn bg-danger-50 p-2 text-sm text-danger-500">{error}</p>}
    </div>
  );
}
