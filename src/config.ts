// Everything personal about the site lives in this one file.
// Pages and components read from here; projects and posts live in src/content/.
//
// Rule for links: leave a value as an empty string ("") to hide it everywhere.
// Never put a placeholder here; an empty value is simply not shown.

export interface SiteConfig {
  siteName: string;
  siteUrl: string;
  author: string;
  location: string;
  /** Short line under the name on the home page. */
  role: string;
  tagline: string;
  /** Used for search results and structured data. */
  shortBio: string;
  /** One-line author box under each post. */
  authorBlurb: string;
  /** Home and About introduction, one string per paragraph. */
  about: string[];
  /** "Currently exploring" on the home page. Edit freely; order is kept. */
  exploring: string[];
  lang: string;
  ogLocale: string;
  /** Path (inside public/) of the default social sharing image. */
  ogImage: string;
  /** Describes the default sharing image (for screen readers in social apps). */
  ogImageAlt: string;
  /** Path (inside public/) of the profile photo used in structured data. */
  photo: string;
  links: {
    /** Full URL, e.g. "https://receptionai.in" */
    receptionai: string;
    /** Full profile URL, e.g. "https://www.linkedin.com/in/<name>" */
    linkedin: string;
    /** Full profile URL, e.g. "https://github.com/<name>" */
    github: string;
    /** Full profile URL, e.g. "https://www.instagram.com/<handle>" */
    instagram: string;
    /** Plain email address, e.g. "name@domain" (shown as a mailto link) */
    email: string;
    /** WhatsApp number with country code, digits only, e.g. "91" followed by the number */
    whatsapp: string;
  };
}

export const config: SiteConfig = {
  siteName: 'Jinu Joy',

  // The live domain (no trailing slash).
  // Used for canonical URLs, the sitemap, RSS, robots.txt and structured data.
  siteUrl: 'https://jinujoy.com',

  author: 'Jinu Joy',
  location: 'Kochi, Kerala',

  role: 'Engineer. Builder. Founder.',
  tagline: 'Exploring technology, building products, and turning ideas into reality.',

  shortBio:
    'Electronics and communication engineer and founder in Kochi, Kerala. Building ReceptionAI, a WhatsApp receptionist for private clinics, along with embedded hardware and 3D printed parts.',

  authorBlurb: 'Jinu Joy, Kochi. Engineer and founder, building WhatsApp booking for small clinics.',

  about: [
    'I’m an electronics and communication engineer with a strong interest in technology, product development and experimentation.',
    'From embedded systems and electronics to artificial intelligence and software, I enjoy exploring how things work and turning ideas into functional products.',
    'I believe the best way to understand technology is to build with it.',
  ],

  exploring: [
    'Building AI-powered products',
    'Embedded hardware',
    'Computer vision and automation',
    'Product design and prototyping',
  ],

  lang: 'en-IN',
  ogLocale: 'en_IN',

  // Social sharing image: a 1200x630 PNG (WhatsApp, Facebook, LinkedIn and X ignore SVG).
  // A post with a cover image uses its cover instead.
  ogImage: '/og-default.png',
  ogImageAlt: 'The name Jinu Joy in large letters behind a hooded spectre and a swarm of bats, under a clouded moon above a misty pine forest. Engineer, builder, founder.',

  photo: '/jinu.jpeg',

  links: {
    receptionai: 'https://receptionai.in',
    linkedin: '',
    github: '',
    instagram: '',
    email: '',
    // 96332 07915 with India's country code (91). Set to '' to hide it everywhere.
    whatsapp: '919633207915',
  },
};
