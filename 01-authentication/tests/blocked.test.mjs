import { test } from 'vitest';
import { buildScenarios } from '../../shared/config/group01-scenarios.mjs';

for (const [id, s] of Object.entries(buildScenarios())) {
  if (s.kind === 'blocked') test.skip(`${id} [BLOCKED] ${s.title}`, () => {});
}
