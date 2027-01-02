import type { Metadata } from 'next';
import { detectCountry } from '../../../src/components/comparison/detectCountry';
import { docMetadata } from '../../../src/data/docMetadata';
import PipelinePage from '../../../src/views/data/PipelinePage';

type Search = Promise<{ country?: string | string[] }>;

export function generateMetadata({ searchParams }: { searchParams: Search }): Promise<Metadata> {
  return docMetadata('build', searchParams);
}

/** The build, step by step, for readers who want more than the Data page. */
export default async function BuildRoute({ searchParams }: { searchParams: Search }) {
  return <PipelinePage country={await detectCountry((await searchParams).country)} />;
}
