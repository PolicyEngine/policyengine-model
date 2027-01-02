import type { Metadata } from 'next';
import DataView from '../../../src/views/data/DataView';
import { loadDatasets } from '../../../src/data/datasets.server';
import { docMetadata } from '../../../src/data/docMetadata';
import PageHeader from '../../../src/components/layout/PageHeader';
import PipelineComparison from '../../../src/components/comparison/PipelineComparison';
import { loadComparisonData } from '../../../src/data/comparisons';
import { detectComparePeers } from '../../../src/components/comparison/detectComparePeers';

type Search = Promise<{ compare?: string | string[]; country?: string | string[] }>;

export function generateMetadata({ searchParams }: { searchParams: Search }): Promise<Metadata> {
  return docMetadata('data', searchParams);
}

export default async function PipelineRoute({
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
    return <DataView country={country} datasets={loadDatasets()} />;
  }

  const data = loadComparisonData();
  const activeModelIds = [host, ...parsed.peers];

  return (
    <div>
      <PageHeader category="Data" title="Microdata pipeline" />
      <PipelineComparison data={data} activeModelIds={activeModelIds} />
    </div>
  );
}
