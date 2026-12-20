import { describe, expect, it } from 'vitest';
import { famousGames } from '../lib/content/load';
import { onDemandIn } from '../lib/content/on-demand';
import { LOCALES } from '../lib/i18n';

describe('partidas y artículos a demanda', () => {
  it('lo que se instala con la app no se ofrece para descargar', () => {
    const pages = onDemandIn('es').map((p) => p.page);
    expect(pages).toContain('/partidas/rotlewi-rubinstein/');
    expect(pages).not.toContain('/partidas/morphy-opera/');
    expect(pages).not.toContain('/blog/paul-morphy/');
  });

  it('los artículos llevan su foto y cada idioma, sus direcciones', () => {
    expect(onDemandIn('en')).toContainEqual({ page: '/en/blog/richard-reti/', photo: '/blog/richard-reti.webp' });
    expect(onDemandIn('en')).toContainEqual({ page: '/en/games/reti-tartakower/' });
    for (const l of LOCALES) expect(new Set(onDemandIn(l).map((p) => p.page)).size).toBe(onDemandIn(l).length);
  });

  it('siempre queda alguna partida instalada', () => {
    expect(famousGames.some(({ game }) => game.offline)).toBe(true);
  });
});
