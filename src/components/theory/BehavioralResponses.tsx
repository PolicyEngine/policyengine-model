import { motion } from 'framer-motion';
import { colors, typography, spacing } from '../../designTokens';
import { cboDefaults, BLOG_URL, sources, ukCapitalGains, UK_CAPITAL_GAINS_SOURCE_URL, ukLabourSupply, ukPaySources, OBR_LABOUR_SUPPLY_NOTE_URL, UK_BEHAVIOURAL_REPORT_URL } from '../../data/elasticities';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine } from 'recharts';
import type { Country } from '../../hooks/useCountry';

// The budget chart plots weekly amounts, so its axis shows whole currency units rather than thousands.
export function formatAxisAmount(value: number, currencySymbol: string) {
  return `${currencySymbol}${Number(value).toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
}

function generateBudgetData(substitutionElasticity: number, incomeElasticity: number) {
  const data = [];
  const wage = 25;
  for (let hours = 0; hours <= 60; hours += 2) {
    const grossIncome = hours * wage;
    const baselineTaxRate = 0.1;
    const reformTaxRate = Math.max(0, baselineTaxRate - 0.05);
    const baselineNet = Math.round(grossIncome * (1 - baselineTaxRate));
    const reformNetStatic = Math.round(grossIncome * (1 - reformTaxRate));
    const ntrChange = (1 - reformTaxRate) / (1 - baselineTaxRate) - 1;
    const incomeChange = (reformNetStatic - baselineNet) / Math.max(baselineNet, 1);
    const earningsChange = substitutionElasticity * ntrChange + incomeElasticity * incomeChange;
    const reformNetBehavioral = Math.round(reformNetStatic * (1 + earningsChange));
    data.push({ hours, baseline: baselineNet, reform: reformNetStatic, behavioral: reformNetBehavioral });
  }
  return data;
}

export default function BehavioralResponses({ country = 'us' }: { country?: Country }) {
  const currencySymbol = country === 'uk' ? '£' : '$';
  const avgSubstitution = cboDefaults.substitutionElasticities.reduce((a, b) => a + b.central, 0) / cboDefaults.substitutionElasticities.length;
  // The UK chart uses the values PolicyEngine applies when the response is on.
  const budgetData = country === 'uk'
    ? generateBudgetData(ukLabourSupply.substitutionElasticity, ukLabourSupply.incomeElasticity)
    : generateBudgetData(avgSubstitution, cboDefaults.incomeElasticity.central);

  return (
    <div>
      {country === 'uk' ? (
        <p className="tw:text-lg tw:text-[#5A5A5A] tw:leading-[1.7] tw:mb-8 tw:max-w-[720px]">
          Tax and benefit reforms change incentives to work, earn and realise capital gains. PolicyEngine’s UK model
          can add labour supply responses, through substitution effects (changing work effort) and income effects
          (adjusting for changes in after-tax income), and applies a capital gains realisation response by default.
          Pay can change even with labour supply responses switched off.
        </p>
      ) : (
        <>
      <p className="tw:text-lg tw:text-[#5A5A5A] tw:leading-[1.7] tw:mb-3 tw:max-w-[720px]">
        Tax and benefit reforms change incentives to work and earn. PolicyEngine models these
        {' behavioral'} responses using the elasticity of taxable income framework, capturing both
        substitution effects (changing work effort) and income effects (adjusting for changes in after-tax income).
      </p>
      <p className="tw:text-sm tw:text-pe-primary-600 tw:mb-8">
        <a href={BLOG_URL} target="_blank" rel="noopener noreferrer" className="tw:text-pe-primary-600 tw:underline">
          Read our full methodology →
        </a>
      </p>
        </>
      )}

      {/* Concepts + chart */}
      <div className="tw:grid tw:grid-cols-1 tw:md:grid-cols-2 tw:gap-8 tw:mb-12">
        <div className="tw:flex tw:flex-col tw:gap-6">
          <div className="tw:p-6 tw:rounded-xl tw:border tw:border-[#E2E8F0] tw:bg-white">
            <h4 className="tw:text-lg tw:font-bold tw:text-pe-primary-800 tw:mb-2">
              Substitution effect
            </h4>
            <p className="tw:text-sm tw:text-[#5A5A5A] tw:leading-[1.6]">
              When tax rates fall, each hour of work yields more after-tax income. This encourages people to substitute toward more {country === 'uk' ? 'labour' : 'labor'} and less leisure, increasing earnings.
            </p>
          </div>
          <div className="tw:p-6 tw:rounded-xl tw:border tw:border-[#E2E8F0] tw:bg-white">
            <h4 className="tw:text-lg tw:font-bold tw:text-pe-primary-800 tw:mb-2">
              Income effect
            </h4>
            <p className="tw:text-sm tw:text-[#5A5A5A] tw:leading-[1.6]">
              When after-tax income rises (e.g., from a new tax credit), people can afford to work less while maintaining their standard of living, slightly decreasing earnings.
            </p>
          </div>
        </div>

        <div className="tw:p-6 tw:rounded-xl tw:border tw:border-[#E2E8F0] tw:bg-white">
          <h4 className="tw:text-base tw:font-semibold tw:text-black tw:mb-4">
            Budget constraint: baseline vs. reform
          </h4>
          <ResponsiveContainer width="100%" height={280}>
            <LineChart data={budgetData}>
              <CartesianGrid strokeDasharray="3 3" stroke={colors.border.light} />
              <XAxis dataKey="hours" label={{ value: 'Hours worked per week', position: 'bottom', offset: -5, style: { fontSize: 12, fill: colors.text.secondary, fontFamily: typography.fontFamily.primary } }} tick={{ fontSize: 11, fill: colors.text.tertiary }} />
              <YAxis tickFormatter={(v) => formatAxisAmount(v, currencySymbol)} tick={{ fontSize: 11, fill: colors.text.tertiary }} label={{ value: 'After-tax income per week', angle: -90, position: 'insideLeft', offset: 10, textAnchor: 'middle', style: { fontSize: 12, fill: colors.text.secondary, fontFamily: typography.fontFamily.primary } }} />
              <Tooltip formatter={(value) => [`${currencySymbol}${Number(value).toLocaleString()}`, '']} contentStyle={{ borderRadius: spacing.radius.md, border: `1px solid ${colors.border.light}`, fontFamily: typography.fontFamily.primary, fontSize: 12 }} />
              <ReferenceLine x={40} stroke={colors.gray[300]} strokeDasharray="5 5" />
              <Line type="monotone" dataKey="baseline" stroke={colors.gray[400]} strokeWidth={2} dot={false} name="Baseline" />
              <Line type="monotone" dataKey="reform" stroke={colors.primary[500]} strokeWidth={2} dot={false} name="Reform (static)" />
              <Line type="monotone" dataKey="behavioral" stroke={colors.warning} strokeWidth={2} dot={false} name={country === 'uk' ? 'Reform (behavioural)' : 'Reform (behavioral)'} strokeDasharray="5 5" />
            </LineChart>
          </ResponsiveContainer>
          <div className="tw:flex tw:gap-6 tw:justify-center tw:mt-3 tw:flex-wrap">
            <div className="tw:flex tw:items-center tw:gap-2">
              <div className="tw:w-5 tw:h-[3px] tw:rounded-sm" style={{ backgroundColor: colors.gray[400] }} />
              <span className="tw:text-xs tw:text-[#5A5A5A]">Baseline</span>
            </div>
            <div className="tw:flex tw:items-center tw:gap-2">
              <div className="tw:w-5 tw:h-[3px] tw:rounded-sm" style={{ backgroundColor: colors.primary[500] }} />
              <span className="tw:text-xs tw:text-[#5A5A5A]">Reform (static)</span>
            </div>
            <div className="tw:flex tw:items-center tw:gap-2">
              <div className="tw:w-5 tw:h-[3px] tw:rounded-sm" style={{ backgroundColor: colors.warning }} />
              <span className="tw:text-xs tw:text-[#5A5A5A]">{country === 'uk' ? 'Reform (behavioural)' : 'Reform (behavioral)'}</span>
            </div>
          </div>
          {country === 'uk' && (
            <p className="tw:text-xs tw:text-pe-gray-400 tw:mt-3 tw:text-center">
              Illustration with PolicyEngine’s central values: a substitution elasticity of{' '}
              {ukLabourSupply.substitutionElasticity.toFixed(2)} and an income elasticity of {ukLabourSupply.incomeElasticity.toFixed(2)}.
            </p>
          )}
        </div>
      </div>

      {country === 'uk' ? <UkLabourSupply /> : (
        <>
      {/* CBO preset parameters */}
      <div className="tw:mb-6">
        <h3 className="tw:text-2xl tw:font-bold tw:text-pe-primary-900 tw:mb-2">
          CBO preset elasticity parameters
        </h3>
        <p className="tw:text-sm tw:text-[#5A5A5A] tw:leading-[1.6] tw:mb-6 tw:max-w-[720px]">
          PolicyEngine simulations default to static behavior. These CBO
          elasticity estimates are optional presets for sensitivity analysis,
          and all parameters are fully adjustable.
        </p>
      </div>

      {/* Income elasticity */}
      <div className="tw:mb-8">
        <h4 className="tw:text-base tw:font-semibold tw:text-black tw:mb-3">
          Income elasticity (all earners)
        </h4>
        <div className="tw:flex tw:gap-6 tw:flex-wrap">
          {[
            { label: 'Lower', value: cboDefaults.incomeElasticity.lower },
            { label: 'Central', value: cboDefaults.incomeElasticity.central },
            { label: 'Upper', value: cboDefaults.incomeElasticity.higher },
          ].map(({ label, value }) => (
            <div
              key={label}
              className={`tw:py-3 tw:px-5 tw:rounded-lg tw:border tw:text-center tw:min-w-[100px] ${
                label === 'Central'
                  ? 'tw:border-pe-primary-300 tw:bg-pe-primary-50'
                  : 'tw:border-[#E2E8F0] tw:bg-white'
              }`}
            >
              <div className="tw:text-xs tw:text-pe-gray-400 tw:mb-1">{label}</div>
              <div className={`tw:text-lg tw:font-mono tw:font-bold ${
                label === 'Central' ? 'tw:text-pe-primary-700' : 'tw:text-black'
              }`}>{value.toFixed(2)}</div>
            </div>
          ))}
        </div>
        <p className="tw:text-xs tw:text-pe-gray-400 tw:mt-2">
          {sources.laborSupply}
        </p>
      </div>

      {/* Substitution elasticities by decile */}
      <div className="tw:mb-8">
        <h4 className="tw:text-base tw:font-semibold tw:text-black tw:mb-4">
          Substitution elasticity by earnings decile
        </h4>
        {/* contain: inline-size stops the table's min-content width from widening
            <main> (and the page) on phones; anything wider scrolls here instead */}
        <div className="tw:rounded-xl tw:border tw:border-[#E2E8F0] tw:overflow-x-auto tw:[contain:inline-size] tw:shadow-sm">
          <table className="tw:w-full tw:border-collapse tw:font-primary">
            <thead>
              <tr>
                {['Decile', 'Lower', 'Central', 'Upper'].map(col => (
                  <th
                    key={col}
                    className={`tw:py-2 tw:px-3 tw:text-xs tw:font-semibold tw:text-[#5A5A5A] tw:bg-pe-gray-50 tw:border-b tw:border-[#E2E8F0] tw:whitespace-nowrap ${
                      col === 'Decile' ? 'tw:text-left' : 'tw:text-center'
                    }`}
                  >
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {cboDefaults.substitutionElasticities.map((row, i) => (
                <motion.tr
                  key={row.decile}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: i * 0.03 }}
                  style={{ borderBottom: i < 9 ? `1px solid ${colors.border.light}` : 'none' }}
                >
                  <td className="tw:py-2 tw:px-3 tw:text-sm tw:font-medium tw:text-black">{row.decile}</td>
                  <td className="tw:py-2 tw:px-3 tw:text-center tw:text-sm tw:text-pe-gray-400">{row.lower.toFixed(2)}</td>
                  <td className="tw:py-2 tw:px-3 tw:text-center tw:text-sm tw:font-mono tw:text-pe-primary-700 tw:font-bold">{row.central.toFixed(2)}</td>
                  <td className="tw:py-2 tw:px-3 tw:text-center tw:text-sm tw:text-pe-gray-400">{row.higher.toFixed(2)}</td>
                </motion.tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="tw:text-xs tw:text-pe-gray-400 tw:mt-2">
          {sources.elasticityReview}
        </p>
      </div>

        </>
      )}

      {/* Capital gains */}
      <div className="tw:mb-8">
        <h4 className="tw:text-base tw:font-semibold tw:text-black tw:mb-3">
          Capital gains elasticity
        </h4>
        {country === 'uk' ? <UkCapitalGains /> : (
          <>
        <div className="tw:flex tw:gap-6 tw:flex-wrap">
          {[
            { label: 'Persistent', value: cboDefaults.capitalGainsPersistent },
            { label: 'Transitory', value: cboDefaults.capitalGainsTransitory },
          ].map(({ label, value }) => (
            <div key={label} className="tw:py-3 tw:px-5 tw:rounded-lg tw:border tw:border-[#E2E8F0] tw:bg-white tw:text-center tw:min-w-[120px]">
              <div className="tw:text-xs tw:text-pe-gray-400 tw:mb-1">{label}</div>
              <div className="tw:text-lg tw:font-mono tw:text-black tw:font-bold">{value.toFixed(2)}</div>
            </div>
          ))}
        </div>
        <p className="tw:text-xs tw:text-pe-gray-400 tw:mt-2">
          {sources.capitalGains}
        </p>
          </>
        )}
      </div>
    </div>
  );
}

// policyengine-uk's capital gains realisation response, which PolicyEngine
// applies by default to UK reforms that change marginal rates on gains.
function UkCapitalGains() {
  const cards = [
    { label: 'Central', value: ukCapitalGains.retentionElasticity },
    ...ukCapitalGains.sensitivities.map((value, i) => ({ label: i === 0 ? 'Low sensitivity' : 'High sensitivity', value })),
  ];
  return (
    <>
      <p className="tw:text-sm tw:text-[#5A5A5A] tw:leading-[1.6] tw:mb-4 tw:max-w-[720px]">
        A capital gains tax reform changes how much gain people choose to realise. PolicyEngine scales each person’s
        realised gains by ((1 − t₁) / (1 − t₀))<sup>ε</sup>, where t₀ and t₁ are their marginal tax rates on gains before
        and after the reform and ε is the elasticity with respect to the retention rate, the share of each pound of gain
        kept after tax. Gains qualifying for Business Asset Disposal Relief take the same elasticity, unless a separate
        one ({ukCapitalGains.separateBadrElasticity.toFixed(1)}, the OBR’s) is switched on. Reforms that leave marginal
        rates on gains unchanged are unaffected; setting the elasticity to 0 gives a static costing.
      </p>
      <div className="tw:flex tw:gap-6 tw:flex-wrap">
        {cards.map(({ label, value }) => (
          <div key={label} className="tw:py-3 tw:px-5 tw:rounded-lg tw:border tw:border-[#E2E8F0] tw:bg-white tw:text-center tw:min-w-[120px]">
            <div className="tw:text-xs tw:text-pe-gray-400 tw:mb-1">{label}</div>
            <div className="tw:text-lg tw:font-mono tw:text-black tw:font-bold">{value.toFixed(2)}</div>
          </div>
        ))}
      </div>
      <p className="tw:text-xs tw:text-pe-gray-400 tw:mt-2">
        <a href={UK_CAPITAL_GAINS_SOURCE_URL} target="_blank" rel="noopener noreferrer" className="tw:underline">
          {sources.ukCapitalGains}
        </a>
        ; the central value is their medium-term (five-year) effect, and the sensitivities the range they consider.
      </p>
    </>
  );
}

// policyengine-uk's labour supply response: off unless a reform sets the two
// elasticities policyengine.py reads; the cards show the values PolicyEngine
// uses when it turns the response on.
function UkLabourSupply() {
  return (
    <div className="tw:mb-8">
      <h3 className="tw:text-2xl tw:font-bold tw:text-pe-primary-900 tw:mb-2">
        Default pay changes
      </h3>
      <div className="tw:text-sm tw:text-[#5A5A5A] tw:leading-[1.6] tw:max-w-[720px] tw:mb-6">
        <p className="tw:mb-3">
          By default, when a reform changes employer National Insurance (NI), employees receive 100% of the pay
          adjustment needed to keep employer costs constant that same year. Consumers and capital each bear
          50% of any remaining cost change. With the default 100%, nothing remains.
        </p>
        <p>
          From 6 April 2029, a £2,000 annual cap limits NI relief on pension salary sacrifice.
          The excess counts only towards Class 1 NI earnings. Returned cash pay defaults to £0 unless supplied
          explicitly. While the cap applies, the model separately reduces pay by 0.16% of earnings before
          labour supply responses for every employee, including those who sacrifice no salary. This applies under
          current law too, without any reform.
        </p>
        <details className="tw:mt-3">
          <summary className="tw:cursor-pointer">UK model sources</summary>
          <div className="tw:flex tw:flex-wrap tw:gap-3 tw:mt-2">
            {Object.entries(ukPaySources).map(([label, url]) => (
              <a key={url} href={url} target="_blank" rel="noopener noreferrer" className="tw:underline">
                {label}
              </a>
            ))}
          </div>
        </details>
      </div>
      <h3 className="tw:text-2xl tw:font-bold tw:text-pe-primary-900 tw:mb-2">
        Labour supply elasticities
      </h3>
      <p className="tw:text-sm tw:text-[#5A5A5A] tw:leading-[1.6] tw:mb-6 tw:max-w-[720px]">
        PolicyEngine’s UK model is static on labour supply unless a reform turns the response on by setting its two
        elasticities. When PolicyEngine turns it on, it uses the central values below. A reform then changes each
        person’s employment income by the substitution elasticity times the percentage change in their net-of-tax
        marginal wage (one minus their marginal tax rate), plus the income elasticity times the percentage change in
        their household’s net income. Each change is capped at 100%, and the response applies to employment income only.
      </p>
      <div className="tw:flex tw:gap-6 tw:flex-wrap">
        {[
          { label: 'Income elasticity', value: ukLabourSupply.incomeElasticity },
          { label: 'Substitution elasticity', value: ukLabourSupply.substitutionElasticity },
        ].map(({ label, value }) => (
          <div key={label} className="tw:py-3 tw:px-5 tw:rounded-lg tw:border tw:border-pe-primary-300 tw:bg-pe-primary-50 tw:text-center tw:min-w-[150px]">
            <div className="tw:text-xs tw:text-pe-gray-400 tw:mb-1">{label}</div>
            <div className="tw:text-lg tw:font-mono tw:text-pe-primary-700 tw:font-bold">{value.toFixed(2)}</div>
            <div className="tw:text-xs tw:text-pe-gray-400 tw:mt-1">central</div>
          </div>
        ))}
      </div>
      <p className="tw:text-xs tw:text-pe-gray-400 tw:mt-2 tw:max-w-[720px]">
        {sources.laborSupply}; the substitution value is the CBO’s average over primary earners. Central values from{' '}
        <a href={UK_BEHAVIOURAL_REPORT_URL} target="_blank" rel="noopener noreferrer" className="tw:underline">
          PolicyEngine’s UK behavioural responses report
        </a>
        .
      </p>
      <p className="tw:text-xs tw:text-pe-gray-400 tw:mt-3 tw:max-w-[720px]">
        policyengine-uk also includes the OBR’s labour supply model, whose elasticities vary by demographic group
        (substitution 0.094 to 0.439, income −0.185 to 0;{' '}
        <a href={OBR_LABOUR_SUPPLY_NOTE_URL} target="_blank" rel="noopener noreferrer" className="tw:underline">
          OBR, February 2024
        </a>
        ). It currently models hours worked only. When invoked, the optional OBR calculation updates employment income
        for subsequent calculations in the simulation. policyengine.py’s simulations use the two elasticities above.
      </p>
    </div>
  );
}
