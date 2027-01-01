import type { Country } from '../../hooks/useCountry';
import type { Coverage } from '../../data/coverage.server';
import { countLabels } from '../../data/coverage';
import { DocLink, DocPage, DocSection, DocSource, DocTable, readableDate } from '../../components/docs/Doc';
import CoverageTable, { Label } from '../../components/docs/CoverageTable';

const ISSUES = (country: Country) => `https://github.com/PolicyEngine/policyengine-${country}/issues`;

export default function CoverageView({ country, coverage }: { country: Country; coverage: Coverage }) {
  const counts = countLabels(coverage.rows);
  const uk = country === 'uk';
  const inUse = counts.full + counts.partial;
  const entered = counts.entered
    ? ` For another ${counts.entered}, such as ${uk ? 'Council Tax' : 'child support'}, we use the amount you enter.`
    : '';
  return (
    <DocPage
      title="What we cover"
      answer={uk ? (
        <p>
          Our calculator works out {inUse} UK taxes, benefits and related programmes: {counts.full} in full and{' '}
          {counts.partial} in part. They include Income Tax, National Insurance, Universal Credit, the State Pension and
          Scotland’s own income tax and benefits.{entered}
        </p>
      ) : (
        <p>
          Our calculator works out {inUse} US taxes and programs: {counts.full} in full and {counts.partial} in part.
          They include federal and state income taxes, payroll taxes, SNAP, Medicaid and TANF for every state and DC.
          {entered}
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
            [<Label key="l" label="full" />, 'We work it out from the household’s circumstances, with the main rules. A full entry can still leave out an unusual case.'],
            [<Label key="l" label="partial" />, `We work some of it out. A rule, ${uk ? 'nation' : 'state'} or group is missing, or we estimate part of it. Open the entry to see what.`],
            ...(counts.entered ? [[<Label key="l" label="entered" />, 'We don’t work it out. We use the amount you enter, or the amount survey households report.']] : []),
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
