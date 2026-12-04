import { afterEach, describe, expect, it } from 'vitest';
import {
  getAgentEarnFlowCovering,
  setAgentEarnFlowCovering,
  subscribeAgentEarnFlowCovering,
} from './agentEarnFlowChrome';

afterEach(() => {
  setAgentEarnFlowCovering(false);
});

describe('agentEarnFlowChrome', () => {
  it('starts clear and notifies subscribers when the earn flow covers chrome', () => {
    expect(getAgentEarnFlowCovering()).toBe(false);
    const seen: boolean[] = [];
    const stop = subscribeAgentEarnFlowCovering(() => seen.push(getAgentEarnFlowCovering()));
    setAgentEarnFlowCovering(true);
    setAgentEarnFlowCovering(true); // no-op
    setAgentEarnFlowCovering(false);
    stop();
    expect(seen).toEqual([true, false]);
  });
});
