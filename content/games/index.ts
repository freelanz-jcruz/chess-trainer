import anderssenInmortal from './anderssen-inmortal.json';
import anderssenInmortalAnalysis from './analysis/anderssen-inmortal.json';
import anderssenSiempreviva from './anderssen-siempreviva.json';
import anderssenSiemprevivaAnalysis from './analysis/anderssen-siempreviva.json';
import laskerThomas from './lasker-thomas.json';
import laskerThomasAnalysis from './analysis/lasker-thomas.json';
import morphyOpera from './morphy-opera.json';
import morphyOperaAnalysis from './analysis/morphy-opera.json';
import retiTartakower from './reti-tartakower.json';
import retiTartakowerAnalysis from './analysis/reti-tartakower.json';
import rotlewiRubinstein from './rotlewi-rubinstein.json';
import rotlewiRubinsteinAnalysis from './analysis/rotlewi-rubinstein.json';

/**
 * Registro de partidas famosas. Para añadir una: analizarla con `npm run games -- --new <id> "<PGN>"`,
 * crear su JSON, registrarlo aquí y pasar `npm run validate`. En el índice, los jugadores siguen el orden de players.json
 * y las partidas de cada uno, el año.
 */
export const GAME_FILES: { game: unknown; analysis: unknown }[] = [
  { game: morphyOpera, analysis: morphyOperaAnalysis },
  { game: anderssenInmortal, analysis: anderssenInmortalAnalysis },
  { game: anderssenSiempreviva, analysis: anderssenSiemprevivaAnalysis },
  { game: laskerThomas, analysis: laskerThomasAnalysis },
  { game: retiTartakower, analysis: retiTartakowerAnalysis },
  { game: rotlewiRubinstein, analysis: rotlewiRubinsteinAnalysis },
];
