import type { Metadata } from 'next';
import HowItWorksView from '../src/views/HowItWorksView';
import { docMetadata } from '../src/data/docMetadata';
import { loadWorkedExample } from '../src/data/workedExamples.server';
import OverviewPageClient from '../src/views/OverviewPageClient';
import AboutThisModel from '../src/components/comparison/AboutThisModel';
import { detectComparePeers } from '../src/components/comparison/detectComparePeers';

type Search = Promise<{ compare?: string | string[]; country?: string | string[] }>;

export function generateMetadata({ searchParams }: { searchParams: Search }): Promise<Metadata> {
  return docMetadata('overview', searchParams);
}

/**
 * Overview route. By default it explains how an estimate is made, in the
 * server's HTML. With `?compare=`, it shows the "About this model" block
 * (transparency, freshness, artifacts, usage) beside the chosen peers.
 */
export default async function OverviewRoute({
  searchParams,
}: {
  searchParams: Search;
}) {
  const sp = await searchParams;
  const { country, host, parsed } = await detectComparePeers(
    sp.compare,
    sp.country,
  );

  if (!parsed.compareMode) {
    return <HowItWorksView country={country} example={loadWorkedExample(country)} />;
  }
  return (
    <OverviewPageClient
      country={country}
      aboutBlock={<AboutThisModel activeModelIds={[host, ...parsed.peers]} />}
    />
  );
}
