import type { Locale } from './i18n';
import contentFr from './content_fr.json';
import contentEn from './content_en.json';
import speakersData from './speakers.json';

export interface Speaker {
  id: string;
  name: string;
  sortKey: string;
  affiliation?: string;
  axes?: string[];
  bio?: string;
}

export type PageCopy = typeof contentFr;

export const CONFIRMED_SPEAKERS: readonly Speaker[] = speakersData.items;

export function getPageCopy(lang: Locale): PageCopy {
  if (lang === 'en') return contentEn;
  return contentFr;
}
