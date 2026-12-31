import type { Checks } from '../../data/checks.server';
import type { Country } from '../../hooks/useCountry';
import { DocLink, DocPage, DocSection, DocSource, DocTable, readableDate } from '../../components/docs/Doc';

const percent = (value: number) => `${value.toFixed(1)}%`;
const signedPercent = (share: number) => `${share > 0 ? '+' : '−'}${Math.abs(Math.round(share * 100))}%`;
const billions = (value: number) => `$${Math.round(value / 1e9).toLocaleString('en-US')}bn`;
const thousands = (value: number) => (Math.round(value / 10_000) * 10_000).toLocaleString('en-GB');

const spelled = (count: number) =>
  ['None', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'][count] ?? String(count);

function Limits({ uk }: { uk: boolean }) {
  return (
    <DocSection id="limits" title="What these checks can’t tell you">
      <ul>
        <li>
          <strong>Whether an estimate of a new policy is right.</strong> Nobody can observe a policy that hasn’t
          happened. {uk ? 'The OBR and the Treasury make estimates too, with their' : 'CBO makes estimates too, with its'} own data
          and assumptions.
        </li>
        <li>
          <strong>How well we calculate benefits for one family.</strong> The check above covers income tax, and we
          haven’t published one like it for benefits. We do test our benefit rules against worked examples.
        </li>
        <li>
          <strong>How uncertain a result is.</strong> Our app gives one number without a margin of error. Take most care
          with small groups and small areas, where few survey households stand behind the number.
        </li>
      </ul>
      <p>
        The totals we match when we <DocLink href={`/${uk ? 'uk' : 'us'}/model/data/pipeline`}>build the data</DocLink>{' '}
        aren’t a check: we set the household weights to hit them.
      </p>
    </DocSection>
  );
}

function UsChecks({ checks }: { checks: Checks['us'] }) {
  const { taxsim, cbo } = checks;
  const first = taxsim.years[0];
  const last = taxsim.years[taxsim.years.length - 1];
  return (
    <DocPage
      title="Checks and limits"
      answer={(
        <p>
          Our income tax results for individual households closely match another calculator’s. Our estimates of what a
          reform costs differ more from official ones: across {cbo.options.length} reforms, the median gap was{' '}
          {Math.round(cbo.median * 100)}%.
        </p>
      )}
    >
      <DocSection id="taxsim" title="Income tax, household by household">
        <p>
          TAXSIM is the National Bureau of Economic Research’s tax calculator, which economists have long used. We ran{' '}
          {first.households.toLocaleString('en-US')} survey households through both. For {last.year}, our federal income
          tax came within $15 of TAXSIM’s for {percent(last.federal)} of them, and our state income tax for{' '}
          {percent(last.state)}.
        </p>
        <DocTable
          caption="Share of households where the two calculators agree"
          columns={[
            { label: 'Tax year' },
            { label: 'Federal, within $15', numeric: true },
            { label: 'State, within $15', numeric: true },
            { label: 'State without rebates, within 1% of income', numeric: true },
          ]}
          rows={taxsim.years.map(year => [String(year.year), percent(year.federal), percent(year.state), percent(year.stateWithoutRebates)])}
        />
        <p style={{ marginTop: '16px' }}>
          The two calculators count one-time state rebates in different years, which explains much of the gap in{' '}
          {first.year} and {first.year + 1}. The{' '}
          <DocLink href="https://www.policyengine.org/us/taxsim/dashboard">TAXSIM dashboard</DocLink> shows every state
          and sample households. Agreement means that two calculators read the law the same way. Both could still be wrong.
        </p>
      </DocSection>

      <DocSection id="cbo" title="What reforms cost">
        <p>
          In December 2026 the Congressional Budget Office published{' '}
          <DocLink href="https://www.cbo.gov/publication/62259">options for reducing the deficit</DocLink>. We rebuilt{' '}
          {cbo.options.length} of them and compared the savings over ten years, 2027 to 2036.{' '}
          {spelled(cbo.within25)} came within 25%.
        </p>
        <DocTable
          caption="Ten-year savings, our estimate and CBO’s"
          columns={[
            { label: 'Option' },
            { label: 'We estimate', numeric: true },
            { label: 'CBO estimates', numeric: true },
            { label: 'Difference', numeric: true },
          ]}
          rows={cbo.options.map(option => [option.name, billions(option.ours), billions(option.cbo), signedPercent(option.gap)])}
        />
        <p style={{ marginTop: '16px' }}>Some reasons we know of:</p>
        <ul>
          <li>
            <strong>CBO’s estimates include how people respond.</strong> Ours here don’t. Investors sell less when the
            tax on gains rises, so CBO expects that option to raise far less.
          </li>
          <li>
            <strong>Our data misses some things.</strong> It records little college tuition, so we see few families
            claiming education credits.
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
        CBO comparison on {readableDate(cbo.computed, 'us')} with policyengine-us {cbo.model} and the national data our app
        uses.
      </DocSource>
    </DocPage>
  );
}

function UkChecks({ checks }: { checks: Checks['uk'] }) {
  const { twoChildLimit: limit, obr } = checks;
  const row = (label: string, key: string) => [label, thousands(limit[key].ours), thousands(limit[key].dwp)];
  return (
    <DocPage
      title="Checks and limits"
      answer={(
        <p>
          Our income tax results matched HMRC’s records to within £10 for 93% of people when we last compared them, for
          2020-21. Our estimates of what a policy costs often differ from the OBR’s: {obr.close} of the {obr.amounts}{' '}
          yearly amounts we compared came within about a quarter.
        </p>
      )}
    >
      <DocSection id="hmrc" title="Income tax, person by person">
        <p>
          HMRC publishes an anonymous sample of real taxpayers’ records, the Survey of Personal Incomes. In August 2024
          we calculated income tax for each person in the 2020-21 sample and compared it with HMRC’s figure:
        </p>
        <DocTable
          caption="Difference between our income tax and HMRC’s"
          columns={[{ label: 'Difference in a year’s tax' }, { label: 'Share of people', numeric: true }]}
          rows={[['£10 or less', '92.7%'], ['Under £100', '93.5%'], ['Under £1,000', '98.3%'], ['£1,000 or more', '1.7%']]}
        />
        <p style={{ marginTop: '16px' }}>
          The model has changed since, and we haven’t repeated the comparison. It covers income tax alone.{' '}
          <DocLink href="/uk/research/uk-spi-validation">Read how we did it</DocLink>.
        </p>
      </DocSection>

      <DocSection id="dwp" title="Poverty">
        <p>
          The government estimated how many people the end of the two-child limit would lift out of relative poverty in
          2029-30. We estimated the same change:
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
      </DocSection>

      <DocSection id="obr" title="What policies cost">
        <p>
          The OBR publishes what it expects each Budget measure to cost. We took the {obr.measures} measures from six
          Budgets and Statements between spring 2023 and autumn 2025 and could estimate at least part of {obr.computed}.
          Most of the rest don’t change a household’s own taxes or benefits, such as measures on companies and
          departments’ budgets.
        </p>
        <p>
          That gave {obr.amounts} amounts to compare, one for each tax or benefit and year. {obr.close} of ours were
          between 80% and 125% of the OBR’s. Many of the others cover only part of a measure. Our{' '}
          <DocLink href="https://www.policyengine.org/scorecard?country=uk">scorecard</DocLink> shows comparisons with
          the OBR, the Treasury and other researchers.
        </p>
      </DocSection>

      <Limits uk />

      <DocSource>
        We ran the poverty comparison on {readableDate(limit.children_ahc.computed, 'uk')} with policyengine-uk{' '}
        {limit.children_ahc.model}, and the OBR comparison in October 2026 with policyengine-uk {obr.model}. Our app now
        runs a newer release.
      </DocSource>
    </DocPage>
  );
}

export default function ChecksView({ country, checks }: { country: Country; checks: Checks }) {
  return country === 'uk' ? <UkChecks checks={checks.uk} /> : <UsChecks checks={checks.us} />;
}
