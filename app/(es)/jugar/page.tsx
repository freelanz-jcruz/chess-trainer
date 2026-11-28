import Page, { playMetadata } from '@/components/pages/PlayPage';

export const metadata = playMetadata('es');

export default function Route() {
  return <Page locale="es" />;
}
