import Page, { blogMetadata } from '@/components/pages/BlogPage';

export const metadata = blogMetadata('en');

export default function Route() {
  return <Page locale="en" />;
}
