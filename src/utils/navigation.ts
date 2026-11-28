import { getCollection, getEntry, type CollectionEntry } from 'astro:content';

type PageEntry = CollectionEntry<'pages'>;

export type ResolvedNavigationItem =
  | {
      type: 'page';
      label: string;
      slug: string;
      page: PageEntry;
    }
  | {
      type: 'parent';
      label: string;
      slug: string;
      children: {
        page: PageEntry;
        label?: string;
      }[];
    };

export async function getNavigationData() {
  const [navigationEntry, pages] = await Promise.all([
    getEntry('navigation', 'index'),
    getCollection('pages'),
  ]);

  if (!navigationEntry) {
    throw new Error('Missing main navigation content');
  }

  const pagesById = new Map(pages.map((page) => [page.id, page]));
  const resolvePage = (slug: string) => {
    const page = pagesById.get(slug);
    if (!page) {
      throw new Error(`Navigation references a page that does not exist: ${slug}`);
    }
    return page;
  };

  const items: ResolvedNavigationItem[] = navigationEntry.data.items.map((item) => {
    if (item.type === 'page') {
      return {
        type: 'page',
        label: item.label,
        slug: item.page,
        page: resolvePage(item.page),
      };
    }

    return {
      type: 'parent',
      label: item.label,
      slug: item.slug,
      children: item.children.map((child) => ({
        page: resolvePage(child.page),
        label: child.label,
      })),
    };
  });

  const routes = new Set<string>();
  const parentSlugs = new Set(
    items.filter((item) => item.type === 'parent').map((item) => item.slug),
  );

  for (const item of items) {
    if (routes.has(item.slug)) {
      throw new Error(`Duplicate main navigation route: ${item.slug}`);
    }
    routes.add(item.slug);

    if (
      item.type === 'parent' &&
      (pagesById.has(item.slug) ||
        ['events', 'gallery', 'welcome', 'contact', 'news', 'index'].includes(item.slug))
    ) {
      throw new Error(`Parent navigation route conflicts with an existing page: ${item.slug}`);
    }
  }

  for (const page of pages) {
    if (parentSlugs.has(page.id)) {
      throw new Error(`Parent navigation route conflicts with a page: ${page.id}`);
    }
  }

  return { items, pages };
}
