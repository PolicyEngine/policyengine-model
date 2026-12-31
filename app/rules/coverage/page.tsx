import type { Metadata } from 'next';
import CoverageView from '../../../src/views/rules/CoverageView';
import { loadCoverage } from '../../../src/data/coverage.server';
import { docMetadata } from '../../../src/data/docMetadata';
import CoverageMatrix from '../../../src/components/comparison/CoverageMatrix';
import PageHeader from '../../../src/components/layout/PageHeader';
import { loadComparisonData } from '../../../src/data/comparisons';
import { detectComparePeers } from '../../../src/components/comparison/detectComparePeers';

type Search = Promise<{ compare?: string | string[]; country?: string | string[] }>;

export function generateMetadata({ searchParams }: { searchParams: Search }): Promise<Metadata> {
  return docMetadata('coverage', searchParams);
}

/**
 * Coverage route — branches on `?compare=`. Empty (PE-only) lists what the
 * calculator covers, in the server's HTML; non-empty renders the
 * `CoverageMatrix` filtered to the host PE model plus selected peers,
 * preserving host-first row order.
 */
export default async function CoverageRoute({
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
    return <CoverageView country={country} coverage={loadCoverage(country)} />;
  }

  const data = loadComparisonData();
  const order = [host, ...parsed.peers];
  const orderIndex = new Map(order.map((id, i) => [id, i]));
  const filteredModels = data.models
    .filter((m) => orderIndex.has(m.id))
    .sort(
      (a, b) =>
        (orderIndex.get(a.id) ?? Infinity) -
        (orderIndex.get(b.id) ?? Infinity),
    );

  return (
    <div>
      <PageHeader category="Rules" title="Coverage tracker" />
      <CoverageMatrix data={{ ...data, models: filteredModels }} />
    </div>
  );
}
