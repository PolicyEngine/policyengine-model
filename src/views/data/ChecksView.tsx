import type { Checks } from '../../data/checks.server';
import { STATE_NAMES } from '../../data/programStatus';
import type { Country } from '../../hooks/useCountry';
import { DocLink, DocPage, DocSection, DocSource, DocTable, readableDate } from '../../components/docs/Doc';

const percent = (value: number) => `${value.toFixed(1)}%`;
const thousands = (value: number) => (Math.round(value / 10_000) * 10_000).toLocaleString('en-GB');

const SPI_URL = '/uk/research/uk-spi-validation';
const DWP_URL = 'https://www.gov.uk/government/publications/poverty-impacts-of-social-security-changes-at-budget-2025/removing-the-two-child-limit-on-universal-credit-impact-on-low-income-poverty-levels-in-the-united-kingdom';

function Limits({ uk }: { uk: boolean }) {
  return (
    <DocSection id="limits" title="What these checks can’t tell you">
      <ul>
        <li>
          <strong>What a new policy will cost.</strong> {uk
            ? 'The OBR and DWP figures above are estimates too, built from other data and assumptions.'
            : 'Other agencies’ estimates of what a policy will cost depend on their data and assumptions, too.'}
        </li>
        <li>
          <strong>Whether we have a family’s benefits right.</strong> The household checks above cover income tax. We
          test our benefit rules against worked examples.
        </li>
        <li>
          <strong>How uncertain a result is.</strong> Our app gives one number without a margin of error. We have fewer
          survey records for small groups and small areas, so their results can be further off.
        </li>
      </ul>
      <p>
        When we <DocLink href={`/${uk ? 'uk' : 'us'}/model/data/pipeline`}>build the data</DocLink>, we adjust household
        weights to bring our totals close to official ones. Agreement with those totals is no independent test.
      </p>
    </DocSection>
  );
}

function UsChecks({ checks }: { checks: Checks['us'] }) {
  const { taxsim } = checks;
  const first = taxsim.years[0];
  const last = taxsim.years[taxsim.years.length - 1];
  const lowest = taxsim.lowestStates.map(({ state, share }) => `${STATE_NAMES[state]} (${percent(share)})`);
  return (
    <DocPage
      title="Checks and limits"
      answer={(
        <p>
          For {last.year}, our federal income tax came within $15 of another calculator’s for {percent(last.federal)} of
          sample families. State results vary more. Our estimates of what a policy change costs can differ widely from
          official ones.
        </p>
      )}
    >
      <DocSection id="taxsim" title="Income tax, family by family">
        <p>
          Economists have long used TAXSIM, the tax calculator from the National Bureau of Economic Research. We gave
          TAXSIM and our model the same {first.households.toLocaleString('en-US')} families, built from survey data. Each
          one holds the people who would go on one tax return.
        </p>
        <DocTable
          caption="Share of families for whom the two calculators agree"
          columns={[
            { label: 'Tax year' },
            { label: 'Federal tax, within $15', numeric: true },
            { label: 'State tax, within $15', numeric: true },
            { label: 'State tax, within 1% of income', numeric: true },
            { label: 'The same, without rebates', numeric: true },
          ]}
          rows={taxsim.years.map(year => [
            String(year.year), percent(year.federal), percent(year.state), percent(year.stateWithinOnePercent), percent(year.stateWithoutRebates),
          ])}
        />
        <p style={{ marginTop: '16px' }}>
          The two calculators count one-time state rebates in different years. Leaving rebates out closes most of the
          remaining gap in {first.year} and {first.year + 1}.
        </p>
        <p>
          Agreement differs by state. For {last.year}, state tax matched within $15 for at least 95% of families in{' '}
          {taxsim.statesAbove95} states, counting DC as one. It matched least often in {lowest.slice(0, -1).join(', ')} and{' '}
          {lowest[lowest.length - 1]}. The <DocLink href="https://www.policyengine.org/us/taxsim/dashboard">TAXSIM
          dashboard</DocLink> shows every state, with sample families. Two calculators can agree and both be wrong.
        </p>
      </DocSection>

      <DocSection id="reforms" title="What reforms cost">
        <p>
          Our <DocLink href="https://www.policyengine.org/scorecard?view=validation">scorecard</DocLink> compares our estimates of tax
          and benefit changes with those of the Congressional Budget Office (CBO) and other models and agencies. Some
          are close, and others are far apart.
        </p>
        <p>
          When we estimated nine of the options for reducing the deficit that CBO published in December 2026, we held
          people’s earnings and capital gains fixed. CBO’s figures let people change when they sell investments and how they
          report income. Our <DocLink href="/us/model/behavioral">assumptions page</DocLink> explains what you can
          change.
        </p>
      </DocSection>

      <Limits uk={false} />

      <DocSource>
        We ran the TAXSIM comparison on {readableDate(taxsim.computed, 'us')} with policyengine-us {taxsim.model}. For families whose
        income is zero or negative, “within 1% of income” means within $15.
      </DocSource>
    </DocPage>
  );
}

