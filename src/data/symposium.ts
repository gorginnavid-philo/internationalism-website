import type { Locale } from './i18n';
import speakersData from './speakers.json';

export interface LocalizedText {
  fr: string;
  en: string;
  fa?: string;
  ar?: string;
}

export interface ThematicAxis {
  number: string;
  title: LocalizedText;
  summary: LocalizedText;
}

export interface Speaker {
  id: string;
  name: string;
  sortKey: string;
  affiliation?: string;
  axes?: string[];
  bio?: string;
}

export interface ScheduleDay {
  day: LocalizedText;
  date: LocalizedText;
  hours: string;
}

export interface Institution {
  name: string;
  detail?: string;
  role: LocalizedText;
}

export const EVENT_META = {
  startDate: '2027-02-05',
  endDate: '2027-02-06',
  venue: {
    campus: 'Campus Condorcet',
    building: 'Centre des Colloques',
    street: 'Place du Front Populaire',
    postalCity: '93322 Aubervilliers (Paris)',
    metro: 'Front Populaire',
    metroLine: '12',
  },
  schedule: [
    {
      day: {
        fr: 'Vendredi',
        en: 'Friday',
      },
      date: {
        fr: '5 février 2027',
        en: 'February 5, 2027',
      },
      hours: '09:00 – 19:45',
    },
    {
      day: {
        fr: 'Samedi',
        en: 'Saturday',
      },
      date: {
        fr: '6 février 2027',
        en: 'February 6, 2027',
      },
      hours: '09:30 – 17:00',
    },
  ] satisfies ScheduleDay[],
} as const;

export const INSTITUTIONS: readonly Institution[] = [
  {
    name: 'Université Paris 8 Vincennes-Saint-Denis',
    role: {
      fr: 'Institution organisatrice',
      en: 'Organizing institution',
    },
  },
  {
    name: 'LLCP (EA 4008)',
    detail:
      "Laboratoire d'études et de recherches sur les Logiques Contemporaines de la Philosophie",
    role: {
      fr: 'Unité de recherche',
      en: 'Research laboratory',
    },
  },
  {
    name: 'Campus Condorcet',
    detail: 'Centre des Colloques · Aubervilliers',
    role: {
      fr: "Lieu d'accueil",
      en: 'Host venue',
    },
  },
];

export const CONFIRMED_SPEAKERS: readonly Speaker[] = speakersData.items;

export const THEMATIC_AXES: readonly ThematicAxis[] = [
  {
    number: '01',
    title: {
      fr: 'Architectures impériales et conjoncture mondiale de guerre',
      en: 'Imperial Architectures and the Global Conjuncture of War',
    },
    summary: {
      fr: 'Reconfigurations impériales, ordres sécuritaires régionaux et mutations contemporaines de la souveraineté.',
      en: 'Imperial reconfigurations, regional security orders, and contemporary transformations of sovereignty.',
    },
  },
  {
    number: '02',
    title: {
      fr: 'Géographies, infrastructures et technologies de la guerre',
      en: 'Geographies, Infrastructures and Technologies of Warfare',
    },
    summary: {
      fr: 'Logistique militaire, chaînes d’approvisionnement, surveillance et automatisation des conflits armés.',
      en: 'Military logistics, supply chains, surveillance regimes, and the automation of armed conflict.',
    },
  },
  {
    number: '03',
    title: {
      fr: 'Guerre, reproduction sociale et dévastation écologique',
      en: 'War, Social Reproduction and Ecological Devastation',
    },
    summary: {
      fr: 'Économies de guerre, précarisation des vies, extractivisme et destruction des milieux habitables.',
      en: 'War economies, precarization of life, extractivism, and the destruction of habitable worlds.',
    },
  },
  {
    number: '04',
    title: {
      fr: 'Internationalisme : histoires, théories et dilemmes politiques',
      en: 'Internationalism: Histories, Theories and Political Dilemmas',
    },
    summary: {
      fr: 'Héritages historiques, tensions conceptuelles et refondations stratégiques des pensées internationalistes.',
      en: 'Historical legacies, conceptual tensions, and strategic renewals of internationalist thought.',
    },
  },
  {
    number: '05',
    title: {
      fr: 'Mouvements transnationaux et nouvelles luttes pour la vie',
      en: 'Transnational Movements and New Struggles for Life',
    },
    summary: {
      fr: 'Solidarités par-delà les frontières, mobilisations anti-guerre et alliances émancipatrices contemporaines.',
      en: 'Cross-border solidarities, anti-war mobilizations, and contemporary emancipatory alliances.',
    },
  },
  {
    number: '06',
    title: {
      fr: 'Récits, affects et imaginaires radicaux de la guerre et de la paix',
      en: 'Narratives, Affects and Radical Imaginaries of War and Peace',
    },
    summary: {
      fr: 'Archives, traductions, écritures politiques et formes esthétiques face à la violence historique.',
      en: 'Archives, translations, political writing, and aesthetic forms confronting historical violence.',
    },
  },
];

