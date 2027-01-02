import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { loadChecks } from '../data/checks.server';
import { loadWorkedExample } from '../data/workedExamples.server';
import AssumptionsView from '../views/AssumptionsView';
import HowItWorksView, { changedLines } from '../views/HowItWorksView';
import ChecksView from '../views/data/ChecksView';
import DataView from '../views/data/DataView';

const text = (element: React.ReactElement) => renderToStaticMarkup(element).replace(/<[^>]*>/g, ' ').replace(/&#x27;/g, "'").replace(/\s+/g, ' ');

describe('worked families', () => {
  it.each(['us', 'uk'] as const)('adds up in every %s case', country => {
    const { today, raise, reform } = loadWorkedExample(country);
    for (const item of [today, raise, reform]) {
      const sum = item.lines.reduce((total, line) => total + line.amount, 0);
      expect(Math.abs(sum - item.net)).toBeLessThanOrEqual(1);
    }
    const kept = changedLines(today, raise).reduce((total, line) => total + line.change, 0);
    expect(Math.abs(kept - (raise.net - today.net))).toBeLessThanOrEqual(3);
  });

  it('names the versions that computed it', () => {
    const example = loadWorkedExample('uk');
    expect(text(<HowItWorksView country="uk" example={example} />)).toContain(example.versions['policyengine-uk']);
  });
});

describe('checks and limits', () => {
  const checks = loadChecks();

  it('shows the TAXSIM figures and points to the scorecard for reforms', () => {
    const markup = renderToStaticMarkup(<ChecksView country="us" checks={checks} />);
    const last = checks.us.taxsim.years[checks.us.taxsim.years.length - 1];
    expect(markup).toContain(`${last.federal.toFixed(1)}%`);
    expect(markup).toContain('href="https://www.policyengine.org/scorecard?view=validation"');
    expect(markup).not.toContain('median');
    expect(text(<ChecksView country="us" checks={checks} />)).toContain('Other agencies’ estimates of what a policy will cost depend on');
  });

  it('shows the UK comparisons with their dates and versions', () => {
    const page = text(<ChecksView country="uk" checks={checks} />);
    expect(page).toContain(`${checks.uk.obr.close} of our ${checks.uk.obr.amounts} amounts`);
    const { amounts, bins } = checks.uk.obr;
    const ratios = Object.entries(bins).filter(([bin]) => !['both_zero', 'obr_zero'].includes(bin));
    expect(ratios.reduce((sum, [, count]) => sum + count, 0)).toBe(amounts - bins.obr_zero);
    expect(page).toContain(`In ${bins.obr_zero} of the ${amounts}, the OBR’s figure is zero, so there is no percentage.`);
    expect(page).toContain('Ours uses that tax year’s rates, but forecasts of prices and pay for the calendar year.');
    expect(page).toContain('26 October 2026');
    expect(page).toContain('2020-21');
  });
});

describe('assumptions and data', () => {
  it('says that UK investors respond and US ones do not', () => {
    const props = { release: '1.2.3', readAt: '2026-12-31T00:00:00Z' };
    const fixed = { incomeElasticity: 0, substitutionElasticity: 0, gainsElasticity: 0 };
    const uk = text(<AssumptionsView country="uk" {...props} defaults={{ ...fixed, gainsElasticity: 1, employerNiOnPay: 1 }} />);
    expect(uk).toContain('let capital gains fall when the tax on them rises');
    expect(uk).toContain('their gains fall by 6.25%');
    expect(uk).toContain('pass the whole cost on through pay');
    expect(uk).toContain('For one family that you enter in our app, we generally assume they claim what they qualify for.');
    expect(text(<AssumptionsView country="us" {...props} defaults={fixed} />)).toContain('hold people’s earnings and long-term capital gains fixed');
  });

  it.each([
    ['us', { substitutionElasticity: 0, gainsElasticity: 0 }, 'Our standard US estimate is static.'],
    ['uk', { substitutionElasticity: 0, gainsElasticity: 1 }, 'keeps work fixed, but lets people cash in fewer gains when the tax on them rises. Employers can still pass'],
    ['us', { substitutionElasticity: 0.2, gainsElasticity: 0 }, 'Our standard US estimate is partial dynamic.'],
  ] as const)('names the standard %s estimate from its defaults %o', (country, responses, sentence) => {
    const page = text(<AssumptionsView country={country} release="9" readAt="2026-12-31T00:00:00Z" defaults={{ incomeElasticity: 0, employerNiOnPay: 1, ...responses }} />);
    expect(page).toContain(sentence);
    expect(page.includes('Conventional:')).toBe(country === 'us');
  });

  it('rewrites its sentences when the release changes a default', () => {
    const page = text(<AssumptionsView country="us" release="9" readAt="2026-12-31T00:00:00Z" defaults={{ incomeElasticity: 0, substitutionElasticity: 0.2, gainsElasticity: -0.5 }} />);
    expect(page).toContain('let earnings respond to taxes and benefits');
    expect(page).not.toContain('People earn what they earn now.');
  });

  it('shows the app\u2019s records beside the newest package\u2019s', () => {
    const file = (households: number) => ({ name: 'n', households, year: 2024, repo: 'policyengine/x' });
    const release = (version: string, size: number) => ({
      version, us: { national: file(size), local: file(size * 2) }, uk: { national: file(size), local: file(size * 2) },
    });
    const page = text(<DataView country="us" datasets={{ fetchedAt: '2026-12-31T00:00:00Z', live: release('6.1.0', 1234), latest: release('6.2.0', 5678) }} />);
    expect(page).toContain('run on 1,234 household records');
    expect(page).toMatch(/The country 1,234 5,678/);
  });
});
