import Page, { playMetadata } from '@/components/pages/PlayPage';

export const metadata = playMetadata('en');

export default function Route() {
  return <Page locale="en" />;
}
