import { useState, useEffect } from 'react';
import PageHeader from '../../components/layout/PageHeader';
import ParameterExplorer from '../../components/parameters/ParameterExplorer';
import { fetchMetadataRaw } from '../../data/fetchMetadata';
import type { Metadata } from '../../types/Variable';
import { colors, typography, spacing } from '../../designTokens';

export default function ParametersPage({ country }: { country: string }) {
  const [parameters, setParameters] = useState<Metadata['parameters'] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchMetadataRaw(country)
      .then((metadata) => setParameters(metadata.parameters ?? {}))
      .catch((err) => setError(err.message));
  }, [country]);

  return (
    <div>
      <PageHeader
        category="Rules"
        title="Parameters"
        description="Explore every parameter in the PolicyEngine model — tax rates, thresholds, benefit amounts, and eligibility rules. Search, filter, and view value histories."
      />

      {error && (
        <p style={{ color: colors.error, fontSize: typography.fontSize.sm }}>
          Failed to load metadata: {error}
        </p>
      )}

      {!parameters && !error && (
        <div style={{ padding: spacing['4xl'], textAlign: 'center' }}>
          <p style={{ color: colors.text.tertiary, fontSize: typography.fontSize.sm }}>
            Loading parameters...
          </p>
        </div>
      )}

      {parameters && (
        <ParameterExplorer
          parameters={parameters}
          country={country}
        />
      )}
    </div>
  );
}
