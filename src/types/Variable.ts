export interface Variable {
  name: string;
  label: string;
  documentation: string | null;
  entity: string;
  valueType: 'float' | 'int' | 'bool' | 'Enum' | 'str';
  definitionPeriod: string;
  unit: string | null;
  moduleName: string | null;
  /** Release commit for a module name supplied by the build-time map. */
  sourceCommit?: string;
  isInputVariable: boolean;
  defaultValue: number | string | boolean | null;
  adds: string[] | null;
  subtracts: string[] | null;
  hidden_input: boolean;
  possibleValues?: Array<{ value: string; label: string }>;
}

/** A value as the catalog gives it; null where a parameter has none from that date. */
export type ParameterValue = number | string | boolean | string[] | null;

export interface ParameterLeaf {
  type: 'parameter';
  parameter: string;
  description: string | null;
  label: string;
  unit: string | null;
  /** Absent in a search result until the parameter's own record is read. */
  period?: string | null;
  /** Values by start date: absent until they are read, and empty when there are none. */
  values?: Record<string, ParameterValue>;
}

export interface ParameterNode {
  type: 'parameterNode';
  parameter: string;
  description: string | null;
  label: string;
  /** How many folders and parameters are directly inside. */
  childCount: number;
  /**
   * How many logical parameters are below, counted as the explorer before
   * API v2 counted them (`logicalParameterOf`); null if API v2 has no count.
   */
  logicalParameterCount: number | null;
}

export type Parameter = ParameterLeaf | ParameterNode;
