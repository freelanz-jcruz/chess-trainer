/**
 * Miniaturas de las fotos del blog (96×96, WebP), para las listas de partidas y de jugadores:
 *
 *   npm run thumbs
 *
 * Lee public/blog/*.webp y deja public/blog/miniaturas/<foto>. Pesan unos pocos KB y, a diferencia de las
 * fotos de los artículos que se cargan a demanda, se instalan con la app: las listas se ven bien sin conexión.
 * Solo crea las que faltan (con --all, todas).
 */
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

const dir = join(import.meta.dirname, '..', 'public', 'blog');
const thumbs = join(dir, 'miniaturas');
mkdirSync(thumbs, { recursive: true });
const all = process.argv.includes('--all');
for (const f of readdirSync(dir).filter((n) => n.endsWith('.webp'))) {
  const dest = join(thumbs, f);
  if (existsSync(dest) && !all) continue;
  // Recorte cuadrado desde arriba: en los retratos, la cara está en la parte superior.
  await sharp(join(dir, f)).resize(96, 96, { fit: 'cover', position: 'top' }).webp({ quality: 72 }).toFile(dest);
  console.log(`miniatura: ${f}`);
}
