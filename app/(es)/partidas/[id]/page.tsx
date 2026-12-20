import Page, { gameMetadata, gameParams } from '@/components/pages/GamePage';

type Props = { params: Promise<{ id: string }> };

export const dynamicParams = false;
export const generateStaticParams = gameParams;
export const generateMetadata = (props: Props) => gameMetadata('es', props);

export default function Route(props: Props) {
  return <Page locale="es" {...props} />;
}
