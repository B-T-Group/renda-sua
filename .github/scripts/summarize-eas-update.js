#!/usr/bin/env node
/**
 * Read eas update --json output and append group id, runtime version, and
 * branch to the GitHub Actions job summary.
 * Usage: summarize-eas-update.js <update-result.json> [expected-branch]
 * Defaults to the development branch.
 */
const fs = require('fs');

function summarizeDevUpdate(updates, expectedBranch = 'development') {
  if (!Array.isArray(updates) || updates.length === 0) {
    throw new Error('eas update --json did not return any updates');
  }
  const branches = [...new Set(updates.map((update) => update.branch))];
  if (branches.some((branch) => branch !== expectedBranch)) {
    throw new Error(`Expected branch ${expectedBranch}, got ${branches.join(', ')}`);
  }
  const groups = [...new Set(updates.map((update) => update.group))];
  const runtimes = [...new Set(updates.map((update) => update.runtimeVersion))];
  const channel =
    expectedBranch === 'development'
      ? '`development` (eas.json development profile)'
      : expectedBranch === 'testflight-dev'
        ? '`testflight-dev` (eas.json testflight-dev profile)'
        : '`' + expectedBranch + '`';
  const lines = [
    expectedBranch === 'testflight-dev' ? '## TestFlight DEV EAS Update' : '## Dev EAS Update',
    '',
    '- Channel: ' + channel,
    '- Branch: `' + expectedBranch + '`',
    '- Runtime version: `' + runtimes.join(', ') + '`',
    '- Update group ID: `' + groups.join(', ') + '`',
  ];
  for (const update of updates) {
    lines.push(
      '- ' + update.platform + ': update `' + update.id + '` group `' + update.group + '` runtime `' + update.runtimeVersion + '`'
    );
  }
  return lines.join('\n') + '\n';
}

function main() {
  const updates = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  const summary = summarizeDevUpdate(updates, process.argv[3] || 'development');
  process.stdout.write(summary);
  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
  }
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}

module.exports = { summarizeDevUpdate };
