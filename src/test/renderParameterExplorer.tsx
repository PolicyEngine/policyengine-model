import { render } from '@testing-library/react';
import { vi } from 'vitest';
import { serveCatalog, type StoredCatalog } from './catalogAnswers';

/** Open the parameter explorer as a newly loaded page, which has read nothing yet. */
export async function renderParameterExplorer(country: string, stored: StoredCatalog) {
  vi.resetModules();
  const { default: ParameterExplorer } = await import('../components/parameters/ParameterExplorer');
  const catalog = serveCatalog(stored);
  render(<ParameterExplorer country={country} />);
  return catalog;
}
