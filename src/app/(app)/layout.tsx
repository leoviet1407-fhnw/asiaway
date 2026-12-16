import Link from 'next/link';
import { canSeeProject, isAdmin, isOrderer, roleLabel } from '@/domain/roles';
import { requirePrincipal } from '@/server/auth/current';
import { db } from '@/server/db';
import { listLocations } from '@/server/services/catalog-service';
import { logoutAction } from '../actions';
import { Logo } from '@/components/Logo';
import { LanguageSwitch } from '@/i18n/LanguageSwitch';
import { NavLinks } from '@/components/NavLinks';
import { getT } from '@/i18n/server';

export const dynamic = 'force-dynamic';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const t = await getT();
  const p = await requirePrincipal();
  const locations = await listLocations(await db());
  const scope = p.grants
    .map((g) => `${t(roleLabel(g.role))}${g.locationId ? ` · ${locations.find((l) => l.id === g.locationId)?.shortName ?? g.locationId}` : ''}`)
    .join(', ');
  const links = [
    { href: '/', label: t('Start'), icon: 'home' as const },
    { href: '/bestellungen', label: t('Bestellen'), icon: 'cart' as const },
    { href: '/wareneingang', label: t('Eingang'), icon: 'scan' as const },
    { href: '/tagesabschluss', label: t('Abschluss'), icon: 'receipt' as const },
    { href: '/dienstplan', label: t('Dienstplan'), icon: 'users' as const },
  ];
  const more = [
    { href: '/artikel', label: t('Artikel'), icon: 'box' as const },
    ...(isOrderer(p) || isAdmin(p) ? [{ href: '/lieferanten', label: t('Lieferanten'), icon: 'truck' as const }] : []),
    ...(isAdmin(p) ? [{ href: '/konten', label: t('Konten'), icon: 'users' as const }] : []),
    ...(canSeeProject(p) ? [{ href: '/projekt', label: t('Projekt SumUp'), icon: 'check' as const }] : []),
    { href: '/mehr', label: t('Mehr'), icon: 'more' as const },
  ];
  return (
    <div className="min-h-screen pb-20 md:pb-0">
      <header className="sticky top-0 z-30 bg-navy text-white">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-2">
          <Link href="/" className="flex shrink-0 items-center gap-2" aria-label={t('AsiaWay Staff – Start')}>
            <Logo variant="white" className="h-6" />
            <span className="hidden text-sm text-white/70 sm:inline">{t('Staff')}</span>
          </Link>
          <nav className="ml-6 hidden md:block">
            <NavLinks links={[...links, ...more]} variant="top" />
          </nav>
          <div className="ml-auto flex items-center gap-1 text-right sm:gap-2">
            <div className="hidden leading-tight sm:block">
              <div className="text-sm font-semibold">{p.name}</div>
              <div className="text-xs text-white/60">{scope}</div>
            </div>
            <LanguageSwitch dark />
            <form action={logoutAction}>
              <button className="btn min-h-0 whitespace-nowrap px-2 py-1.5 text-sm text-white hover:bg-white/10 sm:px-3" title={t('Abmelden')}>
                {t('Abmelden')}
              </button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-4">{children}</main>
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-surface-line bg-white pb-[env(safe-area-inset-bottom)] md:hidden">
        <NavLinks links={[...links, { href: '/mehr', label: t('Mehr'), icon: 'more' as const }]} variant="bottom" />
      </nav>
    </div>
  );
}
