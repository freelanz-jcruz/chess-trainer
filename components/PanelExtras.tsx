'use client';
import { ListOrdered } from 'lucide-react';
import type * as React from 'react';
import { Button } from '@/components/ui/button';
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle, DrawerTrigger } from '@/components/ui/drawer';

/**
 * Información secundaria del panel de un entrenador (lista de jugadas, línea, estadísticas).
 * Con tablero y panel en dos columnas (≥ 820 px) se muestra tal cual; en móvil, para no alargar
 * la página bajo el tablero, queda tras un botón que abre una hoja inferior (Drawer).
 */
export default function PanelExtras({
  title,
  label,
  description,
  desktop = true,
  children,
}: {
  /** Título de la hoja en móvil. */
  title: string;
  /** Texto del botón que la abre. */
  label: string;
  description?: string;
  /** false: en dos columnas no se muestra aquí (la página lo coloca en otro sitio, p. ej. bajo el tablero). */
  desktop?: boolean;
  children: React.ReactNode;
}) {
  return (
    <>
      {desktop && <div className="hidden gap-3 trainer:grid">{children}</div>}
      <Drawer>
        <DrawerTrigger asChild>
          <Button variant="outline" size="sm" className="w-fit trainer:hidden">
            <ListOrdered /> {label}
          </Button>
        </DrawerTrigger>
        {/* Velo suave: el tablero sigue viéndose al tocar una jugada de la lista. */}
        <DrawerContent overlayClassName="bg-black/15">
          <DrawerHeader>
            <DrawerTitle>{title}</DrawerTitle>
            {/* Radix pide una descripción; si no hay, queda oculta para lectores de pantalla. */}
            <DrawerDescription className={description ? undefined : 'sr-only'}>{description ?? title}</DrawerDescription>
          </DrawerHeader>
          {/* Sin arrastre en el contenido: en pantallas táctiles, el leve movimiento del dedo al tocar una jugada
              desplazaba la hoja (parpadeo) y se perdía el toque. Se cierra arrastrando el asa o la cabecera. */}
          <div data-vaul-no-drag className="grid gap-3 overflow-y-auto px-4 pb-6">
            {children}
          </div>
        </DrawerContent>
      </Drawer>
    </>
  );
}
