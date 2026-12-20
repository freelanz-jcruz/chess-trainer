import { notFound } from 'next/navigation';
import GameViewer from '@/components/GameViewer';
import { Note } from '@/components/Trainer';
import { famousGameIn, famousGames } from '@/lib/content/load';
import { getMessages, type Locale } from '@/lib/i18n';
import { pageMetadata } from '@/lib/site';

type Params = { params: Promise<{ id: string }> };

export const gameParams = () => famousGames.map(({ game }) => ({ id: game.id }));

const find = (id: string) => famousGames.find((f) => f.game.id === id);

export async function gameMetadata(locale: Locale, { params }: Params) {
  const { id } = await params;
  const found = find(id);
  const t = getMessages(locale).games;
  if (!found) return pageMetadata(locale, { name: 'game', id }, { title: t.heading });
  const game = famousGameIn(found.game, locale);
  return pageMetadata(
    locale,
    { name: 'game', id },
    { title: game.title, description: `${t.versus(game.white.name, game.black.name)}, ${game.place}. ${game.summary}` },
  );
}

export default async function GamePage({ locale, params }: Params & { locale: Locale }) {
  const { id } = await params;
  const found = find(id);
  if (!found) notFound();
  const game = famousGameIn(found.game, locale);
  const t = getMessages(locale).games;
  return (
    <>
      <h1>{game.title}</h1>
      <Note className="my-3.5">
        {t.versus(game.white.name, game.black.name)} · {game.place} · {game.opening} (ECO {game.eco})
      </Note>
      <GameViewer game={game} evals={found.analysis.evals} />
    </>
  );
}
