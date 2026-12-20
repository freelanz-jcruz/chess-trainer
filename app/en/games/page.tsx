import Page, { gamesMetadata } from '@/components/pages/GamesPage';

export const metadata = gamesMetadata('en');

export default function Route() {
  return <Page locale="en" />;
}
