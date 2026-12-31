export type Locale = 'fr' | 'en' | 'fa' | 'ar';

/** All locales configured in Astro i18n routing. */
export const ALL_LOCALES: readonly Locale[] = ['fr', 'en', 'fa', 'ar'] as const;

/** Locales currently exposed in the public navigation switcher. */
export const PUBLIC_LOCALES: readonly Locale[] = ['fr', 'en'] as const;

export const DEFAULT_LOCALE: Locale = 'fr';

const RTL_LOCALES: ReadonlySet<Locale> = new Set(['fa', 'ar']);

export function isRTL(lang: Locale): boolean {
  return RTL_LOCALES.has(lang);
}

export function getDirection(lang: Locale): 'rtl' | 'ltr' {
  return isRTL(lang) ? 'rtl' : 'ltr';
}

export const LOCALE_LABELS: Record<Locale, string> = {
  fr: 'FR',
  en: 'EN',
  fa: 'FA',
  ar: 'AR',
};

export const HERO_MOTIF_LINE =
  'Internationalisme · انترناسیونالیسم · الأممية · Internazionalismo · Enternasyonalizm · Internacionalismo · Internationalismus';
