import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('next/navigation', () => ({
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
}));

import ValidationPage from '../views/data/ValidationPage';
import BehavioralResponses from '../components/theory/BehavioralResponses';
import { BLOG_URL, cboDefaults, OBR_LABOUR_SUPPLY_NOTE_URL, sources, ukCapitalGains, UK_BEHAVIOURAL_REPORT_URL, UK_CAPITAL_GAINS_SOURCE_URL, ukLabourSupply } from '../data/elasticities';

describe('Validation page', () => {
  it('points the UK to the scorecard, not TAXSIM', () => {
    const { container } = render(<ValidationPage country="uk" />);
    expect(screen.getByText(/compares its UK estimates with figures that others publish/)).toBeInTheDocument();
    const link = container.querySelector('a[href="https://www.policyengine.org/scorecard?country=uk"]');
    expect(link).toHaveTextContent('Open the UK scorecard');
    expect(container.textContent).not.toMatch(/TAXSIM|federal|state income/);
  });

  it('keeps the US TAXSIM validation', () => {
    const { container } = render(<ValidationPage country="us" />);
    expect(
      screen.getByText(
        "PolicyEngine validates its tax calculations against NBER's TAXSIM model, comparing income tax results for more than 100,000 households. The TAXSIM dashboard shows the full comparison.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('TAXSIM dashboard')).toBeInTheDocument();
    expect(container.querySelector('a[href="https://www.policyengine.org/us/taxsim/dashboard"]')).toHaveTextContent('View the dashboard');
  });
});

describe('Capital gains elasticity', () => {
  it('shows policyengine-uk’s retention-rate response for the UK', () => {
    const { container } = render(<BehavioralResponses country="uk" />);
    expect(screen.getByText(/scales each person’s/)).toBeInTheDocument();
    for (const value of [ukCapitalGains.retentionElasticity, ...ukCapitalGains.sensitivities]) {
      expect(screen.getByText(value.toFixed(2))).toBeInTheDocument();
    }
    expect(container.querySelector(`a[href="${UK_CAPITAL_GAINS_SOURCE_URL}"]`)).toHaveTextContent(sources.ukCapitalGains);
    expect(screen.queryByText(sources.capitalGains)).toBeNull();
    expect(screen.queryByText(cboDefaults.capitalGainsPersistent.toFixed(2))).toBeNull();
  });

  it('keeps the CBO elasticities for the US', () => {
    render(<BehavioralResponses country="us" />);
    expect(screen.getByText(cboDefaults.capitalGainsPersistent.toFixed(2))).toBeInTheDocument();
    expect(screen.getByText(cboDefaults.capitalGainsTransitory.toFixed(2))).toBeInTheDocument();
    expect(screen.getByText(sources.capitalGains)).toHaveTextContent(
      'PolicyEngine US defaults to zero for the capital gains response.',
    );
    expect(screen.queryByText(/scales each person’s/)).toBeNull();
  });
});

describe('Labour supply responses', () => {
  it('shows the values PolicyEngine uses when the UK response is on, not the CBO presets', () => {
    const { container } = render(<BehavioralResponses country="uk" />);
    expect(screen.getByText('Labour supply elasticities')).toBeInTheDocument();
    expect(screen.getByText(/static on labour supply unless a reform turns the response on/)).toBeInTheDocument();
    expect(screen.getByText('Income elasticity')).toBeInTheDocument();
    expect(screen.getByText('Substitution elasticity')).toBeInTheDocument();
    expect(screen.getAllByText('central')).toHaveLength(2);
    expect(screen.queryAllByText('default')).toHaveLength(0);
    expect(screen.getByText(ukLabourSupply.incomeElasticity.toFixed(2))).toBeInTheDocument();
    expect(screen.getAllByText(ukLabourSupply.substitutionElasticity.toFixed(2)).length).toBeGreaterThan(0);
    expect(container.textContent).toContain('Illustration with PolicyEngine’s central values');
    expect(container.querySelector(`a[href="${UK_BEHAVIOURAL_REPORT_URL}"]`)).not.toBeNull();
    expect(container.querySelector(`a[href="${OBR_LABOUR_SUPPLY_NOTE_URL}"]`)).not.toBeNull();
    for (const gone of ['CBO preset elasticity parameters', 'Substitution elasticity by earnings decile', 'elasticity of taxable income', sources.elasticityReview]) {
      expect(container.textContent, gone).not.toContain(gone);
    }
    expect(container.querySelector(`a[href="${BLOG_URL}"]`)).toBeNull();
  });

  it('keeps the US CBO presets and methodology link', () => {
    const { container } = render(<BehavioralResponses country="us" />);
    expect(screen.getByText('CBO preset elasticity parameters')).toBeInTheDocument();
    expect(screen.getByText('Substitution elasticity by earnings decile')).toBeInTheDocument();
    expect(screen.getByText(sources.laborSupply)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Read our full methodology/ })).toHaveAttribute(
      'href',
      'https://www.policyengine.org/us/research/us-behavioral-responses',
    );
    expect(container.textContent).toContain('responses using the elasticity of taxable income framework');
    expect(screen.queryByText('Labour supply elasticities')).toBeNull();
  });
});

describe('UK pay changes', () => {
  it('explains employer NI incidence and the residual split', () => {
    const { container } = render(<BehavioralResponses country="uk" />);
    expect(container).toHaveTextContent(/employer National Insurance \(NI\).*employees receive 100%.*same year/i);
    expect(container).toHaveTextContent(/consumers and capital each bear 50% of any remaining cost change/i);
  });

  it('distinguishes NI earnings, returned cash and the pay reduction for all workers', () => {
    const { container } = render(<BehavioralResponses country="uk" />);
    expect(container).toHaveTextContent(/6 April 2029.*£2,000.*pension salary sacrifice/);
    expect(container).toHaveTextContent(/excess counts only towards Class 1 NI earnings/i);
    expect(container).toHaveTextContent(/returned cash pay defaults to £0 unless supplied/i);
    expect(container).toHaveTextContent(/reduces pay by 0\.16%.*including those who sacrifice no salary/i);
  });

  it('explains how the optional OBR response affects later calculations', () => {
    const { container } = render(<BehavioralResponses country="uk" />);
    expect(container).toHaveTextContent(/OBR calculation updates employment income for subsequent calculations in the simulation/);
  });

  it('links to the pinned UK formulas and parameters', () => {
    const { container } = render(<BehavioralResponses country="uk" />);
    const root = 'https://github.com/PolicyEngine/policyengine-uk/blob/3.11.1/policyengine_uk/';
    for (const file of [
      'employment_income.py', 'employer_ni_fixed_employer_cost_change.py',
      'employee_incidence.yaml', 'consumer_incidence.yaml', 'capital_incidence.yaml',
      'salary_sacrifice_pension_cap.yaml', 'salary_sacrifice_pension_ni_excess.py',
      'salary_sacrifice_returned_to_income.py', 'salary_sacrifice_broad_base_haircut.py',
      'salary_sacrifice_broad_base_haircut_rate.yaml', 'labour_supply.py',
    ]) {
      expect(container.querySelector(`a[href^="${root}"][href$="/${file}"]`), file).toBeInTheDocument();
    }
  });

  it('keeps UK pay mechanisms and sources off the US page', () => {
    const { container } = render(<BehavioralResponses country="us" />);
    expect(container).not.toHaveTextContent(/National Insurance|salary sacrifice|Class 1 NI|OBR|£2,000|0\.16%/i);
    expect(container.querySelector('a[href*="policyengine-uk"]')).toBeNull();
  });
});
