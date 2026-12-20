// Genera out/sw.js tras `next build`:
// 1. compila sw/sw.ts con esbuild;
// 2. Serwist inyecta la lista de precache con todos los ficheros de out/ (con su hash de revisión).
import { build } from 'esbuild';
import { injectManifest } from '@serwist/build';
import { readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const out = join(root, 'out');
const tmp = join(root, '.next', 'sw.compiled.js');
const basePath = process.env.BASE_PATH ?? '';

await build({
  entryPoints: [join(root, 'sw', 'sw.ts')],
  outfile: tmp,
  bundle: true,
  format: 'iife',
  minify: true,
  target: 'es2020',
  define: { 'process.env.BASE_PATH': JSON.stringify(basePath), 'process.env.NODE_ENV': '"production"' },
});

/**
 * Artículos del blog que no se instalan: los que no llevan `sinConexion: true` en la cabecera del original
 * (content/blog/es). Se leen en línea y sw/sw.ts los guarda al visitarlos. Ver lib/content/blog.ts.
 */
const blogDir = join(root, 'content', 'blog', 'es');
const onlineOnly = readdirSync(blogDir)
  .filter((f) => f.endsWith('.md'))
  .flatMap((f) => {
    const header = readFileSync(join(blogDir, f), 'utf8').split(/^---\s*$/m)[1] ?? '';
    if (/^sinConexion:\s*true\s*$/m.test(header)) return [];
    const id = f.slice(0, -3);
    const photo = /^foto:\s*(\S+)\s*$/m.exec(header)?.[1];
    return [`blog/${id}/**`, `*/blog/${id}/**`, ...(photo ? [`blog/${photo}`] : [])];
  });

/** Partidas que no se instalan: las que no llevan `offline: true`. Ver lib/content/on-demand.ts. */
const gamesDir = join(root, 'content', 'games');
for (const f of readdirSync(gamesDir).filter((n) => n.endsWith('.json') && n !== 'players.json')) {
  const game = JSON.parse(readFileSync(join(gamesDir, f), 'utf8'));
  // Las carpetas son las de lib/i18n/routes.ts.
  if (!game.offline) onlineOnly.push(`partidas/${game.id}/**`, `*/games/${game.id}/**`);
}

const { count, size, warnings } = await injectManifest({
  swSrc: tmp,
  swDest: join(out, 'sw.js'),
  globDirectory: out,
  globPatterns: ['**/*.{html,txt,js,css,json,webmanifest,wasm,png,webp,svg,ico,woff2}'],
  globIgnores: ['sw.js', ...onlineOnly],
  // El .wasm de Stockfish pesa ~1,8 MB; el límite por defecto (2 MB) va justo.
  maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
  // Los ficheros de _next/static ya llevan hash en el nombre: no hace falta revisión.
  dontCacheBustURLsMatching: /^_next\/static\//,
  modifyURLPrefix: basePath ? { '': `${basePath}/` } : undefined,
});

rmSync(tmp, { force: true });
for (const w of warnings) console.warn(`⚠ ${w}`);
console.log(`Service worker generado: ${count} ficheros en precache (${(size / 1024 / 1024).toFixed(1)} MB)`);
