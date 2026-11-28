import PlayGame from '@/components/PlayGame';
import { getMessages, type Locale } from '@/lib/i18n';
import { pageMetadata } from '@/lib/site';

export function playMetadata(locale: Locale) {
  const t = getMessages(locale).pages.play;
  return pageMetadata(locale, { name: 'play' }, { title: t.title, description: t.description });
}

export default function PlayPage({ locale }: { locale: Locale }) {
  return (
    <>
      <h1>{getMessages(locale).pages.play.title}</h1>
      <PlayGame />
    </>
  );
}
