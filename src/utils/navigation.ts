import { getCollection, getEntry, type CollectionEntry } from 'astro:content';

type PageEntry = CollectionEntry<'pages'>;
type ParentEntry = CollectionEntry<'navigationParents'>;

const fixedNavigationItems = {
  home: { label: 'Inicio', slug: 'home' },
  events: { label: 'Eventos', slug: 'events' },
  news: { label: 'Noticias', slug: 'news' },
  contact: { label: 'Contacto', slug: 'contact' },
} as const;

export type ResolvedNavigationItem =
  | {
      type: 'fixed';
      key: keyof typeof fixedNavigationItems;
      label: string;
      slug: string;
    }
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
      parent: ParentEntry;
      children: PageEntry[];
    };

export async function getNavigationData() {
  const [navigationEntry, pages, parents] = await Promise.all([
    getEntry('navigation', 'index'),
    getCollection('pages'),
    getCollection('navigationParents'),
  ]);

  if (!navigationEntry) {
    throw new Error('Missing main navigation content');
  }

  const pagesById = new Map(pages.map((page) => [page.id, page]));
  const parentsById = new Map(parents.map((parent) => [parent.id, parent]));
  const fixedKeys = new Set<string>();
  const parentKeys = new Set<string>();
  const routes = new Set<string>();

  for (const page of pages) {
    if (page.data.parent_page && !parentsById.has(page.data.parent_page)) {
      throw new Error(
        `Page "${page.id}" references a parent that does not exist: ${page.data.parent_page}`,
      );
    }
  }

  const items: ResolvedNavigationItem[] = navigationEntry.data.items.map((item) => {
    if (item.type === 'fixed') {
      if (fixedKeys.has(item.key)) {
        throw new Error(`Duplicate fixed navigation item: ${item.key}`);
      }
      fixedKeys.add(item.key);
      const fixed = fixedNavigationItems[item.key];
      return { type: 'fixed', key: item.key, ...fixed };
    }

    if (item.type === 'page') {
      const page = pagesById.get(item.page);
      if (!page) {
        throw new Error(`Navigation references a page that does not exist: ${item.page}`);
      }
      if (page.data.parent_page) {
        throw new Error(`Child page cannot also be a top-level navigation item: ${item.page}`);
      }
      return {
        type: 'page',
        label: page.data.title,
        slug: page.id,
        page,
      };
    }

    if (parentKeys.has(item.parent)) {
      throw new Error(`Duplicate parent navigation item: ${item.parent}`);
    }
    parentKeys.add(item.parent);

    const parent = parentsById.get(item.parent);
    if (!parent) {
      throw new Error(`Navigation references a parent that does not exist: ${item.parent}`);
    }
    const children = pages
      .filter((page) => page.data.parent_page === parent.id)
      .sort((a, b) => a.data.title.localeCompare(b.data.title));
    return {
      type: 'parent',
      label: parent.data.nav_label,
      slug: parent.id,
      parent,
      children,
    };
  });

  for (const key of Object.keys(fixedNavigationItems) as (keyof typeof fixedNavigationItems)[]) {
    if (!fixedKeys.has(key)) {
      throw new Error(`Missing fixed navigation item: ${key}`);
    }
  }

  for (const parent of parents) {
    if (!parentKeys.has(parent.id)) {
      throw new Error(`Parent is missing from the main navigation order: ${parent.id}`);
    }
  }

  for (const item of items) {
    if (routes.has(item.slug)) {
      throw new Error(`Duplicate main navigation route: ${item.slug}`);
    }
    routes.add(item.slug);

    if (item.type === 'parent' && pagesById.has(item.slug)) {
      throw new Error(`Parent navigation route conflicts with a page: ${item.slug}`);
    }
  }

  return { items, pages, parents };
}
