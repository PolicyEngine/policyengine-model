import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import VariableDetail from '../components/variables/VariableDetail';
import ParametersPage from '../views/rules/ParametersPage';

const commit = 'a'.repeat(40);
const version = '2.179.2';

function dashboardResponse(moduleName: string | null) {
  const result = {
    version,
    variables: { income_tax: { name: 'income_tax', moduleName, entity: 'person' } },
    parameters: { 'gov.hmrc.rate': { type: 'parameter', parameter: 'gov.hmrc.rate', label: 'Rate' } },
  };
  return Response.json({ status: 'ok', message: null, result });
}

describe('Metadata used by the rule explorers', () => {
  it('displays UK parameters without requesting a variable map', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(dashboardResponse(null));
    render(<ParametersPage country="uk" />);

    expect(await screen.findByText('UK government')).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledOnce();
  });

  it('links enriched UK variables to the matched release commit', async () => {
    vi.resetModules();
    const { fetchMetadata } = await import('../data/fetchMetadata');
    vi.mocked(fetch)
      .mockResolvedValueOnce(dashboardResponse(null))
      .mockResolvedValueOnce(Response.json({
        source: { repo: 'PolicyEngine/policyengine-uk', version, commit },
        modules: { income_tax: 'gov.hmrc.income_tax.income_tax' },
      }));
    const metadata = await fetchMetadata('uk');
    render(<VariableDetail country="uk" variable={metadata.variables.income_tax} {...metadata} />);

    expect(screen.getByRole('link', { name: 'View source' })).toHaveAttribute('href',
      `https://github.com/PolicyEngine/policyengine-uk/blob/${commit}/policyengine_uk/variables/gov/hmrc/income_tax/income_tax.py`);
  });

  it('keeps US variable source links on main', async () => {
    vi.resetModules();
    const { fetchMetadata } = await import('../data/fetchMetadata');
    vi.mocked(fetch).mockResolvedValueOnce(dashboardResponse('gov.irs.income.income_tax'));
    const metadata = await fetchMetadata('us');
    render(<VariableDetail country="us" variable={metadata.variables.income_tax} {...metadata} />);

    expect(screen.getByRole('link', { name: 'View source' })).toHaveAttribute('href',
      'https://github.com/PolicyEngine/policyengine-us/blob/main/policyengine_us/variables/gov/irs/income/income_tax.py');
    expect(fetch).toHaveBeenCalledOnce();
  });
});