export interface PageCopy {
  metaTitle: string;
  metaDescription: string;
  brandTitle: string;
  nav: {
    overview: string;
    axes: string;
    speakers: string;
    practical: string;
    langLabel: string;
    menuLabel: string;
  };
  hero: {
    eyebrow: string;
    titleMain: string;
    titleSub: string;
    dates: string;
    venueShort: string;
    languagesBadge: string;
    admissionShort: string;
    ctaAxes: string;
    ctaPractical: string;
  };
  intro: {
    kicker: string;
    heading: string;
    paragraphs: string[];
    metaFacts: { label: string; value: string }[];
  };
  axes: {
    kicker: string;
    heading: string;
    lead: string;
  };
  speakers: {
    kicker: string;
    heading: string;
    lead: string;
    countLabel: string;
    orderNote: string;
  };
  practical: {
    kicker: string;
    heading: string;
    scheduleTitle: string;
    venueTitle: string;
    accessLabel: string;
    metroPrefix: string;
    languagesTitle: string;
    languagesBody: string;
    admissionTitle: string;
    admissionBody: string;
    institutionsTitle: string;
    programNote: string;
  };
  footer: {
    symposiumNote: string;
    collectiveNote: string;
    backToTop: string;
  };
}

export const SYMPOSIUM_COPY: Record<'fr' | 'en', PageCopy> = {
  fr: {
    metaTitle: 'Internationalisme : Face à la conjoncture de guerre — Colloque international (5–6 février 2027)',
    metaDescription:
      'Colloque international organisé par l’Université Paris 8 Vincennes-Saint-Denis et le LLCP (EA 4008) au Campus Condorcet les 5 et 6 février 2027.',
    brandTitle: 'Internationalisme',
    nav: {
      overview: 'Présentation',
      axes: 'Axes',
      speakers: 'Intervenant·es',
      practical: 'Infos pratiques',
      langLabel: 'Choix de la langue',
      menuLabel: 'Navigation principale',
    },
    hero: {
      eyebrow: 'Colloque international',
      titleMain: 'Internationalisme',
      titleSub: 'Face à la conjoncture de guerre',
      dates: '5–6 février 2027',
      venueShort: 'Campus Condorcet · Centre des Colloques · Paris-Aubervilliers',
      languagesBadge: 'Interventions en français et en anglais (FR/EN)',
      admissionShort: 'Entrée libre dans la limite des places disponibles',
      ctaAxes: 'Axes thématiques',
      ctaPractical: 'Informations pratiques',
    },
    intro: {
      kicker: 'Argumentaire',
      heading: 'Penser la conjoncture de guerre à l’échelle transnationale',
      paragraphs: [
        'À l’heure où les guerres régionales, les logiques impériales et la militarisation des infrastructures redessinent durablement l’ordre mondial, ce colloque international réunit chercheuses, chercheurs et penseurs critiques autour des conditions de possibilité d’un nouvel internationalisme.',
        'Organisé à l’Université Paris 8 Vincennes-Saint-Denis avec le laboratoire LLCP (EA 4008) et accueilli au Campus Condorcet, il ouvre un espace d’enquête collective appelé à se prolonger au-delà de l’événement par des dialogues multilingues et un travail d’édition.',
      ],
      metaFacts: [
        { label: 'Dates', value: '5–6 février 2027' },
        { label: 'Format', value: 'Colloque international · 2 journées' },
        { label: 'Langues', value: 'Français & Anglais (FR/EN)' },
        { label: 'Accès', value: 'Entrée libre' },
      ],
    },
    axes: {
      kicker: 'Architecture scientifique',
      heading: 'Six axes thématiques',
      lead: 'Les sessions s’articulent autour de six chantiers de recherche croisant philosophie politique, géographie critique, histoire transnationale et études des conflits.',
    },
    speakers: {
      kicker: 'Participation confirmée',
      heading: 'Intervenant·es',
      lead: 'Liste des quatorze intervenantes et intervenants confirmés pour l’édition de février 2027.',
      countLabel: '14 intervenant·es confirmé·es',
      orderNote: 'Classement alphabétique par nom de famille',
    },
    practical: {
      kicker: 'Accueil & organisation',
      heading: 'Informations pratiques',
      scheduleTitle: 'Horaires',
      venueTitle: 'Lieu',
      accessLabel: 'Transports',
      metroPrefix: 'Métro ligne',
      languagesTitle: 'Langues de travail',
      languagesBody: 'Interventions en français et en anglais (FR/EN).',
      admissionTitle: 'Admission',
      admissionBody: 'Entrée libre dans la limite des places disponibles.',
      institutionsTitle: 'Institutions organisatrices & lieu d’accueil',
      programNote: 'Le programme détaillé des tables rondes et des horaires par session sera publié prochainement.',
    },
    footer: {
      symposiumNote: 'Colloque international · 5–6 février 2027 · Campus Condorcet',
      collectiveNote: 'Architecture éditoriale conçue pour un futur collectif de recherche multilingue (FR · EN · FA · AR).',
      backToTop: 'Haut de page',
    },
  },
  en: {
    metaTitle: 'Internationalism: Encountering the Conjuncture of War — International Symposium (Feb. 5–6, 2027)',
    metaDescription:
      'International symposium organized by Université Paris 8 Vincennes-Saint-Denis and LLCP (EA 4008) at Campus Condorcet on February 5–6, 2027.',
    brandTitle: 'Internationalism',
    nav: {
      overview: 'Overview',
      axes: 'Axes',
      speakers: 'Speakers',
      practical: 'Practical Info',
      langLabel: 'Language selector',
      menuLabel: 'Primary navigation',
    },
    hero: {
      eyebrow: 'International Symposium',
      titleMain: 'Internationalism',
      titleSub: 'Encountering the Conjuncture of War',
      dates: 'February 5–6, 2027',
      venueShort: 'Campus Condorcet · Centre des Colloques · Paris-Aubervilliers',
      languagesBadge: 'Interventions in French and English (FR/EN)',
      admissionShort: 'Free admission, subject to seating capacity',
      ctaAxes: 'Thematic Axes',
      ctaPractical: 'Practical Information',
    },
    intro: {
      kicker: 'Argument',
      heading: 'Thinking the conjuncture of war on a transnational scale',
      paragraphs: [
        'As regional wars, imperial alignments, and the militarization of infrastructures reshape the global order, this international symposium brings together scholars and critical thinkers to examine the conditions of possibility for a renewed internationalism.',
        'Organized by Université Paris 8 Vincennes-Saint-Denis with LLCP (EA 4008) and hosted at Campus Condorcet, the gathering establishes a space of collective inquiry designed to extend beyond the symposium through multilingual dialogue and future archival publishing.',
      ],
      metaFacts: [
        { label: 'Dates', value: 'February 5–6, 2027' },
        { label: 'Format', value: 'International symposium · 2 days' },
        { label: 'Languages', value: 'French & English (FR/EN)' },
        { label: 'Admission', value: 'Free admission' },
      ],
    },
    axes: {
      kicker: 'Research Architecture',
      heading: 'Six Thematic Axes',
      lead: 'Sessions are structured around six lines of inquiry spanning political philosophy, critical geography, transnational history, and conflict studies.',
    },
    speakers: {
      kicker: 'Confirmed Participation',
      heading: 'Confirmed Speakers',
      lead: 'List of the fourteen speakers confirmed for the February 2027 symposium.',
      countLabel: '14 confirmed speakers',
      orderNote: 'Ordered alphabetically by surname',
    },
    practical: {
      kicker: 'Venue & Organization',
      heading: 'Practical Information',
      scheduleTitle: 'Hours',
      venueTitle: 'Venue',
      accessLabel: 'Transit',
      metroPrefix: 'Metro Line',
      languagesTitle: 'Working Languages',
      languagesBody: 'Interventions in French and English (FR/EN).',
      admissionTitle: 'Admission',
      admissionBody: 'Free admission, subject to seating capacity.',
      institutionsTitle: 'Organizing Institutions & Host Venue',
      programNote: 'The detailed session timetable and panel assignments will be announced shortly.',
    },
    footer: {
      symposiumNote: 'International Symposium · February 5–6, 2027 · Campus Condorcet',
      collectiveNote: 'Editorial architecture prepared for a future multilingual research collective (FR · EN · FA · AR).',
      backToTop: 'Back to top',
    },
  },
};

export function pickText(text: LocalizedText, lang: Locale): string {
  return text[lang] ?? text.en ?? text.fr;
}

export function getPageCopy(lang: Locale): PageCopy {
  if (lang === 'en') return SYMPOSIUM_COPY.en;
  return SYMPOSIUM_COPY.fr;
}
