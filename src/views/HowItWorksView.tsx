import type { Country } from '../hooks/useCountry';
import type { WorkedCase, WorkedExample } from '../data/workedExamples.server';
import { DocLink, DocPage, DocSection, DocSource, DocTable, readableDate } from '../components/docs/Doc';

const COPY = {
  us: {
    locale: 'en-US',
    currency: 'USD',
    family: 'a single parent in Phoenix, Arizona, with children aged 8 and 5, who earns',
    reform: (
      <>
        A family that owes less tax than its Child Tax Credit can get part of the rest as a refund, up to $1,700 a child.
        Suppose Congress raised that limit to $2,200. We change that one number and calculate again.
      </>
    ),
  },
  uk: {
    locale: 'en-GB',
    currency: 'GBP',
    family: 'a 34-year-old single parent in Manchester, with children aged 8 and 5, who claims Universal Credit, pays a private landlord £800 a month in rent and earns',
    reform: (
      <>
        Once this parent takes home more than £427 a month, each extra pound cuts their Universal Credit by 55p. Suppose
        the government lowered that to 50p. We change that one number and calculate again.
      </>
    ),
  },
} as const;

function Sum({ example, money }: { example: WorkedCase; money: (amount: number) => string }) {
  return (
    <DocTable
      caption="The family’s income, taxes and benefits"
      columns={[{ label: 'Item' }, { label: 'Amount a year', numeric: true, width: '160px' }]}
      rows={[
        ...example.lines.map(line => [line.name, money(line.amount)]),
        [<strong key="n">Income after taxes and benefits</strong>, <strong key="a">{money(example.net)}</strong>],
      ]}
    />
  );
}

export function changedLines(before: WorkedCase, after: WorkedCase): { name: string; change: number }[] {
  const names = [...new Set([...before.lines, ...after.lines].map(line => line.name))];
  const amount = (item: WorkedCase, name: string) => item.lines.find(line => line.name === name)?.amount ?? 0;
  return names
    .map(name => ({ name, change: amount(after, name) - amount(before, name) }))
    .filter(line => Math.abs(line.change) >= 0.5);
}

export default function HowItWorksView({ country, example }: { country: Country; example: WorkedExample }) {
  const copy = COPY[country];
  const uk = country === 'uk';
  const base = `/${country}/model`;
  const money = (amount: number) => new Intl.NumberFormat(copy.locale, {
    style: 'currency', currency: copy.currency, maximumFractionDigits: 0,
  }).format(amount).replace('-', '−');
  const signed = (amount: number) => (amount > 0 ? '+' : '') + money(amount);
  const { today, raise, reform } = example;
  const kept = raise.net - today.net;
  const gained = reform.net - today.net;
  const year = uk ? `${example.year}-${String(example.year + 1).slice(2)}` : String(example.year);

  return (
    <DocPage
      title="How it works"
      answer={(
        <p>
          We write tax and benefit law as code. For one household, that code calculates its taxes and benefits. For a
          sample that represents {uk ? 'the whole UK' : 'the whole country'}, it estimates what a policy costs and who
          gains or loses.
        </p>
      )}
    >
      <DocSection id="family" title="Start with one family">
        <p>
          Take {copy.family} {money(today.pay)} a year. Our code applies each rule for {year} to them:
        </p>
        <Sum example={today} money={money} />
        <p style={{ marginTop: '16px' }}>
          {uk
            ? 'The family pays its rent and council tax out of this total. Universal Credit counts all of this rent, which is under the local limit. We assume a band D home.'
            : 'The total counts SNAP (food stamps) and school meals at their value. It leaves out Medicaid, which everyone in this family qualifies for.'}
        </p>
      </DocSection>

      <DocSection id="raise" title="Change their pay">
        <p>
          Suppose the parent earns {money(raise.pay - today.pay)} more. The family keeps {money(kept)} of it, because
          it pays more tax and receives less in benefits:
        </p>
        <DocTable
          caption="What changes after the raise"
          columns={[{ label: 'Item' }, { label: 'Change a year', numeric: true, width: '160px' }]}
          rows={[
            ...changedLines(today, raise).map(line => [line.name, signed(line.change)]),
            [<strong key="n">What the family keeps</strong>, <strong key="a">{signed(kept)}</strong>],
          ]}
        />
      </DocSection>

      <DocSection id="reform" title="Change the law">
        <p>{copy.reform}</p>
        <p>
          We estimate that the family would gain {money(gained)} a year, which takes its income from {money(today.net)} to{' '}
          {money(reform.net)}.
        </p>
      </DocSection>

      <DocSection id="country" title="Then run it for everyone">
        <p>To estimate a policy’s effect on {uk ? 'the UK' : 'the country'}, we:</p>
        <ol>
          <li>
            take <DocLink href={`${base}/data/pipeline`}>data on a sample of households</DocLink>, each weighted to
            stand for many like it;
          </li>
          <li>calculate every household’s taxes and benefits under today’s law, then under the new law;</li>
          <li>
            add up the differences to see what the policy costs and who gains or loses, and compare poverty and inequality
            under the two laws.
          </li>
        </ol>
        <p>
          The answer depends on <DocLink href={`${base}/rules/coverage`}>{uk ? 'which taxes and benefits we cover' : 'which programs we cover'}</DocLink> and{' '}
          <DocLink href={`${base}/behavioral`}>what we assume</DocLink>, such as whether people change how much they
          work. Before you rely on a result, read our <DocLink href={`${base}/data/validation`}>checks and limits</DocLink>.
        </p>
      </DocSection>

      <DocSection id="run" title="Run it yourself">
        <p>
          Enter a household or change a law in <DocLink href={`https://app.policyengine.org/${country}`}>our app</DocLink>,
          and our servers calculate the result. To run the same models on your own computer, use{' '}
          <DocLink href={`/${country}/python`}>our Python package</DocLink>.{' '}
          <DocLink href="https://github.com/PolicyEngine/policyengine-model/blob/master/scripts/worked_examples.py">
            This script
          </DocLink>{' '}
          computes the family on this page. It uses a newer release than our app, so the app can give slightly different amounts.
        </p>
      </DocSection>

      <DocSource>
        We computed this family on {readableDate(example.computed, country)} with{' '}
        {Object.entries(example.versions).map(([name, version]) => `${name} ${version}`).join(' and ')}. We round each
        amount to the nearest {uk ? 'pound' : 'dollar'}, so a column can differ from its total by {uk ? '£1 or £2' : '$1 or $2'}.
      </DocSource>
    </DocPage>
  );
}
