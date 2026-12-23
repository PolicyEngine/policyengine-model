import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ParameterCard from '../components/parameters/ParameterCard';
import type { ParameterLeaf } from '../types/Variable';

function renderRow(values: ParameterLeaf['values'], unit: string | null = null) {
  const parameter: ParameterLeaf = {
    type: 'parameter', parameter: 'gov.irs.example', label: 'Example', description: null, unit, values,
  };
  render(<ParameterCard parameter={parameter} country="us" isSelected={false} onClick={() => {}} />);
  return screen.getByTitle(/./);
}

describe("The value in a parameter's row", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 23, 12));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it('is the one in force today, not a later or projected one', () => {
    expect(renderRow({ '2025-01-01': 2000, '2026-01-01': 2200, '2027-01-01': 2300, '2100-01-01': 9600 }))
      .toHaveTextContent(/^2,200$/);
  });

  it('changes on the day that a value starts', () => {
    expect(renderRow({ '2026-01-01': 100, '2026-12-23': 200, '2026-12-24': 300 })).toHaveTextContent(/^200$/);
  });

  it('goes by the date where the visitor is', () => {
    // In Auckland it is already 5 January.
    vi.stubEnv('TZ', 'Pacific/Auckland');
    vi.setSystemTime(new Date('2027-01-04T12:00:00Z'));
    expect(renderRow({ '2027-01-04': 100, '2027-01-05': 200, '2027-01-06': 300 })).toHaveTextContent(/^200$/);
  });

  it('is found by date, whatever order the values are in', () => {
    expect(renderRow({ '2100-01-01': 0.5, '2026-01-01': 0.2, '0000-01-01': 0.1 }, '/1')).toHaveTextContent(/^20%$/);
  });

  it('stays until a scheduled change starts', () => {
    expect(renderRow({ '2020-01-01': false, '2027-01-01': true })).toHaveTextContent(/^false$/);
  });

  it('stays until the day that a parameter ends', () => {
    expect(renderRow({ '2025-04-01': 429.8, '2027-04-01': null })).toHaveTextContent(/^429.8$/);
  });

  it('is "—" when no value has started', () => {
    expect(renderRow({ '2027-01-01': 300 })).toHaveTextContent(/^—$/);
  });
});
