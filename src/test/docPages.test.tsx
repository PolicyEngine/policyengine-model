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
      expect(Math.abs(sum - item.net)).toBeLessThanOrEqual(3);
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

  it('states the figures that the comparisons hold', () => {
    const page = text(<ChecksView country="us" checks={checks} />);
    const gaps = checks.us.cbo.options.map(option => Math.abs(option.gap)).sort((a, b) => a - b);
    const middle = (gaps[gaps.length / 2 - 1] + gaps[gaps.length / 2]) / 2;
    expect(checks.us.cbo.median).toBeCloseTo(middle, 10);
    expect(checks.us.cbo.within25).toBe(gaps.filter(gap => gap <= 0.25).length);
    expect(page).toContain(`by ${Math.round(middle * 100)}% in the middle case`);
    for (const option of checks.us.cbo.options) {
      expect(option.gap).toBeCloseTo(option.ours / option.cbo - 1, 10);
      expect(page).toContain(option.name);
    }
  });

  it('shows the UK comparisons with their dates and versions', () => {
    const page = text(<ChecksView country="uk" checks={checks} />);
    expect(page).toContain(`${checks.uk.obr.close} of the ${checks.uk.obr.amounts}`);
    expect(page).toContain('26 October 2026');
    expect(page).toContain('2020-21');
  });
});

describe('assumptions and data', () => {
  it('says that UK investors respond and US ones do not', () => {
    const props = { release: '1.2.3', readAt: '2026-12-31T00:00:00Z' };
    expect(text(<AssumptionsView country="uk" {...props} />)).toContain('they sell less when tax on their gains goes up');
    expect(text(<AssumptionsView country="us" {...props} />)).toContain('sell investments as they do now');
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
