import { describe, expect, it } from 'vitest';
import { buildSteps } from './buildSteps';

describe('buildSteps', () => {
  it('uses 2 steps for client and 3 steps for agent or business (no country or review step)', () => {
    const clientSteps = buildSteps({ personas: ['client'] }).map((s) => s.id);
    expect(clientSteps).toEqual(['contact', 'personas']);

    const agentSteps = buildSteps({ personas: ['agent'] }).map((s) => s.id);
    expect(agentSteps).toEqual(['contact', 'personas', 'agentFocus']);

    const businessSteps = buildSteps({ personas: ['business'] }).map((s) => s.id);
    expect(businessSteps).toEqual(['contact', 'personas', 'storeLocation']);
  });

  it('includes storeLocation for multi-persona including business', () => {
    const ids = buildSteps({ personas: ['client', 'agent', 'business'] }).map(
      (s) => s.id
    );
    expect(ids).toEqual(['contact', 'personas', 'agentFocus', 'storeLocation']);
  });
});
