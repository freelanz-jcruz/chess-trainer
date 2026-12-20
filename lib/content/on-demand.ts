import { withBase } from '@/lib/base-path';
import type { Locale } from '@/lib/i18n';
import { routeHref } from '@/lib/i18n/routes';
import { articlesIn, photoUrl, type Article } from './blog';
import { famousGames } from './load';
import type { FamousGame } from './schemas';

/**
 * Partidas famosas y artículos que no se instalan con la app: se leen en línea y se guardan al visitarlos, o todos
 * a la vez desde la página de partidas. Los que sí se instalan llevan `offline: true` (partidas, en su JSON) o
 * `sinConexion: true` (artículos, en su cabecera). tools/build-sw.mjs lee esos mismos campos.
 */

/** Página y, si la tiene, foto. Son direcciones completas (con BASE_PATH), listas para descargar. */
export type SavedPage = { page: string; photo?: string };

export const gameToSave = (g: FamousGame, locale: Locale): SavedPage | null =>
  g.offline ? null : { page: withBase(routeHref(locale, { name: 'game', id: g.id })) };

export function articleToSave(a: Article, locale: Locale): SavedPage | null {
  if (a.sinConexion === 'true') return null;
  return { page: withBase(routeHref(locale, { name: 'article', id: a.id })), photo: photoUrl(a) };
}

/** Todo lo que se puede descargar en un idioma. */
export function onDemandIn(locale: Locale): SavedPage[] {
  return [...famousGames.map(({ game }) => gameToSave(game, locale)), ...articlesIn(locale).map((a) => articleToSave(a, locale))].filter(
    (p) => p !== null,
  );
}
