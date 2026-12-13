import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import ParameterDetail, { paramTreeUrl } from '../components/parameters/ParameterDetail';
import type { Parameter } from '../types/Variable';

describe('parameter tree URL', () => {
  it.each([
    ['us', '/us/model/rules/parameters', '/us/model/param-tree-us.json'],
    ['uk', '/uk/model/rules/parameters', '/uk/model/param-tree-uk.json'],
    ['uk', '/uk/rules/parameters', '/uk/param-tree-uk.json'],
    ['us', '/rules/parameters', '/param-tree-us.json'],
  ])('fetches the %s tree from %s at %s', (country, pathname, url) => {
    expect(paramTreeUrl(country, pathname)).toBe(url);
  });
});

describe('ParameterDetail', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    window.history.replaceState(null, '', '/');
  });

  it('loads the tree under the mount prefix, so policyengine.org serves it', async () => {
    window.history.replaceState(null, '', '/uk/model/rules/parameters');
    const fetchImpl = vi.fn<typeof fetch>(async () => new Response(JSON.stringify(['gov/hmrc/income_tax/rates/uk.yaml'])));
    vi.stubGlobal('fetch', fetchImpl);
    const parameter = {
      type: 'parameter',
      parameter: 'gov.hmrc.income_tax.rates.uk',
      label: 'Income tax rates',
      description: null,
      unit: null,
      period: null,
      values: {},
    } as unknown as Parameter;
    render(<ParameterDetail parameter={parameter} country="uk" />);
    await waitFor(() => expect(fetchImpl).toHaveBeenCalled());
    expect(String(fetchImpl.mock.calls[0][0])).toBe('/uk/model/param-tree-uk.json');
  });
});
