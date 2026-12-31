import type { Country } from '../hooks/useCountry';
import type { WorkedCase, WorkedExample } from '../data/workedExamples.server';
import { DocLink, DocPage, DocSection, DocSource, DocTable, readableDate } from '../components/docs/Doc';

const COPY = {
  us: {
    locale: 'en-US',
    currency: 'USD',
    family: 'a single parent in Columbus, Ohio, with children aged 8 and 5, who earns',
    reform: (
      <>
        Suppose Congress let families receive the whole $2,200 Child Tax Credit as a refund. Today the law caps the
        refund at $1,700 a child. We change that one number and run the same family again.
      </>
    ),
  },
  uk: {
    locale: 'en-GB',
    currency: 'GBP',
    family: 'a single parent in the North West of England, with children aged 8 and 5 and rent of £800 a month, who earns',
    reform: (
      <>
        Suppose the government cut the Universal Credit taper from 55% to 50%, so claimants lost 50p of each extra pound
        of take-home pay instead of 55p. We change that one number and run the same family again.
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
        [<strong key="n">What the family has after taxes and benefits</strong>, <strong key="a">{money(example.net)}</strong>],
      ]}
    />
  );
}

export function changedLines(before: WorkedCase, after: WorkedCase): { name: string; change: number }[] {
  const names = [...new Set([...before.lines, ...after.lines].map(line => line.name))];
  const amount = (item: WorkedCase, name: string) => item.lines.find(line => line.name === name)?.amount ?? 0;
  return names
    .map(name => ({ name, change: amount(after, name) - amount(before, name) }))
    .filter(line => line.change !== 0);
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
          We write tax and benefit law as code. Give that code one household and it returns the household’s taxes and
          benefits. Give it data that represents {uk ? 'the whole UK' : 'the whole country'} and it estimates what a
          policy costs and who gains or loses.
        </p>
      )}
    >
      <DocSection id="family" title="Start with one family">
        <p>
          Take {copy.family} {money(today.pay)}. In {year}, our code applies each rule to them in turn:
        </p>
        <Sum example={today} money={money} />
        <p style={{ marginTop: '16px' }}>
          {uk
            ? 'The total is before the family pays its rent.'
            : 'Everyone in this family also qualifies for Medicaid. We leave its value out of the total.'}
        </p>
      </DocSection>

      <DocSection id="raise" title="Change their pay">
        <p>
          Now their boss gives them a {money(raise.pay - today.pay)} raise. They keep {money(kept)} of it, because
          they pay more tax and receive less in benefits:
        </p>
        <DocTable
          caption="What changes after the raise"
          columns={[{ label: 'Item' }, { label: 'Change a year', numeric: true, width: '160px' }]}
          rows={[
            ...changedLines(today, raise).map(line => [line.name, signed(line.change)]),
            [<strong key="n">What the family has left</strong>, <strong key="a">{signed(kept)}</strong>],
          ]}
        />
      </DocSection>

      <DocSection id="reform" title="Change the law">
        <p>{copy.reform}</p>
        <p>
          The family would have {money(gained)} more a year: {money(reform.net)}, up from {money(today.net)}.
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
            add up the differences to get the cost, who gains and loses, and the change in poverty and inequality.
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
          <DocLink href={`https://app.policyengine.org/${country}`}>Our app</DocLink> does all of this in the browser:
          enter a household or change a law, then see the result. To run the same models in code, use{' '}
          <DocLink href={`/${country}/python`}>our Python package</DocLink>.{' '}
          <DocLink href="https://github.com/PolicyEngine/policyengine-model/blob/master/scripts/worked_examples.py">
            This script
          </DocLink>{' '}
          computes the family on this page.
        </p>
      </DocSection>

      <DocSource>
        We computed this family on {readableDate(example.computed, country)} with{' '}
        {Object.entries(example.versions).map(([name, version]) => `${name} ${version}`).join(' and ')}. We round each
        amount to the nearest {uk ? 'pound' : 'dollar'}.
      </DocSource>
    </DocPage>
  );
}
