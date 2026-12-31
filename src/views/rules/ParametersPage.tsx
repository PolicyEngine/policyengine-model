import PageHeader from '../../components/layout/PageHeader';
import ParameterExplorer from '../../components/parameters/ParameterExplorer';

export default function ParametersPage({ country }: { country: string }) {
  return (
    <div>
      <PageHeader
        category="Rules"
        title="Parameters"
        description="Explore every parameter in the PolicyEngine model — tax rates, thresholds, benefit amounts, and eligibility rules. Search, filter, and view value histories."
      />
      <ParameterExplorer key={country} country={country} />
    </div>
  );
}
