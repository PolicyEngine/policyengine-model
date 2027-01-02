import type { ReactNode } from 'react';
import type { Country } from '../hooks/useCountry';
import { DocLink, DocPage, DocSection, DocSource, DocTable, readableDate } from '../components/docs/Doc';

interface Row { topic: string; standard: ReactNode; change: ReactNode }

/** What the release the calculator runs assumes unless a reader changes it. */
interface Responses { work: boolean; gains: number; passedToPay: number }

const percent = (share: number) => `${Number((share * 100).toFixed(2))}%`;

/** How far gains fall when the rate on them goes from 20% to 25%, for a given response to the share people keep. */
const fallInGains = (elasticity: number) => percent(1 - (0.75 / 0.8) ** elasticity);

function usRows({ work, gains }: Responses): Row[] {
  return [
    {
      topic: 'Work and pay',
      standard: work ? 'People earn a little more or less when taxes and benefits change.' : 'People earn what they earn now.',
      change: 'Yes. You can set how strongly earnings respond to taxes and benefits, for employees and the self-employed. We don’t model decisions to start or stop work.',
    },
    {
      topic: 'Long-term capital gains',
      standard: gains ? 'People cash in fewer gains when the tax on them rises.' : 'People cash in the same gains whatever the tax rate.',
      change: 'Yes. You can set how much gains fall when the rate rises.',
    },
    {
      topic: 'Claiming benefits',
      standard: 'Not everyone who qualifies for a benefit claims it. We decide who does from survey answers and official counts, program by program.',
      change: 'For one household, yes: you can say whether it claims SNAP, Medicaid and several other benefits. For the whole country, not in our app. A reform changes who qualifies and how much they get, and we generally keep each family’s willingness to claim. A family that newly qualifies for a refundable credit can start to file a tax return.',
    },
    {
      topic: 'State taxes and benefits',
      standard: 'A federal change carries through to the state rules we link to it. For example, Massachusetts pays 40% of the federal Earned Income Tax Credit, so its credit moves with the federal one.',
      change: 'You can change state rules yourself, as part of a reform. We don’t predict how state legislatures would respond.',
    },
    { topic: 'The economy', standard: 'A reform doesn’t change growth, prices, interest rates or the number of jobs. We use the same economic forecast with and without it.', change: 'No.' },
    { topic: 'Tax evasion', standard: 'A reform doesn’t change how much tax people evade.', change: 'No.' },
  ];
}

function ukRows({ work, gains, passedToPay }: Responses): Row[] {
  const employer = passedToPay === 1
    ? 'When employer National Insurance changes, employers pass the whole cost on through pay.'
    : `When employer National Insurance changes, employers pass ${percent(passedToPay)} of the cost on through pay.`;
  return [
    {
      topic: 'Work and pay',
      standard: `${work ? 'Employees earn a little more or less when taxes and benefits change.' : 'People keep their jobs and hours.'} ${employer} From April 2029, when a £2,000 limit on National Insurance relief for pension salary sacrifice begins, we also cut every employee’s pay by 0.16%.`,
      change: 'Yes. You can set how strongly employees’ earnings respond to taxes and benefits. We don’t model decisions to start or stop work.',
    },
    {
      topic: 'Capital gains',
      standard: gains
        ? `People cash in fewer gains when the tax on them rises. For example, when somebody’s rate goes from 20% to 25%, their gains fall by ${fallInGains(gains)}.`
        : 'People cash in the same gains whatever the tax rate.',
      change: 'Yes. You can make the response stronger or weaker, or turn it off.',
    },
    {
      topic: 'Claiming benefits',
      standard: 'Not everyone who qualifies for a benefit claims it. We decide who does from survey answers and official figures, benefit by benefit. For one family that you enter in our app, we generally assume they claim what they qualify for.',
      change: 'Not in our app, apart from the last point here. A reform changes who qualifies and how much they get, and we generally keep each family’s decision to claim. Some families turned down Child Benefit payments because the tax charge took all of it. We assume they take the payments again once the charge takes less than all of it, and you can change that share in a reform.',
    },
    { topic: 'The economy', standard: 'A reform doesn’t change growth, prices, interest rates or the number of jobs. We use the same forecast, from the Office for Budget Responsibility (OBR), with and without it.', change: 'No.' },
    { topic: 'Tax evasion', standard: 'A reform doesn’t change how much tax people evade.', change: 'No.' },
  ];
}

/** What a standard estimate is called, in the terms the page defines. */
function standardName(country: string, { work, gains }: Responses) {
  if (work) return `Our standard ${country} estimate is partial dynamic.`;
  if (gains) return `Our standard ${country} estimate is close to static: it keeps work fixed, but lets people cash in fewer gains when the tax on them rises.`;
  return `Our standard ${country} estimate is static.`;
}

