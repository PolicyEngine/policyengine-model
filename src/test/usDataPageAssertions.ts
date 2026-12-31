import { expect } from 'vitest';
import { usCalibration } from '../data/calibrationTargets';

// Microcosm's pre-August name and the dataset Microcosm replaced as the US
// default, as PolicyEngine/ai-inequality's retired-name test spells them. The
// published release ids still carry the old name, so no page may print them.
export const RETIRED_NAMES =
  /populace|enhanced[\s_-]*(?:cps|current[\s_-]*population[\s_-]*survey)|\be[\s_-]?cps\b|policyengine[\s_-]*us[\s_-]*data/i;

export function expectNoRetiredNamesOrIds(container: HTMLElement) {
  const check = (value: string) => {
    expect(value).not.toContain(usCalibration.releaseId);
    expect(value).not.toContain(usCalibration.calibrationReleaseId);
    expect(value).not.toMatch(RETIRED_NAMES);
  };
  check(container.textContent ?? '');
  for (const attribute of ['href', 'title', 'aria-label', 'alt']) {
    for (const element of container.querySelectorAll(`[${attribute}]`)) {
      check(element.getAttribute(attribute)!);
    }
  }
}
