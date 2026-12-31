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
  return (
    <DocPage
      title="What we cover"
      answer={uk ? (
        <p>
          Our calculator covers {inUse} UK taxes, benefits and related programmes: {counts.full} in full and{' '}
          {counts.partial} in part. They include income tax, National Insurance, Universal Credit, the State Pension and
          Scotland’s own income tax and benefits.
        </p>
      ) : (
        <p>
          Our calculator covers {inUse} US taxes and programs: {counts.full} in full and {counts.partial} in part. They
          include federal and state income taxes, payroll taxes, SNAP, Medicaid and TANF for every state and DC.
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
            [<Label key="l" label="full" />, 'We calculate the rules the entry describes. Open an entry to see its limits: a full entry can still leave out a small deduction or an unusual case.'],
            [<Label key="l" label="partial" />, uk ? 'Some rules, places or groups are missing, or we use an amount you enter. The entry says which.' : 'Some rules, states or groups are missing, or we use an amount you enter. The entry says which.'],
            ...(counts.building ? [[<Label key="l" label="building" />, 'We’ve started and it isn’t ready to use.']] : []),
            ...(counts.newer ? [[<Label key="l" label="newer" />, `Our newest code covers it. The calculator on this site doesn’t run that release yet.`]] : []),
          ]}
        />
      </DocSection>

      <DocSection id="missing" title={uk ? 'If it isn’t on the list' : 'If it isn’t on the list'}>
        <p>
          Then don’t expect our results to include it. <DocLink href={ISSUES(country)}>Open an issue</DocLink> or write to{' '}
          <DocLink href="mailto:hello@policyengine.org">hello@policyengine.org</DocLink> if you need it.
        </p>
        <p>
          To see the exact rates, limits and formulas, browse the{' '}
          <DocLink href={`/${country}/model/rules/parameters`}>parameters</DocLink> and{' '}
          <DocLink href={`/${country}/model/rules/variables`}>variables</DocLink>.
        </p>
      </DocSection>

      <DocSource>
        We read this list from policyengine-{country} {coverage.liveVersion}, the release our calculator runs, and marked
        what {coverage.latestVersion} adds. Read on {readableDate(coverage.readAt, country)}.
      </DocSource>
    </DocPage>
  );
}
