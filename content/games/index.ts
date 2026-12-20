import anderssenInmortal from './anderssen-inmortal.json';
import anderssenInmortalAnalysis from './analysis/anderssen-inmortal.json';
import anderssenSiempreviva from './anderssen-siempreviva.json';
import anderssenSiemprevivaAnalysis from './analysis/anderssen-siempreviva.json';
import morphyOpera from './morphy-opera.json';
import morphyOperaAnalysis from './analysis/morphy-opera.json';

/**
 * Registro de partidas famosas. Para añadir una: analizarla con `npm run games -- --new <id> "<PGN>"`,
 * crear su JSON, registrarlo aquí y pasar `npm run validate`. En el índice, los jugadores siguen el orden de players.json
 * y las partidas de cada uno, el año.
 */
export const GAME_FILES: { game: unknown; analysis: unknown }[] = [
  { game: morphyOpera, analysis: morphyOperaAnalysis },
  { game: anderssenInmortal, analysis: anderssenInmortalAnalysis },
  { game: anderssenSiempreviva, analysis: anderssenSiemprevivaAnalysis },
];
