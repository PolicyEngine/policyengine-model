import type { ReactNode } from 'react';
import { colors, spacing, typography } from '../../designTokens';

/** The parts every documentation page uses. Server-rendered, no animation. */

const TEXT_WIDTH = '720px';

export function DocPage({ title, answer, children }: { title: string; answer: ReactNode; children: ReactNode }) {
  return (
    <article style={{ fontFamily: typography.fontFamily.primary, color: colors.gray[800] }}>
      <h1 style={{
        fontSize: 'clamp(28px, 4vw, 40px)', fontWeight: typography.fontWeight.bold,
        letterSpacing: '-0.02em', lineHeight: 1.15, color: colors.primary[900], margin: 0,
      }}>
        {title}
      </h1>
      <div style={{
        maxWidth: TEXT_WIDTH, marginTop: spacing.xl, fontSize: typography.fontSize.xl,
        lineHeight: 1.55, color: colors.gray[700],
      }}>
        {answer}
      </div>
      {children}
    </article>
  );
}

export function DocSection({ id, title, children, wide = false }: {
  id: string; title: string; children: ReactNode; wide?: boolean;
}) {
  return (
    <section id={id} style={{ marginTop: spacing['5xl'], scrollMarginTop: '80px' }}>
      <h2 style={{
        fontSize: typography.fontSize['2xl'], fontWeight: typography.fontWeight.semibold,
        letterSpacing: '-0.01em', lineHeight: 1.3, color: colors.primary[900], margin: 0,
      }}>
        {title}
      </h2>
      <div className="doc-body" style={{ maxWidth: wide ? undefined : TEXT_WIDTH, marginTop: spacing.lg }}>
        {children}
      </div>
    </section>
  );
}

export function DocLink({ href, children }: { href: string; children: ReactNode }) {
  return <a className="doc-link" href={href}>{children}</a>;
}

export interface DocColumn { label: string; numeric?: boolean; width?: string }

/** A table that turns into stacked cards on a phone (see .doc-table in index.css). */
export function DocTable({ columns, rows, caption }: {
  columns: DocColumn[]; rows: ReactNode[][]; caption: string;
}) {
  return (
    <table className="doc-table">
      <caption className="tw:sr-only">{caption}</caption>
      <thead>
        <tr>
          {columns.map(column => (
            <th key={column.label} scope="col" style={{ textAlign: column.numeric ? 'right' : 'left', width: column.width }}>
              {column.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((cells, index) => (
          <tr key={index}>
            {cells.map((cell, position) => {
              const column = columns[position];
              const style = column.numeric
                ? { textAlign: 'right' as const, fontVariantNumeric: 'tabular-nums' }
                : undefined;
              return position === 0
                ? <th key={position} scope="row" style={style}>{cell}</th>
                : <td key={position} data-label={column.label} style={style}>{cell}</td>;
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Where the page's changing facts come from, and when the build read them. */
export function DocSource({ children }: { children: ReactNode }) {
  return (
    <p style={{
      marginTop: spacing['5xl'], paddingTop: spacing.lg, borderTop: `1px solid ${colors.border.light}`,
      fontSize: typography.fontSize.sm, lineHeight: 1.6, color: colors.gray[500], maxWidth: TEXT_WIDTH,
    }}>
      {children}
    </p>
  );
}

export function readableDate(iso: string, country: 'us' | 'uk'): string {
  return new Intl.DateTimeFormat(country === 'uk' ? 'en-GB' : 'en-US', {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  }).format(new Date(iso));
}
