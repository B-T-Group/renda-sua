import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '../../../..');
const script = path.join(root, '.github/scripts/summarize-eas-update.js');

describe('EAS update workflow summary', () => {
  let dir: string;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eas-summary-'));
  });
  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  function run(branch: string, expected?: string) {
    const file = path.join(dir, 'updates.json');
    fs.writeFileSync(
      file,
      JSON.stringify([
        { id: 'update-1', group: 'group-1', platform: 'ios', runtimeVersion: '1.2.0', branch },
      ])
    );
    return execFileSync(
      process.execPath,
      [script, file, ...(expected ? [expected] : [])],
      {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, GITHUB_STEP_SUMMARY: path.join(dir, 'summary.md') },
      }
    );
  }

  it('summarizes a testflight-dev update', () => {
    const out = run('testflight-dev', 'testflight-dev');
    expect(out).toContain('TestFlight DEV EAS Update');
    expect(out).toContain('Channel: `testflight-dev`');
    expect(out).toContain('Branch: `testflight-dev`');
    expect(out).toContain('update-1');
    expect(out).toContain('1.2.0');
    expect(out).not.toContain('development');
    expect(fs.readFileSync(path.join(dir, 'summary.md'), 'utf8')).toBe(out);
  });

  it('keeps development as the default branch', () => {
    expect(run('development')).toContain('(eas.json development profile)');
    expect(() => run('testflight-dev')).toThrow();
  });

  it('rejects an update published to a different branch', () => {
    expect(() => run('production', 'testflight-dev')).toThrow();
    expect(() => run('development', 'testflight-dev')).toThrow();
  });

  it('configures the TestFlight DEV workflow to expect testflight-dev', () => {
    const workflow = fs.readFileSync(
      path.join(root, '.github/workflows/deploy-mobile-ota-testflight-dev.yml'),
      'utf8'
    );
    expect(workflow).toContain('summarize-eas-update.js" update-result.json testflight-dev');
  });
});
