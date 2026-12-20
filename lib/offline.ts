import type { SavedPage } from './content/on-demand';
import { VERSION_LABEL } from './version';

/**
 * Páginas guardadas para leerlas sin conexión (partidas y artículos que no se instalan con la app).
 * Van a la misma caché que usa el service worker para lo que no está en el precache (ver sw/sw.ts). Basta con
 * guardar el HTML, que ya lleva dentro los datos, y la foto: el JS y el CSS son comunes y siempre están instalados.
 */
const CACHE = 'pages';
const VERSION_KEY = 'saved-pages-version';
const MATCH = { ignoreSearch: true, ignoreVary: true };

/** Solo en producción: en desarrollo no hay service worker que sirva lo guardado. */
export const canSave = () => process.env.NODE_ENV === 'production' && 'caches' in window && 'serviceWorker' in navigator;

async function store(cache: Cache, url: string): Promise<void> {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  await cache.put(url, res);
}

export async function isSaved({ page, photo }: SavedPage): Promise<boolean> {
  const cache = await caches.open(CACHE);
  const found = await Promise.all([page, photo].map((u) => !u || cache.match(u, MATCH)));
  return found.every(Boolean);
}

/** Descarga lo que falte de una página. Lanza un error si no hay conexión. */
export async function savePage({ page, photo }: SavedPage): Promise<void> {
  const cache = await caches.open(CACHE);
  for (const url of [photo, page]) if (url && !(await cache.match(url, MATCH))) await store(cache, url);
}

/**
 * Tras actualizar la app, las páginas guardadas piden ficheros JS de la versión anterior, que ya no existen: se
 * vuelven a descargar. Las que fallen se quedan como están y se reintenta la próxima vez que se abra la app.
 */
export async function refreshSavedPages(): Promise<void> {
  if (!canSave() || !navigator.onLine || localStorage.getItem(VERSION_KEY) === VERSION_LABEL) return;
  const cache = await caches.open(CACHE);
  let ok = true;
  for (const { url } of await cache.keys()) {
    // Los .txt son de la navegación interna de Next: sin ellos, se abre el HTML guardado.
    if (new URL(url).pathname.endsWith('.txt')) await cache.delete(url, MATCH);
    else if (url.endsWith('/')) await store(cache, url).catch(() => (ok = false));
  }
  if (ok) localStorage.setItem(VERSION_KEY, VERSION_LABEL);
}
