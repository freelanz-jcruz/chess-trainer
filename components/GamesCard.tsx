import Link from 'next/link';
import { ChevronRight, Crown } from 'lucide-react';
import { getMessages, type Locale } from '@/lib/i18n';
import { routeHref } from '@/lib/i18n/routes';

/** Entrada a las partidas famosas desde el temario. */
export function GamesCard({ locale }: { locale: Locale }) {
  const t = getMessages(locale).games;
  return (
    <Link
      href={routeHref(locale, { name: 'games' })}
      className="my-4 flex items-center gap-3 rounded-lg border-2 border-border bg-card px-4 py-3.5 text-foreground no-underline hover:border-primary"
    >
      <Crown className="size-6 shrink-0 text-primary" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{t.heading}</span>
        <span className="block text-sm text-muted-foreground">{t.homeText}</span>
      </span>
      <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden />
    </Link>
  );
}
