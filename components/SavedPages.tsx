'use client';
import { Check, Download } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import type { SavedPage } from '@/lib/content/on-demand';
import { useT } from '@/lib/i18n/react';
import { canSave, isSaved, savePage } from '@/lib/offline';

/** Guarda la página que se está viendo para poder abrirla después sin conexión. No muestra nada. */
export function SaveOnVisit({ page, photo }: SavedPage) {
  useEffect(() => {
    if (canSave()) savePage({ page, photo }).catch(() => {}); // sin conexión: se guardará en otra visita
  }, [page, photo]);
  return null;
}

/** Cuántas partidas y biografías están guardadas, y un botón para descargar las que faltan. */
export function DownloadAll({ pages }: { pages: SavedPage[] }) {
  const t = useT().games.download;
  const [saved, setSaved] = useState<number | null>(null); // null: aún no se sabe, o no se puede guardar
  const [state, setState] = useState<'idle' | 'busy' | 'error'>('idle');

  useEffect(() => {
    if (!canSave()) return;
    Promise.all(pages.map(isSaved)).then((r) => setSaved(r.filter(Boolean).length), () => {});
  }, [pages]);

  if (saved === null || !pages.length) return null;

  const download = async () => {
    setState('busy');
    let done = 0;
    let failed = false;
    for (const p of pages) {
      await savePage(p).then(
        () => setSaved(++done),
        () => (failed = true),
      );
    }
    setState(failed ? 'error' : 'idle');
  };

  const all = saved === pages.length;
  return (
    <div className="my-4 flex flex-wrap items-center gap-x-4 gap-y-2.5 rounded-lg border border-border px-4 py-3 text-sm">
      <p className="m-0 min-w-48 flex-1 text-muted-foreground" role="status">
        {all ? (
          <>
            <Check className="mr-1.5 inline size-4 text-primary" aria-hidden />
            {t.done}
          </>
        ) : state === 'error' ? (
          t.error
        ) : state === 'busy' ? (
          t.progress(saved, pages.length)
        ) : (
          t.hint
        )}
      </p>
      {!all && (
        <Button size="sm" variant="outline" onClick={download} disabled={state === 'busy'}>
          <Download aria-hidden />
          {t.button}
        </Button>
      )}
    </div>
  );
}
