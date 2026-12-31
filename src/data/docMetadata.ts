import 'server-only';
import type { Metadata } from 'next';
import { detectCountry } from '../components/comparison/detectCountry';

/** Each documentation page's title, description and public address. */
export const DOC_PAGES = {
  overview: {
    path: '',
    title: 'How it works',
    us: 'How PolicyEngine turns tax and benefit law into an estimate, for one family and for the whole country.',
    uk: 'How PolicyEngine turns tax and benefit law into an estimate, for one family and for the whole UK.',
  },
  coverage: {
    path: '/rules/coverage',
    title: 'What we cover',
    us: 'Every US tax and benefit program PolicyEngine calculates, by state, with what is missing.',
    uk: 'Every UK tax and benefit PolicyEngine calculates, by nation, with what is missing.',
  },
  data: {
    path: '/data/pipeline',
    title: 'Data',
    us: 'The households behind PolicyEngine’s US estimates, what we match them to, and how to get the file.',
    uk: 'The households behind PolicyEngine’s UK estimates, what we match them to, and how to get access.',
  },
  build: {
    path: '/data/build',
    title: 'How we build the data',
    us: 'Each step from survey and tax records to the household files behind PolicyEngine’s US estimates.',
    uk: 'Each step from survey and tax records to the household files behind PolicyEngine’s UK estimates.',
  },
  assumptions: {
    path: '/behavioral',
    title: 'Assumptions',
    us: 'What a PolicyEngine US estimate includes by default, what you can switch on, and what it leaves out.',
    uk: 'What a PolicyEngine UK estimate includes by default, what you can switch on, and what it leaves out.',
  },
  checks: {
    path: '/data/validation',
    title: 'Checks and limits',
    us: 'How PolicyEngine’s US results compare with TAXSIM and official figures, and what those checks can’t show.',
    uk: 'How PolicyEngine’s UK results compare with HMRC and other official figures, and what those checks can’t show.',
  },
} as const;

export async function docMetadata(
  page: keyof typeof DOC_PAGES,
  searchParams: Promise<{ country?: string | string[] }>,
): Promise<Metadata> {
  const country = await detectCountry((await searchParams).country);
  const { path, title, [country]: description } = DOC_PAGES[page];
  const url = `https://www.policyengine.org/${country}/model${path}`;
  const fullTitle = `${title} | PolicyEngine ${country.toUpperCase()}`;
  return {
    title: fullTitle,
    description,
    alternates: { canonical: url },
    openGraph: { title: fullTitle, description, url, siteName: 'PolicyEngine' },
  };
}