function UkChecks({ checks }: { checks: Checks['uk'] }) {
  const { twoChildLimit: limit, obr } = checks;
  const row = (label: string, key: keyof typeof limit) => [label, thousands(limit[key].ours), thousands(limit[key].dwp)];
  return (
    <DocPage
      title="Checks and limits"
      answer={(
        <p>
          When we last compared our income tax results with HM Revenue and Customs (HMRC) records, for 2020-21, 92.7% of
          them matched to within £10. We can estimate only some of what Budgets change: at least part of{' '}
          {obr.measuresEstimated} of the {obr.measures} measures we looked at.
        </p>
      )}
    >
      <DocSection id="hmrc" title="Income tax, person by person">
        <p>
          HMRC publishes an anonymous sample of taxpayers’ records, the Survey of Personal Incomes. In August 2024 we
          published <DocLink href={SPI_URL}>a comparison of our income tax results with its 2020-21 sample</DocLink>. We left
          out 1,770 records that each stand for a group of people.
        </p>
        <DocTable
          caption="Difference between our income tax and HMRC’s"
          columns={[{ label: 'Difference in a year’s tax' }, { label: 'Share of records', numeric: true }]}
          rows={[['£10 or less', '92.7%'], ['Under £100', '93.5%'], ['Under £1,000', '98.3%'], ['£1,000 or more', '1.7%']]}
        />
        <p style={{ marginTop: '16px' }}>The model has changed since, and we haven’t repeated the comparison.</p>
      </DocSection>

      <DocSection id="dwp" title="Poverty">
        <p>
          The Department for Work and Pensions (DWP) <DocLink href={DWP_URL}>estimated how many people</DocLink> the end
          of the two-child limit would lift out of relative poverty in 2029-30. We estimated the same change:
        </p>
        <DocTable
          caption="People lifted out of relative poverty in 2029-30"
          columns={[{ label: 'Group' }, { label: 'We estimate', numeric: true }, { label: 'DWP estimates', numeric: true }]}
          rows={[
            row('Children, after housing costs', 'children_ahc'),
            row('Everyone, after housing costs', 'individuals_ahc'),
            row('Children, before housing costs', 'children_bhc'),
          ]}
        />
        <p style={{ marginTop: '16px' }}>We round to the nearest 10,000 people and DWP to the nearest 50,000.</p>
      </DocSection>

      <DocSection id="obr" title="What policies cost">
        <p>
          The Office for Budget Responsibility (OBR) publishes what it expects each Budget measure to cost. We took the{' '}
          {obr.measures} measures from six Budgets and Statements between spring 2023 and autumn 2025 and could estimate
          at least part of {obr.measuresEstimated}. Most of the rest don’t change a household’s own taxes or benefits,
          such as measures on companies and departments’ budgets.
        </p>
        <p>
          One measure can change several taxes or benefits over several years, and we compared each of those amounts.
          We set our figure for 2028, for example, beside the OBR’s for 2028–29. Ours uses that tax year’s rates, but
          forecasts of prices and pay for the calendar year.
        </p>
        <p>
          Leaving out {obr.bothZero} where both figures are
          zero, {obr.close} of our {obr.amounts} amounts were between 80% and 125% of the OBR’s. In{' '}
          {obr.bins.obr_zero} of the {obr.amounts}, the OBR’s figure is zero, so there is no percentage. For{' '}
          {obr.amountsPartOnly} of the {obr.amounts}, our estimate covers only part of the measure. Our{' '}
          <DocLink href="https://www.policyengine.org/scorecard?country=uk">scorecard</DocLink> shows comparisons with
          the OBR, the Treasury and other researchers.
        </p>
      </DocSection>

      <Limits uk />

      <DocSource>
        We ran the poverty comparison on {readableDate(limit.children_ahc.computed, 'uk')} with policyengine-uk{' '}
        {limit.children_ahc.model}, and the OBR comparison in October 2026 with policyengine-uk {obr.model}.
      </DocSource>
    </DocPage>
  );
}

export default function ChecksView({ country, checks }: { country: Country; checks: Checks }) {
  return country === 'uk' ? <UkChecks checks={checks.uk} /> : <UsChecks checks={checks.us} />;
}
