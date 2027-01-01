import type { Country } from '../../hooks/useCountry';
import { usCalibration } from '../../data/calibrationTargets';
import ukCalibration from '../../data/ukCalibrationTargets.json';
import type { Datasets } from '../../data/datasets.server';
import { DocLink, DocPage, DocSection, DocSource, DocTable, readableDate } from '../../components/docs/Doc';

const SOURCES = {
  us: [
    ['Census Bureau: Current Population Survey, annual supplement (three years)', 'Who lives together, their ages, pay and benefits'],
    ['IRS: Public Use File of tax returns (2015, brought up to date)', 'Income and deductions that surveys miss, such as capital gains'],
    ['Federal Reserve: Survey of Consumer Finances', 'Assets and debts'],
    ['Census Bureau: Survey of Income and Program Participation', 'Vehicles, tips and disability'],
    ['Census Bureau: American Community Survey', 'Rent, and most of the households in our state and district file'],
  ],
  uk: [
    ['Department for Work and Pensions (DWP): Family Resources Survey (2024-25; local estimates add 2022-23 and 2023-24)', 'Who lives together, their ages, pay, rent and benefits'],
    ['HM Revenue and Customs (HMRC): Survey of Personal Incomes', 'High incomes, which surveys miss'],
    ['Office for National Statistics (ONS): Wealth and Assets Survey', 'Property, savings and debts'],
    ['ONS: Living Costs and Food Survey', 'Spending, for VAT and duties'],
    ['ONS: Effects of Taxes and Benefits', 'How much of a household’s spending carries VAT'],
    ['Department for Transport: National Travel Survey', 'Bus travel'],
  ],
} as const;

const TARGETS = {
  us: 'IRS income and tax statistics, Census population counts and state tax collections, and figures for Social Security, Medicaid, SNAP (food stamps) and TANF (cash assistance)',
  uk: 'HMRC tax receipts and income statistics, DWP benefit spending and claimant numbers, and ONS population counts',
};

export default function DataView({ country, datasets }: { country: Country; datasets: Datasets }) {
  const uk = country === 'uk';
  const number = (value: number) => value.toLocaleString(uk ? 'en-GB' : 'en-US');
  const { live, latest } = datasets;
  const base = `/${country}/model`;
  const small = uk ? 'constituencies and local authorities' : 'states and congressional districts';
  return (
    <DocPage
      title="Data"
      answer={uk ? (
        <p>
          Our UK estimates run on {number(live.uk.national.households)} household records, built from the government’s
          Family Resources Survey. We add detail from other surveys and tax data, then weight the records to bring their
          totals close to official figures.
        </p>
      ) : (
        <p>
          Our national US estimates run on {number(live.us.national.households)} household records, built from the
          Census Bureau’s Current Population Survey. We add detail from tax and wealth data, then weight the records
          to bring their totals close to official figures.
        </p>
      )}
    >
      <DocSection id="sources" title="What goes in">
        <p>
          No single survey records everything a tax or benefit rule asks about. We start with the first source below and
          estimate each household’s missing details from similar households in the others.
          {uk
            ? ' We also add records for people with very high incomes, whom the survey misses.'
            : ' We start with two copies of each survey household: one with the income it reported, and one with income details drawn from tax returns.'}
        </p>
        <DocTable
          caption="Main sources"
          columns={[{ label: 'Source' }, { label: 'What it adds' }]}
          rows={SOURCES[country].map(row => [...row])}
        />
      </DocSection>

      <DocSection id="weights" title="How the records represent everyone">
        <p>
          Each record carries a weight: the number of real households it stands for. We set the weights to bring
          our totals close to official ones, including {TARGETS[country]}.
          {!uk && usCalibration.policyenginePackageVersion === live.version && ` In our national file, ${Math.round(usCalibration.withinTenPctShare * 100)}% of the ${number(usCalibration.totalTargets)} totals land within 10%.`}
        </p>
        <p>
          See the <DocLink href={`${base}/data/calibration`}>calibration targets</DocLink> and{' '}
          <DocLink href={`${base}/data/build`}>each step of the build</DocLink>.
          {uk && `${ukCalibration.policyengineVersion === live.version ? '' : ' Both describe earlier versions of the data than the one our app uses.'}`}
        </p>
      </DocSection>

      <DocSection id="files" title="Which file we use">
        <p>
          We call the finished data Microcosm. One file serves national estimates and a larger one serves {small}. The
          newest Python package can carry newer files than our app, so the two can give different results.
        </p>
        <DocTable
          caption="Household records in each file"
          columns={[
            { label: 'Estimates for' },
            { label: `Our app (${live.version})`, numeric: true },
            { label: `Python package (${latest.version})`, numeric: true },
          ]}
          rows={[
            [uk ? 'The UK and its nations' : 'The country', number(live[country].national.households), number(latest[country].national.households)],
            [uk ? 'Constituencies and local authorities' : 'States and congressional districts', number(live[country].local.households), number(latest[country].local.households)],
          ]}
        />
      </DocSection>

      <DocSection id="limits" title="What to watch for">
        <ul>
          <li>
            <strong>Some details are estimates.</strong> We fill in a household’s assets or tax deductions from
            similar households, so trust totals and averages more than any single record.
          </li>
          {uk ? (
            <li>
              <strong>Small areas rest on few survey households.</strong> The local file has{' '}
              {number(live.uk.local.households)} records because we use the same household in several places. Treat a result for one constituency or council as less certain than
              one for the UK.
            </li>
          ) : (
            <li>
              <strong>State results may not add up to the national one.</strong> They come from different files. The
              surveys don’t say which county or congressional district a household lives in, so we assign one by chance,
              using counts of tax returns and people in each place.
            </li>
          )}
          <li>
            <strong>Other years are projections.</strong> The records describe {uk ? '2024-25' : '2024'}. For later
            years we adjust incomes and other amounts with published figures and forecasts, and the weights with
            population growth. We don’t forecast any one family’s future.
          </li>
        </ul>
      </DocSection>

      <DocSection id="get" title="Get the data">
        {uk ? (
          <>
            <p>
              The UK files contain survey records that the UK Data Service licenses, so we can share them only with
              people who hold that licence.
            </p>
            <ol>
              <li>
                Register with the UK Data Service and get access to the{' '}
                <DocLink href="https://doi.org/10.5255/UKDA-SN-9563-1">Family Resources Survey 2024-25</DocLink>.
              </li>
              <li>
                Email <DocLink href="mailto:contact@policyengine.org">contact@policyengine.org</DocLink> with proof of that
                access and your Hugging Face username.
              </li>
            </ol>
            <p>You don’t need the files to use our app or to calculate one household’s taxes and benefits.</p>
          </>
        ) : (
          <p>
            Anyone can download the US files from{' '}
            <DocLink href={`https://huggingface.co/datasets/${live.us.national.repo}`}>Hugging Face</DocLink> under the
            MIT license. <DocLink href="/us/python">Our Python package</DocLink> downloads the right one for you. We
            publish <DocLink href="https://github.com/PolicyEngine/microcosm">the code that builds them</DocLink> too.
          </p>
        )}
      </DocSection>

      <DocSource>
        We read the file names and record counts from policyengine {live.version}, the release our app runs, and{' '}
        {latest.version}, the newest, on {readableDate(datasets.fetchedAt, country)}. Our app uses{' '}
        {live[country].national.name} and {live[country].local.name}.
      </DocSource>
    </DocPage>
  );
}
