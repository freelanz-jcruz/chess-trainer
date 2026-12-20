import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { articlesIn, photoUrl } from '@/lib/content/blog';
import { getMessages, type Locale } from '@/lib/i18n';
import { routeHref } from '@/lib/i18n/routes';
import { pageMetadata } from '@/lib/site';

export function blogMetadata(locale: Locale) {
  const t = getMessages(locale).blog;
  return pageMetadata(locale, { name: 'blog' }, { title: t.heading, description: t.description });
}

/** Listado de artículos, del más reciente al más antiguo. */
export default function BlogPage({ locale }: { locale: Locale }) {
  const t = getMessages(locale).blog;
  return (
    <>
      <h1>{t.heading}</h1>
      <p className="my-4 text-muted-foreground">{t.intro}</p>
      <ul className="my-4 grid gap-4">
        {articlesIn(locale).map((a) => (
          <li key={a.id}>
            <Link
              href={routeHref(locale, { name: 'article', id: a.id })}
              prefetch={a.sinConexion === 'true' ? undefined : false}
              className="flex items-center gap-4 rounded-lg border-2 border-border bg-card p-4 text-foreground no-underline hover:border-primary"
            >
              {a.foto && (
                <img src={photoUrl(a)} alt="" loading="lazy" className="size-24 shrink-0 rounded-md object-cover object-top" />
              )}
              <span className="grid min-w-0 justify-items-start gap-1">
                <Badge variant="muted">{t.category[a.categoria]}</Badge>
                <span className="text-lg font-semibold">{a.titulo}</span>
                <span className="text-sm text-muted-foreground">{a.resumen}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
