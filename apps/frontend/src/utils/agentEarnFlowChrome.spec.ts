import {
  getAgentEarnFlowCovering,
  setAgentEarnFlowCovering,
  subscribeAgentEarnFlowCovering,
} from './agentEarnFlowChrome';

afterEach(() => {
  setAgentEarnFlowCovering(false);
});

describe('agentEarnFlowChrome', () => {
  it('notifies subscribers when the earn flow covers chrome', () => {
    expect(getAgentEarnFlowCovering()).toBe(false);
    const seen: boolean[] = [];
    const stop = subscribeAgentEarnFlowCovering(() =>
      seen.push(getAgentEarnFlowCovering())
    );
    setAgentEarnFlowCovering(true);
    setAgentEarnFlowCovering(true);
    setAgentEarnFlowCovering(false);
    stop();
    expect(seen).toEqual([true, false]);
  });
});
