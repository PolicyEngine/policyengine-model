import type { Program, CoverageStatus, StateImplementation } from '../types/Program';

/** Parses a country package's programs.yaml entries. Shared by the server and the browser. */

interface ApiProgram {
  id: string;
  name: string;
  full_name?: string;
  category?: string;
  agency?: string;
  status: string;
  coverage?: string;
  has_state_variation?: boolean;
  variable?: string;
  parameter_prefix?: string;
  verified_years?: string;
  verified_start_year?: number;
  verified_end_year?: number;
  notes?: string;
  state_implementations?: Array<{
    state: string;
    status?: string;
    name?: string;
    full_name?: string;
    variable?: string;
    notes?: string;
  }>;
}

function mapStatus(status?: string): CoverageStatus {
  const statusMap: Record<string, CoverageStatus> = {
    complete: 'complete',
    partial: 'partial',
    in_progress: 'inProgress',
    not_started: 'notStarted',
  };
  return (status && statusMap[status]) || 'notStarted';
}

function buildGithubLinks(base: string, paramPrefix?: string): Program['githubLinks'] {
  if (!paramPrefix) return {};
  const path = paramPrefix.replace(/\./g, '/');
  return {
    parameters: `${base}/parameters/${path}`,
    variables: `${base}/variables/${path}`,
    tests: `${base}/tests/policy/baseline/${path}`,
  };
}

function buildVerifiedYears(p: ApiProgram): string | undefined {
  // New structured format: verified_start_year / verified_end_year
  if (p.verified_start_year != null) {
    if (p.verified_end_year != null) {
      return `${p.verified_start_year}-${p.verified_end_year}`;
    }
    return `${p.verified_start_year}+`;
  }
  // Legacy string format
  return p.verified_years;
}

function transformProgram(p: ApiProgram, githubBase: string): Program {
  // A state entry without its own status inherits the program's registry status;
  // only an explicit not_started means not started.
  const programStatus = mapStatus(p.status);
  const stateImplementations: StateImplementation[] | undefined =
    p.state_implementations?.map(si => ({
      state: si.state,
      status: si.status ? mapStatus(si.status) : programStatus,
      name: si.name,
      fullName: si.full_name,
      variable: si.variable,
      notes: si.notes,
      githubLinks: si.variable
        ? buildGithubLinks(
            githubBase,
            `gov.states.${si.state.toLowerCase()}`
          )
        : {},
    }));

  const verifiedYears = buildVerifiedYears(p);

  return {
    id: p.id,
    name: p.name,
    fullName: p.full_name || p.name,
    agency: p.agency as Program['agency'],
    category: p.category,
    status: programStatus,
    coverage: p.coverage,
    hasStateVariation: p.has_state_variation,
    variable: p.variable,
    parameterPrefix: p.parameter_prefix,
    notes: p.notes
      ? (verifiedYears ? `${p.notes}. Years: ${verifiedYears}` : p.notes)
      : (verifiedYears ? `Years: ${verifiedYears}` : undefined),
    registryNotes: p.notes,
    verifiedYears,
    stateImplementations,
    githubLinks: buildGithubLinks(githubBase, p.parameter_prefix),
  };
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function transformPrograms(value: unknown, githubBase: string): Program[] {
  if (!Array.isArray(value) || !value.every(p =>
    isRecord(p) && typeof p.id === 'string' && typeof p.name === 'string'
  )) {
    throw new Error('No valid programs array in response');
  }
  return value.map(p => transformProgram(p as ApiProgram, githubBase));
}
