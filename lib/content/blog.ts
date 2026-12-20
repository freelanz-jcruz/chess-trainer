import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Marked } from 'marked';
import { z } from 'zod';
import { withBase } from '@/lib/base-path';
import { DEFAULT_LOCALE, type Locale } from '@/lib/i18n';
import { routeHref, type Route } from '@/lib/i18n/routes';
import { famousGames, gamePlayers } from './load';

/**
 * Artículos del blog: un Markdown por idioma, content/blog/<idioma>/<id>.md, con una cabecera `clave: valor`.
 * El español es el original y lleva los datos comunes (categoría, jugador, fecha, foto, `sinConexion`); las
 * traducciones solo repiten los textos. Un artículo sin traducir no aparece en ese idioma.
 *
 * Se lee del disco al compilar: solo para componentes de servidor, tests y herramientas.
 *
 * `sinConexion: true` incluye el artículo en la instalación de la app. Los demás se leen en línea y se guardan
 * al visitarlos (ver tools/build-sw.mjs, que lee esta misma cabecera).
 */
const DIR = join(process.cwd(), 'content', 'blog');

export const BLOG_CATEGORIES = ['jugadores'] as const;

const textSchema = z.object({
  titulo: z.string().min(1),
  resumen: z.string().min(1),
  fotoAlt: z.string().min(1).optional(),
  /** Pie de foto, con su procedencia y licencia. */
  fotoPie: z.string().min(1).optional(),
});
const commonSchema = z.object({
  categoria: z.enum(BLOG_CATEGORIES),
  /** Jugador de content/games/players.json del que trata el artículo: lo enlaza con sus partidas. */
  jugador: z.string().optional(),
  fecha: z.iso.date(),
  sinConexion: z.enum(['true', 'false']).default('false'),
  /** Fichero de public/blog/. */
  foto: z.string().optional(),
});

export type Article = z.infer<typeof textSchema> & z.infer<typeof commonSchema> & { id: string; body: string };

/** Separa la cabecera (`---`) del texto. */
export function parseArticle(source: string): { data: Record<string, string>; body: string } {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(source);
  if (!m) throw new Error('Falta la cabecera entre ---');
  const data: Record<string, string> = {};
  for (const line of m[1].split(/\r?\n/)) {
    if (!line.trim()) continue;
    const at = line.indexOf(':');
    if (at < 1) throw new Error(`Línea de cabecera no válida: ${line}`);
    data[line.slice(0, at).trim()] = line.slice(at + 1).trim();
  }
  return { data, body: m[2].trim() };
}

const ids = (locale: Locale) =>
  existsSync(join(DIR, locale))
    ? readdirSync(join(DIR, locale))
        .filter((f) => f.endsWith('.md'))
        .map((f) => f.slice(0, -3))
    : [];
const read = (locale: Locale, id: string) => parseArticle(readFileSync(join(DIR, locale, `${id}.md`), 'utf8'));

export function getArticle(id: string, locale: Locale): Article | undefined {
  if (!ids(locale).includes(id) || !ids(DEFAULT_LOCALE).includes(id)) return undefined;
  const text = read(locale, id);
  const common = locale === DEFAULT_LOCALE ? text : read(DEFAULT_LOCALE, id);
  try {
    return { id, body: text.body, ...commonSchema.parse(common.data), ...textSchema.parse(text.data) };
  } catch (e) {
    throw new Error(`content/blog/${locale}/${id}.md: ${(e as Error).message}`);
  }
}

/** Artículos de un idioma, del más reciente al más antiguo. */
export function articlesIn(locale: Locale): Article[] {
  return ids(locale)
    .flatMap((id) => getArticle(id, locale) ?? [])
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || a.titulo.localeCompare(b.titulo));
}

/** Idiomas en los que está un artículo (para `hreflang` y el sitemap). */
export const articleLocales = (id: string, locales: readonly Locale[]): Locale[] => locales.filter((l) => getArticle(id, l));

/** Biografía de un jugador, si la hay. */
export function articleForPlayer(player: string | undefined, locale: Locale): Article | undefined {
  return player ? articlesIn(locale).find((a) => a.jugador === player) : undefined;
}

export const photoUrl = (a: Article) => (a.foto ? withBase(`/blog/${a.foto}`) : undefined);

/** Miniatura de la foto (96×96), que sí se instala con la app. Se crea con `npm run thumbs`. */
export const thumbUrl = (a: Article) => (a.foto ? withBase(`/blog/miniaturas/${a.foto}`) : undefined);

/** Enlaces internos del Markdown: `partida:<id>` y `articulo:<id>`. Llevan a la página en el idioma del artículo. */
export function internalRoute(href: string, locale: Locale): Route | null {
  const m = /^(partida|articulo):(.+)$/.exec(href);
  if (!m) return null;
  const [, kind, id] = m;
  if (kind === 'partida' && famousGames.some((f) => f.game.id === id)) return { name: 'game', id };
  if (kind === 'articulo' && ids(locale).includes(id)) return { name: 'article', id };
  throw new Error(`Enlace a ${kind === 'partida' ? 'una partida' : 'un artículo'} que no existe: ${href}`);
}

/** HTML del artículo. El Markdown es contenido propio del repositorio, así que no hace falta sanearlo. */
export function articleHtml(a: Article, locale: Locale): string {
  const md = new Marked({
    renderer: {
      link({ href, tokens }) {
        const text = this.parser.parseInline(tokens);
        const route = internalRoute(href, locale);
        if (route) return `<a href="${withBase(routeHref(locale, route))}">${text}</a>`;
        return `<a href="${encodeURI(decodeURI(href)).replace(/"/g, '%22')}" target="_blank" rel="noopener">${text}</a>`;
      },
    },
  });
  return md.parse(a.body, { async: false });
}

/** Comprobaciones para el validador y los tests: devuelve los problemas encontrados. */
export function checkArticles(locales: readonly Locale[]): string[] {
  const problems: string[] = [];
  const originals = ids(DEFAULT_LOCALE);
  for (const locale of locales) {
    for (const id of ids(locale)) {
      const where = `blog/${locale}/${id}.md`;
      if (!/^[a-z0-9-]+$/.test(id)) problems.push(`${where}: el nombre solo puede llevar minúsculas, números y guiones`);
      if (!originals.includes(id)) {
        problems.push(`${where}: no existe el original en español`);
        continue;
      }
      try {
        const a = getArticle(id, locale)!;
        if (a.jugador && !gamePlayers.some((p) => p.id === a.jugador)) problems.push(`${where}: el jugador ${a.jugador} no está en players.json`);
        if (a.foto && !existsSync(join(process.cwd(), 'public', 'blog', a.foto))) problems.push(`${where}: no existe public/blog/${a.foto}`);
        if (a.foto && !existsSync(join(process.cwd(), 'public', 'blog', 'miniaturas', a.foto)))
          problems.push(`${where}: falta la miniatura de la foto (npm run thumbs)`);
        if (a.foto && (!a.fotoAlt || !a.fotoPie)) problems.push(`${where}: la foto necesita fotoAlt y fotoPie (con su procedencia)`);
        articleHtml(a, locale);
      } catch (e) {
        problems.push(`${where}: ${(e as Error).message}`);
      }
    }
  }
  return problems;
}
