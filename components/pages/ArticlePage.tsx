import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { SaveOnVisit } from '@/components/SavedPages';
import { Note } from '@/components/Trainer';
import { articleHtml, articleLocales, articlesIn, getArticle, photoUrl } from '@/lib/content/blog';
import { gamesByPlayerIn } from '@/lib/content/load';
import { articleToSave } from '@/lib/content/on-demand';
import { getMessages, LOCALES, type Locale } from '@/lib/i18n';
import { routeHref } from '@/lib/i18n/routes';
import { absoluteUrl, pageMetadata, SITE_ORIGIN } from '@/lib/site';

type Params = { params: Promise<{ id: string }> };

export const articleParams = (locale: Locale) => articlesIn(locale).map((a) => ({ id: a.id }));

export async function articleMetadata(locale: Locale, { params }: Params) {
  const { id } = await params;
  const a = getArticle(id, locale);
  if (!a) return pageMetadata(locale, { name: 'blog' }, { title: getMessages(locale).blog.heading });
  const photo = photoUrl(a);
  return pageMetadata(
    locale,
    { name: 'article', id },
    {
      title: a.titulo,
      description: a.resumen,
      locales: articleLocales(id, LOCALES),
      ...(photo && { image: { url: photo, alt: a.fotoAlt ?? a.titulo } }),
    },
  );
}

export default async function ArticlePage({ locale, params }: Params & { locale: Locale }) {
  const { id } = await params;
  const a = getArticle(id, locale);
  if (!a) notFound();
  const t = getMessages(locale).blog;
  const tg = getMessages(locale).games;
  const photo = photoUrl(a);
  const toSave = articleToSave(a, locale);
  const games = gamesByPlayerIn(locale).find((p) => p.player.id === a.jugador)?.games ?? [];
  const url = absoluteUrl(routeHref(locale, { name: 'article', id }));
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: a.titulo,
    description: a.resumen,
    datePublished: a.fecha,
    inLanguage: locale,
    mainEntityOfPage: url,
    author: { '@type': 'Organization', name: getMessages(locale).appName, url: SITE_ORIGIN },
    ...(photo && { image: `${SITE_ORIGIN}${photo}` }),
  };
  return (
    <article className="mx-auto max-w-[680px]">
      {toSave && <SaveOnVisit {...toSave} />}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      <Note className="mt-3">
        <Link href={routeHref(locale, { name: 'blog' })}>{t.heading}</Link> · {t.category[a.categoria]}
      </Note>
      <h1>{a.titulo}</h1>
      <p className="my-3 text-lg text-muted-foreground">{a.resumen}</p>
      {photo && (
        <figure className="my-5">
          <img src={photo} alt={a.fotoAlt} className="mx-auto max-h-[26rem] w-auto max-w-full rounded-lg" />
          <figcaption className="mx-auto mt-2 max-w-[30rem] text-center text-xs text-muted-foreground">{a.fotoPie}</figcaption>
        </figure>
      )}
      <div className="prose article" dangerouslySetInnerHTML={{ __html: articleHtml(a, locale) }} />
      {games.length > 0 && (
        <section className="mt-8 rounded-lg border-2 border-border bg-card px-4 py-3.5">
          <h2>{t.playerGames}</h2>
          <ul className="mt-2">
            {games.map((g) => (
              <li key={g.id} className="border-t border-border">
                <Link
                  href={routeHref(locale, { name: 'game', id: g.id })}
                  className="flex items-center gap-2 py-2.5 no-underline hover:text-(--hover)"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{g.title}</span>
                    <span className="block text-sm text-muted-foreground">
                      {tg.versus(g.white.name, g.black.name)} · {g.place}
                    </span>
                  </span>
                  <ChevronRight className="size-5 shrink-0" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="mt-6">
        <Link href={routeHref(locale, { name: 'blog' })}>{t.allArticles}</Link>
      </p>
    </article>
  );
}
