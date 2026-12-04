// Blog categories. The key is what you write in a post's frontmatter:
//   category: clinic-diaries
// The order here is the order of the filters on /blog. A filter appears once a post uses it.

export const CATEGORY_KEYS = ['clinic-diaries', 'clinic-tips', 'building-receptionai', 'workshop'] as const;

export type CategoryKey = (typeof CATEGORY_KEYS)[number];

export const CATEGORIES: Record<CategoryKey, { label: string }> = {
  'clinic-diaries': { label: 'Clinic diaries' },
  'clinic-tips': { label: 'Clinic tips' },
  'building-receptionai': { label: 'Building ReceptionAI' },
  workshop: { label: 'Workshop notes' },
};

export function categoryLabel(key: CategoryKey): string {
  return CATEGORIES[key].label;
}

/** Link to the blog with this category filter applied. */
export function categoryHref(key: CategoryKey): string {
  return `/blog?category=${key}`;
}
