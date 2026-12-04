import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';
import { CATEGORY_KEYS } from './lib/categories';

// Posts are Markdown files in src/content/blog/.
// The URL slug is the file name without ".md" and without a leading number prefix:
//   01-my-first-clinic-pitch.md  ->  /blog/my-first-clinic-pitch
const blog = defineCollection({
  loader: glob({
    base: './src/content/blog',
    pattern: '**/*.md',
    generateId: ({ entry }) =>
      (entry.split('/').pop() ?? entry)
        .replace(/\.md$/i, '')
        .replace(/^\d+[-_]/, '')
        .toLowerCase(),
  }),
  schema: z.object({
    title: z.string(),
    description: z.string().max(160),
    date: z.coerce.date(),
    updated: z.coerce.date().optional(),
    tags: z.array(z.string()).default([]),
    draft: z.boolean().default(false),
    // Pin this post as the large entry at the top of the journal (newest pinned post wins).
    featured: z.boolean().default(false),
    // One of the keys in src/lib/categories.ts
    category: z.enum(CATEGORY_KEYS).default('clinic-diaries'),
    // Optional cover image in public/, e.g. { src: /images/front-desk.jpg, alt: "..." }.
    cover: z
      .object({
        src: z.string().min(1),
        alt: z.string().min(1, 'A cover image needs alt text'),
      })
      .optional(),
  }),
});

// Projects are Markdown files in src/content/projects/, shown on the home page in file order.
// A project gets its own page at /work/<name> as soon as its file has text below the frontmatter.
const projects = defineCollection({
  loader: glob({
    base: './src/content/projects',
    pattern: '**/*.md',
    generateId: ({ entry }) => entry.replace(/\.md$/i, '').replace(/^\d+[-_]/, '').toLowerCase(),
  }),
  schema: z.object({
    title: z.string(),
    category: z.string(),
    description: z.string().max(160),
    tech: z.array(z.string()).default([]),
    // Which interactive visual to show (see src/components/Projects.astro).
    visual: z.enum(['chat', 'board', 'print', 'tray']),
    // One short line telling visitors how to interact with the visual.
    hint: z.string().optional(),
    link: z.string().url().optional(),
  }),
});

export const collections = { blog, projects };
