'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/Icon';
import { useT } from '@/i18n/client';

/**
 * Shares the week's PDF as a file through the phone's own share menu (WhatsApp, Telegram, Mail, …):
 * only the file goes out, no text and no link. Where a browser cannot share files, it downloads the
 * PDF instead. The file is loaded in advance, because iPhones only allow sharing right after the tap.
 * `version` changes whenever the plan changes (a shift added, a holiday entered …): the PDF is then
 * loaded again, so the newest plan is shared. It is also reloaded when the page comes back into view.
 */
export function SharePdfButton({ url, fileName, version }: { url: string; fileName: string; version: string }) {
  const t = useT();
  const file = useRef<File | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'busy' | 'failed'>('loading');

  const load = async (): Promise<File> => {
    if (file.current) return file.current;
    const res = await fetch(url, { credentials: 'same-origin', cache: 'no-store' });
    if (!res.ok) throw new Error(String(res.status));
    file.current = new File([await res.blob()], fileName, { type: 'application/pdf' });
    return file.current;
  };

  const reload = () => {
    file.current = null;
    setState('loading');
    load().then(
      () => setState('ready'),
      () => setState('failed'),
    );
  };

  // a new week, site or any change to the plan means a new file
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(reload, [url, fileName, version]);

  // the plan may have been changed on another device meanwhile
  useEffect(() => {
    const onShow = () => {
      if (document.visibilityState === 'visible') reload();
    };
    document.addEventListener('visibilitychange', onShow);
    return () => document.removeEventListener('visibilitychange', onShow);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, fileName]);

  const download = (f: File) => {
    const href = URL.createObjectURL(f);
    const a = document.createElement('a');
    a.href = href;
    a.download = f.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(href), 10_000);
  };

  const share = async () => {
    setState('busy');
    try {
      const f = await load();
      if (navigator.canShare?.({ files: [f] })) {
        try {
          await navigator.share({ files: [f] });
        } catch (e) {
          // closing the share menu is not an error; anything else falls back to a download
          if ((e as DOMException)?.name !== 'AbortError') download(f);
        }
      } else {
        download(f);
      }
      setState('ready');
    } catch {
      setState('failed');
    }
  };

  return (
    <div className="space-y-1">
      <button type="button" className="btn-primary flex w-full items-center justify-center gap-2" disabled={state === 'loading' || state === 'busy'} onClick={share}>
        <Icon name="share" className="h-5 w-5" />
        {state === 'loading' ? t('PDF wird vorbereitet …') : t('PDF teilen (WhatsApp, Mail …)')}
      </button>
      {state === 'failed' && <p role="alert" className="text-sm text-danger-500">{t('Das PDF konnte nicht geladen werden. Bitte erneut versuchen.')}</p>}
    </div>
  );
}
