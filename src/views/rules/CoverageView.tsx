import type { Country } from '../../hooks/useCountry';
import type { Coverage } from '../../data/coverage.server';
import { countLabels } from '../../data/coverage';
import { DocLink, DocPage, DocSection, DocSource, DocTable, readableDate } from '../../components/docs/Doc';
import CoverageTable, { Label } from '../../components/docs/CoverageTable';

const ISSUES = (country: Country) => `https://github.com/PolicyEngine/policyengine-${country}/issues`;

export default function CoverageView({ country, coverage }: { country: Country; coverage: Coverage }) {
  const counts = countLabels(coverage.rows);
  const uk = country === 'uk';
  const inApp = coverage.rows.filter(row => row.label === 'entered' && !row.packageOnly).length;
  return (
    <DocPage
      title="What we cover"
      answer={uk ? (
        <p>
          Our calculator works out {counts.calculated} UK taxes, benefits and related programmes, including Income Tax,
          National Insurance, Universal Credit, Child Benefit and Scottish Income Tax.
          {counts.entered > 0 && ` For ${counts.entered} more, we start from the amount you enter. Our app takes ${inApp} of them, including Council Tax and Statutory Maternity Pay, and our Python package takes them all.`} Each
          entry says what we leave out.
        </p>
      ) : (
        <p>
          Our calculator works out {counts.calculated} US taxes and programs, including federal and state income taxes,
          payroll taxes, SNAP, Medicaid and TANF for every state and DC.
          {counts.entered > 0 && ` For ${counts.entered} more, including Social Security benefits, we use the amount you enter.`} Each entry says what we leave
          out.
        </p>
      )}
    >
      <DocSection id="list" title={uk ? 'Find a tax or benefit' : 'Find a program'} wide>
        <CoverageTable rows={coverage.rows} country={country} />
      </DocSection>

      <DocSection id="labels" title="What the labels mean">
        <DocTable
          caption="Coverage labels"
          columns={[{ label: 'Label', width: '150px' }, { label: 'Meaning' }]}
          rows={[
            [<Label key="l" label="calculated" />, 'We work it out from the household’s circumstances. Where we leave out a rule or estimate part of it, the entry says so.'],
            ...(counts.entered ? [[<Label key="l" label="entered" />, 'You enter the amount or the rate you get, and we use it. For national estimates, we use what survey households report.']] : []),
            ['Not counted in household income', 'We leave this amount out of the household income we show.'],
            ...(coverage.rows.some(row => row.packageOnly) ? [['Needs our Python package', 'Our app’s household form has no field for an amount this needs, so a household’s results there leave it out. You can enter it in our Python package, and our national estimates include it.']] : []),
            ...(counts.building ? [[<Label key="l" label="building" />, 'We’ve started and it isn’t ready to use.']] : []),
            ...(counts.newer ? [[<Label key="l" label="newer" />, 'Our newest code covers it, and the calculator on this site doesn’t run that code yet.']] : []),
          ]}
        />
      </DocSection>

      <DocSection id="missing" title="If it isn’t on the list">
        <p>
          We may count it under another name. <DocLink href={ISSUES(country)}>Open an issue</DocLink> or write to{' '}
          <DocLink href="mailto:hello@policyengine.org">hello@policyengine.org</DocLink> to ask for it.
        </p>
        <p>
          To see the exact rates, limits and formulas, browse the{' '}
          <DocLink href={`/${country}/model/rules/parameters`}>parameters</DocLink> and{' '}
          <DocLink href={`/${country}/model/rules/variables`}>variables</DocLink>.
        </p>
      </DocSection>

      <DocSource>
        This list describes policyengine-{country} {coverage.liveVersion}, the release our calculator runs, and marks what{' '}
        {coverage.latestVersion}, our newest code, adds. We read both on {readableDate(coverage.readAt, country)} and checked
        each entry against the code of release {coverage.checked.version} on {readableDate(coverage.checked.date, country)}.
      </DocSource>
    </DocPage>
  );
}
