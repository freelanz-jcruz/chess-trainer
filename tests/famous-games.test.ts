import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { gameLine, variationLine } from '../lib/chess/famous-game';
import { famousGameIn, famousGames, gamesByPlayerIn } from '../lib/content/load';
import { LOCALES } from '../lib/i18n';
import { parseRoute, routeHref } from '../lib/i18n/routes';

describe('partidas famosas', () => {
  it('las jugadas, las variantes y el análisis encajan', () => {
    for (const { game, analysis } of famousGames) {
      const line = gameLine(game);
      expect(line.map((p) => p.san)).toEqual(game.steps.map((s) => s.san));
      expect(analysis.moves).toEqual(line.map((p) => p.san));
      expect(analysis.evals).toHaveLength(line.length);
      game.steps.forEach((s, i) => expect(variationLine(game, line, i).map((p) => p.san)).toEqual(s.variation?.moves ?? []));
    }
  });

  it('la partida de la Ópera: lo que dicen sus notas', () => {
    const { game } = famousGames.find((f) => f.game.id === 'morphy-opera')!;
    const line = gameLine(game);
    expect(new Chess(line.at(-1)!.fenAfter).isCheckmate()).toBe(true);
    // 16...Cxb8 es la única jugada legal.
    expect(new Chess(line[31].fenBefore).moves()).toEqual(['Nxb8']);
    // 7...Cxe4 permite mate en dos.
    expect(new Chess(variationLine(game, line, 13).at(-1)!.fenAfter).isCheckmate()).toBe(true);
    // El alfil de f8 y la torre de h8 no se mueven en toda la partida; a las blancas les quedan torre y alfil.
    expect(line.some((p) => /^(f8|h8)/.test(p.uci))).toBe(false);
    expect(line.at(-1)!.fenAfter.split(' ')[0].replace(/[^NBRQ]/g, '').split('').sort().join('')).toBe('BR');
  });

  it('la Inmortal y la Siempreviva: lo que dicen sus notas', () => {
    const last = (id: string) => gameLine(famousGames.find((f) => f.game.id === id)!.game);
    const mated = (fen: string, ...moves: string[]) => {
      const c = new Chess(fen);
      moves.forEach((m) => c.move(m));
      return c.isCheckmate();
    };
    const inmortal = last('anderssen-inmortal');
    const black = (fen: string) => fen.split(' ')[0].replace(/[^nbrq]/g, '').split('').sort().join('');
    expect(mated(inmortal.at(-1)!.fenAfter)).toBe(true);
    expect(black(inmortal.at(-1)!.fenAfter)).toBe('bbnnqrr'); // las negras solo han perdido peones
    expect(new Chess(inmortal[41].fenBefore).moves()).toEqual(['Kd8']);
    expect(mated(inmortal[43].fenBefore, 'Ne7', 'Qxe7')).toBe(true);

    const siempreviva = last('anderssen-siempreviva');
    expect(mated(siempreviva.at(-1)!.fenAfter)).toBe(true);
    expect(mated(siempreviva[41].fenBefore, 'Kf8', 'Bxe7')).toBe(true);
    expect(mated(siempreviva[43].fenBefore, 'Kc6', 'Bd7')).toBe(true);
    expect(mated(siempreviva[45].fenBefore, 'Kd8', 'fxe7')).toBe(true);
    // Desde 20.Txe7+ todas las jugadas blancas son jaque.
    expect(siempreviva.filter((p) => p.ply >= 38 && p.ply % 2 === 0).every((p) => /[+#]$/.test(p.san))).toBe(true);
  });

  it('se agrupan por jugador y están en todos los idiomas', () => {
    for (const locale of LOCALES) {
      const morphy = gamesByPlayerIn(locale).find((p) => p.player.id === 'morphy')!;
      expect(morphy.games.map((g) => g.id)).toContain('morphy-opera');
      for (const route of [{ name: 'games' } as const, { name: 'game', id: 'morphy-opera' } as const])
        expect(parseRoute(routeHref(locale, route))).toEqual({ locale, route });
    }
    expect(famousGameIn(famousGames[0].game, 'en').title).toBe('The Opera Game');
  });
});
