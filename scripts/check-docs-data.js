/**
 * Stops the build when a documentation page would have no current list to
 * show. Vercel then keeps serving the previous deployment.
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PAGE_CLAIMS } from './page-claims.js';

/** Each default the Assumptions page states that this release no longer has. */
function changedClaims(country, assumptions = {}) {
  return Object.entries(PAGE_CLAIMS[country])
    .filter(([path, stated]) => assumptions[path] !== stated)
    .map(([path, stated]) => `${country}: the Assumptions page states ${path} is ${stated}, and the release has ${assumptions[path]}`);
}

export function docsDataProblems(directory) {
  const problems = ['us', 'uk'].flatMap(country => {
    try {
      const { live, version, programs } = JSON.parse(readFileSync(join(directory, `programs-${country}.json`), 'utf8'));
      if (!live?.version || !live.programs?.length) return [`${country}: no program list for the release the calculator runs`];
      if (!version || !programs?.length) return [`${country}: no program list for the newest release`];
      return changedClaims(country, live.assumptions);
    } catch (error) {
      return [`${country}: ${error.message}`];
    }
  });
  try {
    const { live, latest } = JSON.parse(readFileSync(join(directory, 'datasets.json'), 'utf8'));
    if (!live?.version || !latest?.version) problems.push('datasets: no release named');
  } catch (error) {
    problems.push(`datasets: ${error.message}`);
  }
  return problems;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const problems = docsDataProblems(join(dirname(fileURLToPath(import.meta.url)), '..', 'public'));
  for (const problem of problems) console.error(problem);
  if (problems.length) process.exit(1);
}
