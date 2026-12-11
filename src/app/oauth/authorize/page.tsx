import { redirect } from 'next/navigation';
import { Logo } from '@/components/Logo';
import { isPlanner } from '@/domain/roles';
import { getT } from '@/i18n/server';
import { OAuthError, checkAuthorizeRequest } from '@/server/auth/oauth';
import { currentPrincipal } from '@/server/auth/current';
import { db } from '@/server/db';
import { Decision } from './Decision';

export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  const t = await getT();
  return { title: t('KI-Assistent verbinden') };
}

type Params = Record<string, string | undefined>;

/** Step 2 of connecting Claude / ChatGPT: the person signs in and agrees. */
export default async function AuthorizePage({ searchParams }: { searchParams: Promise<Params> }) {
  const t = await getT();
  const q = await searchParams;
  const request = {
    clientId: q.client_id ?? '',
    redirectUri: q.redirect_uri ?? '',
    codeChallenge: q.code_challenge ?? '',
    codeChallengeMethod: q.code_challenge_method ?? '',
    responseType: q.response_type ?? '',
    state: q.state ?? '',
  };
  const p = await currentPrincipal();
  if (!p) {
    const here = `/oauth/authorize?${new URLSearchParams(Object.entries(q).filter((e): e is [string, string] => typeof e[1] === 'string')).toString()}`;
    redirect(`/login?next=${encodeURIComponent(here)}`);
  }
  let clientName = '';
  let problem: string | null = null;
  try {
    clientName = (await checkAuthorizeRequest(await db(), request)).name;
  } catch (error) {
    if (!(error instanceof OAuthError)) throw error;
    problem = error.description;
  }
  const planner = isPlanner(p);
  return (
    <main className="flex min-h-screen items-center justify-center bg-navy p-4">
      <div className="w-full max-w-sm">
        <Logo variant="white" className="mb-6 h-12" />
        <div className="space-y-4 rounded-btn bg-white p-6 shadow-2xl">
          <h1 className="h-site">{t('KI-Assistent verbinden')}</h1>
          {problem ? (
            <p role="alert" className="rounded-btn bg-danger-50 p-3 text-sm text-danger-500">{t('Diese Anfrage ist ungültig:')} {problem}</p>
          ) : (
            <>
              <p className="text-sm">
                <strong>{clientName}</strong> {t('möchte auf AsiaWay Staff zugreifen, angemeldet als')} <strong>{p.name}</strong>.
              </p>
              <div className="rounded-btn bg-surface-sunken p-3 text-sm">
                <div className="mb-1 font-semibold text-navy">{t('Der Assistent kann:')}</div>
                <ul className="list-disc space-y-0.5 pl-5">
                  <li>{t('Ihre Schichten, Stunden und Ferien lesen')}</li>
                  <li>{t('Ferien und Schichtänderungen anfragen')}</li>
                  {planner && <li>{t('Dienstpläne lesen und Entwürfe planen (nicht veröffentlichen)')}</li>}
                </ul>
                <p className="mt-2 text-xs text-charcoal-muted">{t('Er hat genau Ihre Rechte in der App. Trennen können Sie ihn jederzeit unter Mehr.')}</p>
              </div>
              <Decision request={request} />
            </>
          )}
        </div>
      </div>
    </main>
  );
}
