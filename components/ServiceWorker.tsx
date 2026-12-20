'use client';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { withBase } from '@/lib/base-path';
import { useLocale, useT } from '@/lib/i18n/react';
import { refreshSavedPages } from '@/lib/offline';
// Empieza a escuchar el aviso de instalación desde la primera página (llega antes de abrir Ajustes).
import '@/lib/install';

/**
 * Registra el service worker (solo en producción) y avisa (con Sonner) cuando hay una versión nueva esperando.
 * La versión nueva no se activa sola: así no cambia el código a mitad de un ejercicio.
 */
export default function ServiceWorker() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  const [offlineReady, setOfflineReady] = useState(false);
  const t = useT();
  const tn = t.notices;
  const locale = useLocale();

  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    let reg: ServiceWorkerRegistration | null = null;
    // Buscar actualizaciones al volver a la app.
    const onVisible = () => {
      if (document.visibilityState === 'visible') reg?.update().catch(() => {});
    };
    document.addEventListener('visibilitychange', onVisible);
    refreshSavedPages().catch(() => {});

    // El service worker precachea solo las páginas del idioma con el que se registra (ver sw/sw.ts).
    // Al cambiar de idioma cambia su dirección y se instala de nuevo: esa «actualización» se activa sola,
    // sin aviso, porque la página ya se ha recargado en el idioma nuevo. Lo mismo si el que espera es la
    // misma versión que la activa: pasa al volver al idioma anterior antes de que termine de instalarse el
    // del nuevo (el navegador reinstala el del idioma de la página). Solo se avisa de una versión distinta.
    const langOf = (sw: ServiceWorker | null | undefined) => (sw ? new URL(sw.scriptURL).searchParams.get('lang') ?? 'es' : null);
    const activeLang = langOf(navigator.serviceWorker.controller);
    const languageChange = activeLang !== null && activeLang !== locale;
    const onWaiting = async (sw: ServiceWorker) => {
      const controller = navigator.serviceWorker.controller;
      const [mine, active] = await Promise.all([buildOf(sw), buildOf(controller)]);
      if (languageChange || langOf(sw) !== langOf(controller) || (mine !== null && mine === active)) {
        sw.postMessage({ type: 'SKIP_WAITING' });
      } else setWaiting(sw); // actualización: hay una versión anterior activa
    };

    navigator.serviceWorker
      .register(withBase(`/sw.js?lang=${locale}`), { scope: withBase('/') })
      .then((r) => {
        reg = r;
        if (r.waiting && navigator.serviceWorker.controller) onWaiting(r.waiting);
        r.addEventListener('updatefound', () => {
          const sw = r.installing;
          sw?.addEventListener('statechange', () => {
            if (sw.state !== 'installed') return;
            if (navigator.serviceWorker.controller) onWaiting(sw);
            else setOfflineReady(true); // primera instalación
          });
        });
      })
      .catch(() => {
        /* sin service worker la app sigue funcionando con conexión */
      });
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [locale]);

  useEffect(() => {
    if (!waiting) return;
    const update = () => {
      navigator.serviceWorker.addEventListener('controllerchange', () => window.location.reload(), { once: true });
      waiting.postMessage({ type: 'SKIP_WAITING' });
    };
    // Se queda hasta que se pulse. «Más tarde» lo cierra; vuelve a salir la próxima vez que se abra la app.
    toast.custom(
      (id) => (
        <AppNotice
          title={tn.updateTitle}
          text={tn.updateText}
          actions={
            <>
              <Button size="sm" onClick={update}>
                {tn.update}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => toast.dismiss(id)}>
                {tn.later}
              </Button>
            </>
          }
        />
      ),
      { id: 'sw-update', duration: Infinity },
    );
  }, [waiting, tn]);

  useEffect(() => {
    if (!offlineReady) return;
    // Solo sale una vez (primera instalación del service worker); se cierra solo tras unos segundos.
    toast.custom(
      (id) => (
        <AppNotice
          title={tn.offlineTitle}
          text={tn.offlineText}
          actions={
            <Button size="sm" variant="outline" onClick={() => toast.dismiss(id)}>
              {t.common.understood}
            </Button>
          }
        />
      ),
      { id: 'sw-offline', duration: 12000 },
    );
  }, [offlineReady, tn, t.common.understood]);

  return null;
}

/** Huella de la versión de un service worker (ver sw/sw.ts), o null si no contesta (versiones anteriores). */
function buildOf(sw: ServiceWorker | null): Promise<string | null> {
  if (!sw) return Promise.resolve(null);
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => resolve(null), 2000);
    channel.port1.onmessage = (e) => {
      clearTimeout(timer);
      resolve(typeof e.data === 'string' ? e.data : null);
    };
    sw.postMessage({ type: 'GET_BUILD' }, [channel.port2]);
  });
}

/** Avisos de la app: más grandes que un toast normal y con el icono, para que no pasen desapercibidos. */
function AppNotice({ title, text, actions }: { title: string; text: string; actions: React.ReactNode }) {
  return (
    <div
      role="status"
      className="flex w-[min(calc(100vw-2rem),26rem)] items-center gap-4 rounded-2xl border border-primary/60 bg-popover p-4 text-popover-foreground shadow-2xl"
    >
      <img src={withBase('/icons/icon-192.png')} alt="" width={56} height={56} className="size-14 shrink-0 rounded-xl" />
      <div className="grid min-w-0 flex-1 gap-2">
        <div>
          <p className="m-0 font-semibold">{title}</p>
          <p className="m-0 text-sm text-muted-foreground">{text}</p>
        </div>
        <div className="flex flex-wrap gap-2">{actions}</div>
      </div>
    </div>
  );
}
