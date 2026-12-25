import { beginDiscard, finishDiscard } from '@/services/localPages';
import { createPaperRepository, removePaper } from './paperRepository';
import { discardPhotos } from './photoRepository';

export async function discardPages(ids: Set<string>) {
  const pages = beginDiscard(ids);
  const discard = new Set<string>();
  const keep = new Set<string>();
  for (const page of pages) {
    const photos = createPaperRepository(page).read().photos;
    const destination = ids.has(page.id) ? discard : keep;
    for (const photo of photos) destination.add(photo.id);
  }
  for (const id of keep) discard.delete(id);
  await discardPhotos(discard);
  for (const id of ids) removePaper(id);
  finishDiscard(ids);
}
