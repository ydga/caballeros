import { getCollection, getEntry, type CollectionEntry } from 'astro:content';

type PageEntry = CollectionEntry<'pages'>;
type ParentEntry = {
  id: string;
  data: {
    page_name: string;
    nav_label: string;
  };
};

const fixedNavigationItems = {
  home: { label: 'Inicio', slug: 'home' },
  events: { label: 'Eventos', slug: 'events' },
  news: { label: 'Noticias', slug: 'news' },
} as const;

export type ResolvedNavigationItem =
  | {
      type: 'fixed';
      key: keyof typeof fixedNavigationItems;
      label: string;
      slug: string;
    }
  | {
      type: 'parent';
      label: string;
      slug: string;
      parent: ParentEntry;
      children: PageEntry[];
    };

function getParentSlug(pageName: string) {
  return pageName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export async function getNavigationData() {
  const [navigationEntry, pages] = await Promise.all([
    getEntry('navigation', 'index'),
    getCollection('pages'),
  ]);

  if (!navigationEntry) {
    throw new Error('Missing main navigation content');
  }

  const parents: ParentEntry[] = navigationEntry.data.items.flatMap((item) => {
    if (item.type !== 'parent') {
      return [];
    }

    const id = getParentSlug(item.page_name);
    if (!id) {
      throw new Error(`Navigation parent has an invalid page name: "${item.page_name}"`);
    }
    return [{ id, data: { page_name: item.page_name, nav_label: item.nav_label } }];
  });
  const parentsById = new Map(parents.map((parent) => [parent.id, parent]));
  const fixedKeys = new Set<string>();
  const parentKeys = new Set<string>();
  const routes = new Set(['contact']);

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
      if (item.label !== fixed.label) {
        throw new Error(`Fixed navigation label cannot be changed: ${item.key}`);
      }
      return { type: 'fixed', key: item.key, ...fixed };
    }

    const parentId = getParentSlug(item.page_name);
    if (parentKeys.has(parentId)) {
      throw new Error(`Duplicate parent navigation item: ${parentId}`);
    }
    parentKeys.add(parentId);

    const parent = parentsById.get(parentId);
    if (!parent) {
      throw new Error(`Navigation references a parent that does not exist: ${parentId}`);
    }
    const children = pages
      .filter((page) => page.data.parent_page === parent.id)
      .sort((a, b) =>
        (a.data.order ?? Number.MAX_SAFE_INTEGER) - (b.data.order ?? Number.MAX_SAFE_INTEGER) ||
        a.data.title.localeCompare(b.data.title),
      );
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

    if (
      item.type === 'parent' &&
      (pages.some((page) => page.id === item.slug) ||
        ['events', 'gallery', 'welcome', 'news', 'index'].includes(item.slug))
    ) {
      throw new Error(`Parent navigation route conflicts with an existing page: ${item.slug}`);
    }
  }

  return { items, pages, parents };
}
