import Page, { articleMetadata, articleParams } from '@/components/pages/ArticlePage';

type Props = { params: Promise<{ id: string }> };

export const dynamicParams = false;
export const generateStaticParams = () => articleParams('en');
export const generateMetadata = (props: Props) => articleMetadata('en', props);

export default function Route(props: Props) {
  return <Page locale="en" {...props} />;
}
