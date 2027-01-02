/**
 * Stops the build when a documentation page would have no current list to
 * show. Vercel then keeps serving the previous deployment.
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export function docsDataProblems(directory) {
  const problems = ['us', 'uk'].flatMap(country => {
    try {
      const { live, version, programs } = JSON.parse(readFileSync(join(directory, `programs-${country}.json`), 'utf8'));
      if (!live?.version || !live.programs?.length) return [`${country}: no program list for the release the calculator runs`];
      if (!version || !programs?.length) return [`${country}: no program list for the newest release`];
      if (!live.assumptions) return [`${country}: no defaults for the release the calculator runs`];
      return [];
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
