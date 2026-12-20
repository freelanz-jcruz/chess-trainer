import Link from 'next/link';
import { Note } from '@/components/Trainer';
import { gamesByPlayerIn } from '@/lib/content/load';
import { getMessages, type Locale } from '@/lib/i18n';
import { routeHref } from '@/lib/i18n/routes';
import { pageMetadata } from '@/lib/site';

export function gamesMetadata(locale: Locale) {
  const t = getMessages(locale).games;
  return pageMetadata(locale, { name: 'games' }, { title: t.heading, description: t.description });
}

/** Índice de partidas famosas, agrupadas por jugador. */
export default function GamesPage({ locale }: { locale: Locale }) {
  const t = getMessages(locale).games;
  return (
    <>
      <h1>{t.heading}</h1>
      <p className="my-4 text-muted-foreground">{t.intro}</p>
      <ul className="my-4 grid gap-6">
        {gamesByPlayerIn(locale).map(({ player, games }) => (
          <li key={player.id} className="rounded-lg border-2 border-border bg-card px-4 py-3.5">
            <h2>
              {player.name} <span className="text-sm font-normal text-muted-foreground">{player.years}</span>
            </h2>
            <p className="my-3.5 text-sm text-muted-foreground">{player.summary}</p>
            <ul className="mt-2">
              {games.map((g) => (
                <li key={g.id} className="border-t border-border py-2.5">
                  <Link
                    className="text-[1.0rem] font-medium no-underline hover:text-(--hover)"
                    href={routeHref(locale, { name: 'game', id: g.id })}
                  >
                    {g.title}
                  </Link>
                  <Note>
                    {t.versus(g.white.name, g.black.name)} · {g.place} · {g.opening}
                  </Note>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </>
  );
}
