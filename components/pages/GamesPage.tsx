import Link from 'next/link';
import { DownloadAll } from '@/components/SavedPages';
import { Note } from '@/components/Trainer';
import { articleForPlayer, thumbUrl } from '@/lib/content/blog';
import { gamesByPlayerIn } from '@/lib/content/load';
import { onDemandIn } from '@/lib/content/on-demand';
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
  const players = gamesByPlayerIn(locale).map((p) => ({ ...p, bio: articleForPlayer(p.player.id, locale) }));
  return (
    <>
      <h1>{t.heading}</h1>
      <p className="my-4 text-muted-foreground">{t.intro}</p>
      <DownloadAll pages={onDemandIn(locale)} />
      <ul className="my-4 grid gap-6">
        {players.map(({ player, games, bio }) => (
          <li key={player.id} className="rounded-lg border-2 border-border bg-card px-4 py-3.5">
            <div className="flex items-center gap-3">
              {bio?.foto && (
                <img
                  src={thumbUrl(bio)}
                  alt=""
                  loading="lazy"
                  width={48}
                  height={48}
                  className="size-12 shrink-0 rounded-full object-cover object-top"
                />
              )}
              <h2 className="m-0">
                {player.name} <span className="text-sm font-normal text-muted-foreground">{player.years}</span>
              </h2>
            </div>
            <p className="my-3.5 text-sm text-muted-foreground">{player.summary}</p>
            {bio && (
              <p className="my-3.5 text-sm">
                {/* Sin precarga en lo que no está instalado: al recorrer la lista no debe descargarse nada. */}
                <Link href={routeHref(locale, { name: 'article', id: bio.id })} prefetch={bio.sinConexion === 'true' ? undefined : false}>
                  {getMessages(locale).blog.biography(player.name)}
                </Link>
              </p>
            )}
            <ul className="mt-2">
              {games.map((g) => (
                <li key={g.id} className="border-t border-border py-2.5">
                  <Link
                    className="text-[1.0rem] font-medium no-underline hover:text-(--hover)"
                    href={routeHref(locale, { name: 'game', id: g.id })}
                    prefetch={g.offline ? undefined : false}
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
