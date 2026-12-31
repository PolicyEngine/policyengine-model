import type { ReactNode } from 'react';
import type { Country } from '../hooks/useCountry';
import { DocLink, DocPage, DocSection, DocSource, DocTable, readableDate } from '../components/docs/Doc';

interface Row { topic: string; standard: ReactNode; change: ReactNode }

const US: Row[] = [
  {
    topic: 'Work and pay',
    standard: 'People keep the jobs, hours and pay they have now.',
    change: 'Yes. You can set how strongly people respond to taxes and benefits. Workers then earn more or less, but nobody starts or stops working.',
  },
  {
    topic: 'Selling investments',
    standard: 'People sell the same investments whatever the tax rate.',
    change: 'Yes. You can set how much they hold back when the rate rises.',
  },
  {
    topic: 'Claiming benefits',
    standard: 'Not everyone who qualifies for a benefit claims it. We decide who does from survey answers and official counts, program by program.',
    change: 'Not in our app. A reform changes who qualifies and how much they get, and we keep each household’s decision to claim.',
  },
  {
    topic: 'State taxes and benefits',
    standard: 'They change wherever state law follows federal law. For example, Massachusetts sets its earned income credit as a share of the federal one.',
    change: 'You can change state rules yourself. We don’t predict what state legislatures would do in response.',
  },
  {
    topic: 'The economy',
    standard: 'Growth, prices, interest rates and employment stay as forecast.',
    change: 'No.',
  },
  {
    topic: 'Tax evasion',
    standard: 'A reform doesn’t change how much tax people evade.',
    change: 'No.',
  },
];

const UK: Row[] = [
  {
    topic: 'Work and pay',
    standard: 'People keep the jobs and hours they have now. If employer National Insurance changes, employers pass the whole change on to pay.',
    change: 'Yes. You can set how strongly people respond to taxes and benefits. Employees then earn more or less, but nobody starts or stops working.',
  },
  {
    topic: 'Selling investments',
    standard: 'People realise fewer gains when tax on them rises. For example, if somebody’s rate goes from 20% to 25%, they realise 6.25% less.',
    change: 'Yes. You can make the response stronger or weaker, or turn it off.',
  },
  {
    topic: 'Claiming benefits',
    standard: 'Not everyone who qualifies for a benefit claims it. We decide who does from survey answers and official figures, benefit by benefit.',
    change: 'Not in our app. A reform changes who qualifies and how much they get, and we mostly keep each household’s decision to claim. Child Benefit is an exception: families who opted out because of the tax charge come back if a reform cuts it.',
  },
  {
    topic: 'The economy',
    standard: 'Growth, prices, interest rates and employment stay as the OBR forecasts.',
    change: 'No.',
  },
  {
    topic: 'Tax evasion',
    standard: 'A reform doesn’t change how much tax people evade.',
    change: 'No.',
  },
];

export default function AssumptionsView({ country, release, readAt }: {
  country: Country; release: string; readAt: string;
}) {
  const uk = country === 'uk';
  return (
    <DocPage
      title="Assumptions"
      answer={uk ? (
        <p>
          In a standard UK estimate, people work and earn as they do now, and not everyone claims the benefits they
          qualify for. Investors do respond: they sell less when tax on their gains goes up.
        </p>
      ) : (
        <p>
          In a standard US estimate, people work, earn and sell investments as they do now, and not everyone claims the
          benefits they qualify for. We change the law and nothing else.
        </p>
      )}
    >
      <DocSection id="people" title="How people respond" wide>
        <DocTable
          caption="What a standard estimate assumes"
          columns={[{ label: 'Topic', width: '170px' }, { label: 'Standard estimate' }, { label: 'Can you change it?' }]}
          rows={(uk ? UK : US).map(row => [row.topic, row.standard, row.change])}
        />
        <p style={{ marginTop: '20px', maxWidth: '720px' }}>
          To change one of these in <DocLink href={`https://app.policyengine.org/${country}/build`}>our app</DocLink>,
          build a reform and choose “Add model assumptions”. Research can use other settings, so check the article for
          the ones behind its numbers.
        </p>
      </DocSection>

      <DocSection id="years" title="Which years">
        <p>
          {uk
            ? 'You can estimate any year from 2024-25 to 2032-33. We move incomes and prices forward with OBR forecasts and the number of households with ONS population projections. A result covers one year unless you choose a longer window.'
            : 'You can estimate any year from 2024 to 2036. We move incomes forward with CBO projections and IRS data, and the number of households with Census population projections. A result covers one year unless you choose a longer window, of up to ten.'}
        </p>
      </DocSection>

      <DocSection id="poverty" title="How we measure poverty and inequality">
        {uk ? (
          <>
            <p>We follow the government’s own definitions, and measure income before housing costs in our app:</p>
            <ul>
              <li><strong>Relative poverty:</strong> income below 60% of that year’s median.</li>
              <li><strong>Absolute poverty:</strong> income below 60% of the 2024-25 median, raised each year with prices.</li>
            </ul>
            <p>
              Both adjust income for the size of the household. So does our measure of inequality, the Gini index. Our
              Python package also reports poverty after housing costs.
            </p>
          </>
        ) : (
          <>
            <p>
              We use the Census Bureau’s Supplemental Poverty Measure. It counts benefits and tax credits as income,
              takes off taxes, medical costs and work expenses, and sets a higher line where housing costs more. Deep
              poverty means income below half that line.
            </p>
            <p>
              Our measure of inequality, the Gini index, uses each household’s net income and doesn’t adjust for how
              many people share it.
            </p>
          </>
        )}
      </DocSection>

      <DocSource>
        This page describes policyengine-{country} {release}, the release our app runs. On {readableDate(readAt, country)}{' '}
        we checked the settings for work and selling investments against its code. Newer releases, which our Python package uses,
        {uk ? ' can differ.' : ' can differ. For example, they let marketplace health insurance enrollment respond when premiums change.'}
      </DocSource>
    </DocPage>
  );
}
