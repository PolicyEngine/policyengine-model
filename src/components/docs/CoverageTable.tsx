'use client';

import { useMemo, useState } from 'react';
import type { Country } from '../../hooks/useCountry';
import { placeIn, type CoverageLabel, type CoverageRow } from '../../data/coverage';
import { ALL_STATES, STATE_NAMES } from '../../data/programStatus';
import { colors, spacing } from '../../designTokens';

export const LABEL_TEXT: Record<CoverageLabel, string> = {
  calculated: 'We calculate it',
  entered: 'You enter it',
  building: 'Being built',
  newer: 'Newer code',
};

/** The order readers meet the national entries in. */
const AREAS = ['Taxes', 'Benefits', 'Healthcare', 'Housing', 'Education', 'Energy', 'Savings', 'Other'];

const LABEL_STYLE: Record<CoverageLabel, React.CSSProperties> = {
  calculated: { background: colors.primary[600], borderColor: colors.primary[600] },
  entered: { background: `linear-gradient(90deg, ${colors.primary[600]} 50%, transparent 50%)`, borderColor: colors.primary[600] },
  building: { background: 'transparent', borderColor: colors.gray[400] },
  newer: { background: 'transparent', borderColor: colors.gray[400], borderStyle: 'dashed' },
};

export function Label({ label }: { label: CoverageLabel }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', whiteSpace: 'nowrap', fontSize: '14px', color: colors.gray[700] }}>
      <span aria-hidden="true" style={{ width: '11px', height: '11px', borderRadius: '50%', borderWidth: '1.5px', borderStyle: 'solid', ...LABEL_STYLE[label] }} />
      {LABEL_TEXT[label]}
    </span>
  );
}

function list(codes: string[]): string {
  return codes.map(code => STATE_NAMES[code] ?? code).join(', ');
}

