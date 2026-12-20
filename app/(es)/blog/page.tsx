import Page, { blogMetadata } from '@/components/pages/BlogPage';

export const metadata = blogMetadata('es');

export default function Route() {
  return <Page locale="es" />;
}
