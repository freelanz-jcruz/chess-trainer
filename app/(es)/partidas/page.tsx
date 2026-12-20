import Page, { gamesMetadata } from '@/components/pages/GamesPage';

export const metadata = gamesMetadata('es');

export default function Route() {
  return <Page locale="es" />;
}