export default function AssumptionsView({ country, release, readAt, defaults }: {
  country: Country; release: string; readAt: string; defaults: Record<string, number>;
}) {
  const uk = country === 'uk';
  const responses: Responses = {
    work: defaults.incomeElasticity !== 0 || defaults.substitutionElasticity !== 0,
    gains: defaults.gainsElasticity,
    passedToPay: defaults.employerNiOnPay ?? 0,
  };
  const fixed = !responses.work && !responses.gains;
  const earnings = responses.work ? 'let earnings respond to taxes and benefits' : uk ? 'keep people’s jobs and hours as they are' : 'keep people’s earnings as they are';
  const gains = responses.gains ? 'let capital gains fall when the tax on them rises' : 'keep long-term capital gains the same';
  return (
    <DocPage
      title="Assumptions"
      answer={(
        <p>
          In a standard {uk ? 'UK' : 'US'} estimate, we {fixed && !uk ? 'hold people’s earnings and long-term capital gains fixed' : `${earnings} and ${gains}`}. We also assume that some people who
          qualify for a benefit don’t claim it. You can change the first two.
        </p>
      )}
    >
      <DocSection id="people" title="How people respond" wide>
        <DocTable
          caption="What a standard estimate assumes"
          columns={[{ label: 'Topic', width: '170px' }, { label: 'Standard estimate' }, { label: 'Can you change it?' }]}
          rows={(uk ? ukRows : usRows)(responses).map(row => [row.topic, row.standard, row.change])}
        />
        <p style={{ marginTop: '20px', maxWidth: '720px' }}>
          To change how earnings or capital gains respond in{' '}
          <DocLink href={`https://app.policyengine.org/${country}/build`}>our app</DocLink>, build a reform and choose “Add
          model assumptions”. Researchers can choose other settings, and each article
          should say which ones its authors used.
        </p>
      </DocSection>

      <DocSection id="names" title="What we call each kind of estimate">
        <ul>
          <li><strong>Static:</strong> nobody changes how much they work or when they sell investments.</li>
          {!uk && (
            <li>
              <strong>Conventional:</strong> people change things such as when they sell investments or how they report
              their income, but total national income stays the same. Official US estimates usually work this way. Ours
              can include changes in capital gains, but not in how people report income.
            </li>
          )}
          <li>
            <strong>Partial dynamic:</strong> people also change how much they work, but that doesn’t affect wages,
            prices or interest rates across the economy. Ours are partial dynamic when you switch on the
            setting that lets people work more or less after a reform.
          </li>
          <li>
            <strong>Dynamic:</strong> changes across the economy, such as in wages or interest rates, feed back into the
            estimate. We don’t make these estimates.
          </li>
        </ul>
        <p>
          {standardName(uk ? 'UK' : 'US', responses)}
          {uk && ' Employers can still pass National Insurance costs on through pay when people work the same hours.'}
        </p>
      </DocSection>

      <DocSection id="years" title="Which years">
        <p>
          {uk
            ? 'You can estimate any year from 2024-25 to 2032-33. We use OBR forecasts to bring incomes, prices and population up to date, and for 2032-33 the population projection from the Office for National Statistics. A result covers one year unless you choose a longer window.'
            : 'You can estimate any year from 2024 to 2036. We bring incomes up to date with Congressional Budget Office (CBO) forecasts and IRS data, and the number of people with CBO’s population projections. A result covers one year unless you choose a longer window, of up to ten.'}
        </p>
      </DocSection>

      <DocSection id="poverty" title="How we measure poverty and inequality">
        {uk ? (
          <>
            <p>We follow the government’s own definitions, and in our app we measure income before housing costs:</p>
            <ul>
              <li><strong>Relative poverty:</strong> income below 60% of that year’s median.</li>
              <li><strong>Absolute poverty:</strong> income below 60% of the 2024-25 median, raised each year with prices.</li>
            </ul>
            <p>
              Both adjust income for the size of the household. So does our measure of inequality, the Gini index, which rises as income is shared less equally. Our
              Python package also reports poverty after housing costs.
            </p>
          </>
        ) : (
          <>
            <p>
              We use the Census Bureau’s Supplemental Poverty Measure. It counts benefits and tax credits as income,
              takes off taxes, medical costs and work expenses, and sets a higher line where housing costs more. We
              count people in deep poverty when their income falls below half that line.
            </p>
            <p>
              Our measure of inequality, the Gini index, rises as income is shared less equally. It uses each household’s net income and doesn’t adjust for how
              many people share it.
            </p>
          </>
        )}
      </DocSection>

      <DocSource>
        This page describes policyengine-{country} {release}, the release our app runs. We read its settings for work
        {uk ? ', capital gains and employer National Insurance' : ' and capital gains'} from the release on{' '}
        {readableDate(readAt, country)}. Our Python package uses newer releases, which
        {uk ? ' can differ.' : ' can differ. For example, they let enrollment in marketplace health insurance respond when premiums change.'}
      </DocSource>
    </DocPage>
  );
}
