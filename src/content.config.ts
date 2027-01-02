import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const languageEnum = z.enum(['fr', 'en', 'fa', 'ar']);
const axisEnum = z.enum(['01', '02', '03', '04', '05', '06']);
const statusEnum = z.enum(['published', 'draft']);

const posts = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/posts' }),
  schema: z.object({
    title: z.string(),
    date: z.coerce.date(),
    author: z.string(),
    language: languageEnum.default('fr'),
    cover_image: z.string().optional(),
    video_url: z.string().url().optional().or(z.literal('')),
    summary: z.string().optional(),
    status: statusEnum.optional(),
    translated_from: z.string().optional(),
    auto_translate: z.boolean().optional(),
  }),
});

const papers = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/papers' }),
  schema: z.object({
    title: z.string(),
    author: z.string(),
    axis: axisEnum,
    language: languageEnum.default('fr'),
    date: z.coerce.date(),
    pdf_link: z.string().optional(),
    status: statusEnum.optional(),
    translated_from: z.string().optional(),
    auto_translate: z.boolean().optional(),
  }),
});

const pages = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/pages' }),
  schema: z.object({
    title: z.string(),
    slug: z.string(),
    language: languageEnum.default('fr'),
    cover_image: z.string().optional(),
  }),
});

export const collections = { posts, papers, pages };
