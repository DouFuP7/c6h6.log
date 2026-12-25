import { getCollection } from 'astro:content';

export async function getPostsNewestFirst() {
  const posts = await getCollection('posts');
  return posts.sort((first, second) => (
    second.data.publishedAt.getTime() - first.data.publishedAt.getTime()
    || second.id.localeCompare(first.id)
  ));
}
