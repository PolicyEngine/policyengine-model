import type { Metadata } from 'next';
import ChecksView from '../../../src/views/data/ChecksView';
import { loadChecks } from '../../../src/data/checks.server';
import { docMetadata } from '../../../src/data/docMetadata';
import ValidationComparison from '../../../src/components/comparison/ValidationComparison';
import { loadComparisonData } from '../../../src/data/comparisons';
import { detectComparePeers } from '../../../src/components/comparison/detectComparePeers';

type Search = Promise<{ compare?: string | string[]; country?: string | string[] }>;

export function generateMetadata({ searchParams }: { searchParams: Search }): Promise<Metadata> {
  return docMetadata('checks', searchParams);
}

export default async function ValidationRoute({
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
    return <ChecksView country={country} checks={loadChecks()} />;
  }

  const data = loadComparisonData();
  const activeModelIds = [host, ...parsed.peers];

  return (
    <ValidationComparison data={data} activeModelIds={activeModelIds} />
  );
}
