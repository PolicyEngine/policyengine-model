import type { Checks } from '../../data/checks.server';
import { STATE_NAMES } from '../../data/programStatus';
import type { Country } from '../../hooks/useCountry';
import { DocLink, DocPage, DocSection, DocSource, DocTable, readableDate } from '../../components/docs/Doc';

const percent = (value: number) => `${value.toFixed(1)}%`;
const signedPercent = (share: number) => `${share > 0 ? '+' : '−'}${Math.abs(Math.round(share * 100))}%`;
const billions = (value: number) => `$${Math.round(value / 1e9).toLocaleString('en-US')}bn`;
const thousands = (value: number) => (Math.round(value / 10_000) * 10_000).toLocaleString('en-GB');
const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
const spelled = (count: number) => WORDS[count] ?? String(count);

const SPI_URL = '/uk/research/uk-spi-validation';
const DWP_URL = 'https://www.gov.uk/government/publications/poverty-impacts-of-social-security-changes-at-budget-2025/removing-the-two-child-limit-on-universal-credit-impact-on-low-income-poverty-levels-in-the-united-kingdom';

function Limits({ uk }: { uk: boolean }) {
  return (
    <DocSection id="limits" title="What these checks can’t tell you">
      <ul>
        <li>
          <strong>What a new policy will cost.</strong> {uk ? 'The OBR and DWP figures' : 'CBO’s figures'} above are
          estimates too, built from other data and assumptions.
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
  const { taxsim, cbo } = checks;
  const first = taxsim.years[0];
  const last = taxsim.years[taxsim.years.length - 1];
  const lowest = taxsim.lowestStates.map(({ state, share }) => `${STATE_NAMES[state]} (${percent(share)})`);
  const gap = Math.round(cbo.median * 100);
  return (
    <DocPage
      title="Checks and limits"
      answer={(
        <p>
          For {last.year}, our federal income tax came within $15 of another calculator’s for {percent(last.federal)} of
          sample families. State results vary more. Across {cbo.options.length} tax and benefit changes that the
          Congressional Budget Office (CBO) has costed, our estimate differed from CBO’s by a median of {gap}%, counting gaps in either direction.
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

      <DocSection id="cbo" title="What reforms cost">
        <p>
          In December 2026 CBO published <DocLink href="https://www.cbo.gov/publication/62259">options for reducing the
          deficit</DocLink>. We estimated {cbo.options.length} versions of {spelled(cbo.numberedOptions).toLowerCase()} of them
          over ten years, 2027 to 2036. {spelled(cbo.within25)} of our estimates came within 25% of CBO’s.
        </p>
        <DocTable
          caption="Ten-year savings, our estimate and CBO’s"
          columns={[
            { label: 'Change' },
            { label: 'We estimate', numeric: true },
            { label: 'CBO estimates', numeric: true },
            { label: 'Difference', numeric: true },
          ]}
          rows={cbo.options.map(option => [option.name, billions(option.ours), billions(option.cbo), signedPercent(option.gap)])}
        />
        <p style={{ marginTop: '16px' }}>Several differences in method affect these gaps:</p>
        <ul>
          <li>
            <strong>People’s responses.</strong> We held earnings and capital gains fixed. CBO’s figures let people
            change when they sell investments and how they report income.
          </li>
          <li>
            <strong>College tuition.</strong> Our data records little of it, so we count few of the families who claim
            education credits.
          </li>
          <li>
            <strong>School meals.</strong> We assumed that every school-age child eats breakfast and lunch at school
            every day, and left out meals in child care and adult care. Our total also leaves out 2027, because the change starts with
            that autumn’s school year.
          </li>
          <li>
            <strong>Timing.</strong> We approximated how much of each year’s tax the government collects in that year.
          </li>
        </ul>
        <p>
          Our <DocLink href="https://www.policyengine.org/scorecard">scorecard</DocLink> compares many more of our
          estimates with those of other models and agencies.
        </p>
      </DocSection>

      <Limits uk={false} />

      <DocSource>
        We ran the TAXSIM comparison on {readableDate(taxsim.computed, 'us')} with policyengine-us {taxsim.model}, and the
        CBO comparison on {readableDate(cbo.computed, 'us')} with policyengine-us {cbo.model}. For families whose
        income is zero or negative, “within 1% of income” means within $15. We worked out the CBO percentages before rounding.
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
          Leaving out {obr.bothZero} where both figures are
          zero, {obr.close} of our {obr.amounts} amounts were between 80% and 125% of the OBR’s. For {obr.amountsPartOnly} of
          the {obr.amounts}, our estimate covers only part of the measure. Our{' '}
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
