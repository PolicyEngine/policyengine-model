import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import VariableDetail from '../components/variables/VariableDetail';
import ParametersPage from '../views/rules/ParametersPage';
import { ROUTES, serveCatalog } from './catalogAnswers';

const commit = 'a'.repeat(40);
const version = '2.179.2';

async function readIncomeTax(country: 'us' | 'uk', moduleName: string | null) {
  vi.resetModules();
  const { fetchVariables } = await import('../data/fetchMetadata');
  const catalog = serveCatalog({
    variables: [{ name: 'income_tax', module_name: moduleName }],
    countryPackageVersion: version,
    moduleMap: {
      source: { repo: 'PolicyEngine/policyengine-uk', version, commit },
      modules: { income_tax: 'gov.hmrc.income_tax.income_tax' },
    },
  });
  const { variables } = await fetchVariables(country);
  render(<VariableDetail country={country} variable={variables.income_tax} variables={variables} />);
  return catalog;
}

describe('Metadata used by the rule explorers', () => {
  it('displays UK parameters without reading variables, their map or the search file', async () => {
    const catalog = serveCatalog({ parameters: { 'gov.hmrc.rate': { label: 'Rate' } } });
    render(<ParametersPage country="uk" />);

    expect(await screen.findByText('UK government')).toBeInTheDocument();
    const unused = [ROUTES.variables, ROUTES.version, ROUTES.moduleMap, ROUTES.searchFile];
    expect(unused.map(catalog.count)).toEqual([0, 0, 0, 0]);
  });

  it('links enriched UK variables to the matched release commit', async () => {
    await readIncomeTax('uk', null);

    expect(screen.getByRole('link', { name: 'View source' })).toHaveAttribute('href',
      `https://github.com/PolicyEngine/policyengine-uk/blob/${commit}/policyengine_uk/variables/gov/hmrc/income_tax/income_tax.py`);
  });

  it('keeps US variable source links on main', async () => {
    await readIncomeTax('us', 'gov.irs.income.income_tax');

    expect(screen.getByRole('link', { name: 'View source' })).toHaveAttribute('href',
      'https://github.com/PolicyEngine/policyengine-us/blob/main/policyengine_us/variables/gov/irs/income/income_tax.py');
    expect(fetch).toHaveBeenCalledOnce();
  });
});
