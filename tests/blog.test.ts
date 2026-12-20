import { describe, expect, it } from 'vitest';
import { articleForPlayer, articleHtml, articlesIn, checkArticles, internalRoute, parseArticle } from '../lib/content/blog';
import { LOCALES } from '../lib/i18n';
import { parseRoute, routeHref } from '../lib/i18n/routes';

describe('blog', () => {
  it('los artículos del repositorio son correctos', () => {
    expect(checkArticles(LOCALES)).toEqual([]);
  });

  it('separa la cabecera del texto y admite dos puntos en los valores', () => {
    const { data, body } = parseArticle('---\ntitulo: Ajedrez: una historia\nfecha: 2026-12-20\n---\n\nHola\n');
    expect(data).toEqual({ titulo: 'Ajedrez: una historia', fecha: '2026-12-20' });
    expect(body).toBe('Hola');
    expect(() => parseArticle('Sin cabecera')).toThrow();
  });

  it('las traducciones heredan los datos comunes del original', () => {
    const es = articlesIn('es').find((a) => a.id === 'paul-morphy')!;
    const en = articlesIn('en').find((a) => a.id === 'paul-morphy')!;
    expect(en).toMatchObject({ categoria: es.categoria, jugador: 'morphy', foto: es.foto, sinConexion: 'true' });
    expect(en.resumen).not.toBe(es.resumen);
    expect(articleForPlayer('morphy', 'en')?.id).toBe('paul-morphy');
    expect(articleForPlayer('nadie', 'es')).toBeUndefined();
  });

  it('los enlaces internos van a la página en el idioma del artículo; los externos, en otra pestaña', () => {
    const en = articlesIn('en').find((a) => a.id === 'paul-morphy')!;
    const html = articleHtml(en, 'en');
    expect(html).toContain('href="/en/games/morphy-opera/"');
    expect(html).toContain('href="https://en.wikipedia.org/wiki/Paul_Morphy" target="_blank" rel="noopener"');
    expect(() => internalRoute('partida:no-existe', 'es')).toThrow();
  });

  it('sus direcciones se reconocen en los dos idiomas', () => {
    for (const locale of LOCALES)
      for (const route of [{ name: 'blog' } as const, { name: 'article', id: 'paul-morphy' } as const])
        expect(parseRoute(routeHref(locale, route))).toEqual({ locale, route });
  });
});