/** Every state an entry reaches, grouped by label, then each state's own notes. */
function PlaceDetail({ row, state }: { row: CoverageRow; state: string }) {
  if (!row.places || row.scope !== 'national') return null;
  if (state) {
    const place = placeIn(row, state);
    if (!place || (!place.name && !place.note)) return null;
    return <p style={{ margin: `0 0 ${spacing.sm}` }}><strong>{STATE_NAMES[state]}:</strong> {[place.name, place.note].filter(Boolean).join('. ')}</p>;
  }
  const groups = (['calculated', 'entered', 'building', 'newer'] as const)
    .map(label => ({ label, codes: row.places!.filter(place => place.label === label).map(place => place.code) }))
    .filter(group => group.codes.length);
  // When every state shares the row’s own label, only the names and notes add anything.
  const uniform = groups.length === 1 && groups[0].codes.length === ALL_STATES.length;
  const notes = row.places.filter(place => place.note || (uniform && place.name));
  return (
    <>
      {!uniform && groups.map(group => (
        <p key={group.label} style={{ margin: `0 0 ${spacing.sm}` }}>
          <strong>{LABEL_TEXT[group.label]}:</strong>{' '}
          {group.codes.length === ALL_STATES.length ? 'every state and DC' : list(group.codes)}
        </p>
      ))}
      {notes.length > 0 && (
        <ul style={{ margin: `${spacing.sm} 0 0`, paddingLeft: '20px', listStyle: 'disc' }}>
          {notes.map(place => (
            <li key={place.code}>
              <strong>{STATE_NAMES[place.code]}:</strong> {[uniform && place.name, place.note].filter(Boolean).join('. ')}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function Row({ row, state, hidden }: { row: CoverageRow; state: string; hidden: boolean }) {
  const place = state ? placeIn(row, state) : null;
  const note = row.note && (
    <p style={{ margin: '4px 0 0', maxWidth: '720px', fontSize: '15px', lineHeight: 1.55, color: colors.gray[700] }}>
      {row.note}
      {row.outsideIncome && <span style={{ display: 'block', fontSize: '14px', color: colors.gray[600] }}>Not counted in household income</span>}
      {row.packageOnly && <span style={{ display: 'block', fontSize: '14px', color: colors.gray[600] }}>Needs our Python package</span>}
    </p>
  );
  const line = (
    <span className="doc-coverage-row">
      <span>
        <span className="doc-coverage-name" style={{ fontWeight: 600, color: colors.gray[900] }}>{row.name}</span>
        {row.ended && <span style={{ fontSize: '14px', color: colors.gray[600] }}> (ended {row.ended.slice(0, 4)})</span>}
        {row.fullName.toLowerCase() !== row.name.toLowerCase() && <span style={{ display: 'block', fontSize: '14px', color: colors.gray[500] }}>{row.fullName}</span>}
      </span>
      <span className="where" style={{ fontSize: '14px', color: colors.gray[600] }}>
        {place && row.scope === 'national' ? STATE_NAMES[state] : row.where}
      </span>
      <Label label={place?.label ?? row.label} />
    </span>
  );
  // The limits stay in view. Only a list of states folds away.
  const states = row.scope === 'national' && row.places?.some(p => p.label !== 'calculated' || p.note || p.name || row.places!.length < ALL_STATES.length);
  if (!states) return <div className="plain" hidden={hidden}>{line}{note}</div>;
  return (
    <div className="plain" hidden={hidden}>
      {line}
      {note}
      {state ? (
        <div style={{ marginTop: spacing.sm, fontSize: '15px', color: colors.gray[700] }}><PlaceDetail row={row} state={state} /></div>
      ) : (
        <details className="doc-states">
          <summary>See each state</summary>
          <div style={{ maxWidth: '720px', fontSize: '15px', lineHeight: 1.6, color: colors.gray[700] }}>
            <PlaceDetail row={row} state={state} />
          </div>
        </details>
      )}
    </div>
  );
}

const fieldStyle: React.CSSProperties = {
  height: '42px', padding: '0 12px', fontSize: '16px', borderRadius: '6px',
  border: `1px solid ${colors.gray[300]}`, background: colors.white, color: colors.gray[900], width: '100%',
};

/**
 * Every row is in the HTML the server sends. The two fields only hide rows,
 * so a reader without JavaScript still gets the whole list.
 */
export default function CoverageTable({ rows, country }: { rows: CoverageRow[]; country: Country }) {
  const [query, setQuery] = useState('');
  const [state, setState] = useState('');
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  // With a state chosen, only that state's own program names count.
  const text = useMemo(() => new Map(rows.map(row => [row.id, [
    row.name, row.fullName, row.area, row.where, row.also, row.id.replace(/_/g, ' '),
    ...(row.places ?? []).filter(place => !state || place.code === state).map(place => `${STATE_NAMES[place.code] ?? ''} ${place.name ?? ''}`),
  ].join(' ').toLowerCase()])), [rows, state]);
  const visible = (row: CoverageRow) =>
    words.every(word => text.get(row.id)!.includes(word)) && (!state || placeIn(row, state) !== null);

  const byPlace = (scope: CoverageRow['scope']) => rows
    .filter(row => row.scope === scope && row.label !== 'newer')
    .sort((a, b) => a.where.localeCompare(b.where) || a.name.localeCompare(b.name));
  const national = rows.filter(row => row.scope === 'national' && row.label !== 'newer');
  const areas = [...AREAS, ...new Set(national.map(row => row.area).filter(area => !AREAS.includes(area)))];
  const groups = [
    ...areas.map(area => ({ title: area, rows: national.filter(row => row.area === area) })),
    { title: country === 'us' ? 'In one state' : 'In some nations only', rows: byPlace('region') },
    { title: 'In one city or county', rows: byPlace('local') },
    { title: 'Only in our newest code', rows: rows.filter(row => row.label === 'newer') },
  ].filter(group => group.rows.length);
  const shown = rows.filter(visible).length;

  return (
    <div className="doc-coverage">
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: spacing.md, marginBottom: spacing.md }}>
        <label style={{ flex: '2 1 260px', fontSize: '14px', color: colors.gray[600] }}>
          Tax or benefit
          <input type="search" value={query} onChange={event => setQuery(event.target.value)}
            placeholder={country === 'us' ? 'SNAP, child care, property tax' : 'Universal Credit, childcare, council tax'}
            style={{ ...fieldStyle, marginTop: '4px' }} />
        </label>
        {country === 'us' && (
          <label style={{ flex: '1 1 200px', fontSize: '14px', color: colors.gray[600] }}>
            State
            <select value={state} onChange={event => setState(event.target.value)} style={{ ...fieldStyle, marginTop: '4px' }}>
              <option value="">All</option>
              {[...ALL_STATES].sort((a, b) => STATE_NAMES[a].localeCompare(STATE_NAMES[b])).map(code => (
                <option key={code} value={code}>{STATE_NAMES[code]}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      <p role="status" style={{ minHeight: '24px', margin: `0 0 ${spacing.lg}`, fontSize: '14px', color: colors.gray[600] }}>
        {shown === 0
          ? 'Nothing on our list matches. We may cover it under another name, or not at all.'
          : (words.length > 0 || state) && `${shown} of ${rows.length} entries`}
      </p>
      {groups.map(group => (
        <div key={group.title} hidden={!group.rows.some(visible)} style={{ marginBottom: spacing['4xl'] }}>
          <h3 style={{ margin: 0, paddingBottom: '10px', borderBottom: `1px solid ${colors.gray[300]}` }}>{group.title}</h3>
          {group.rows.map(row => <Row key={row.id} row={row} state={state} hidden={!visible(row)} />)}
        </div>
      ))}
    </div>
  );
}
