'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const test = require('node:test');

const { parseArgs } = require('../bin/ecc');
const { fixtureRegistry, removeDir, tempDir } = require('./helpers');

const CLI = path.join(__dirname, '..', 'bin', 'ecc.js');

function run(args, options = {}) {
  try {
    const stdout = execFileSync(process.execPath, [CLI, ...args], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, ...options.env },
    });
    return { code: 0, stdout };
  } catch (error) {
    return { code: error.status, stdout: error.stdout || '', stderr: error.stderr || '' };
  }
}

test('repeatable and valued flags parse into a request', () => {
  const { options, positional } = parseArgs([
    'install', 'claude',
    '--preset', 'standard',
    '--bundle', 'security',
    '--bundle=skill/tdd-loop',
    '--exclude', 'mcp-defaults',
    '--project', '/tmp/project',
    '--force', '--json',
  ]);

  assert.deepEqual(positional, ['install', 'claude']);
  assert.equal(options.preset, 'standard');
  assert.deepEqual(options.bundles, ['security', 'skill/tdd-loop']);
  assert.deepEqual(options.exclude, ['mcp-defaults']);
  assert.equal(options.projectRoot, '/tmp/project');
  assert.equal(options.force, true);
  assert.equal(options.json, true);
});

test('unknown options and missing values are rejected', () => {
  assert.throws(() => parseArgs(['install', 'claude', '--nope', 'x']), /unknown option: --nope/);
  assert.throws(() => parseArgs(['install', 'claude', '--preset']), /--preset needs a value/);
});

test('no arguments prints usage and exits cleanly', () => {
  const result = run([]);
  assert.equal(result.code, 0);
  assert.match(result.stdout, /Usage/);
  assert.match(result.stdout, /ecc install <target>/);
});

test('an unknown command fails with a readable message', () => {
  const result = run(['frobnicate']);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /unknown command: frobnicate/);
});

test('a command that needs a target says which targets exist', () => {
  const result = run(['install']);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /needs a target/);
  assert.match(result.stderr, /claude-project/);
});

test('catalog lists the shipped presets and bundles', () => {
  const result = run(['catalog', '--json']);
  assert.equal(result.code, 0);
  const catalog = JSON.parse(result.stdout);
  assert.ok(catalog.presets.some(preset => preset.id === 'standard'));
  assert.ok(catalog.bundles.some(bundle => bundle.id === 'core-rules'));
  assert.ok(catalog.targets.some(target => target.id === 'claude'));
  assert.equal(catalog.bundles.some(bundle => bundle.synthetic), false, 'synthetic bundles are hidden unless --all');
});

test('install then verify then remove round-trips through the CLI', t => {
  const home = tempDir('cli-home');
  t.after(() => removeDir(home));

  const installed = run(['install', 'claude', '--preset', 'minimal', '--home', home, '--json']);
  assert.equal(installed.code, 0);
  const installResult = JSON.parse(installed.stdout);
  assert.ok(installResult.created.length > 0);

  const verified = run(['verify', 'claude', '--home', home, '--json']);
  assert.equal(verified.code, 0, 'a clean install verifies with exit 0');
  assert.equal(JSON.parse(verified.stdout).clean, true);

  const removed = run(['remove', 'claude', '--home', home, '--json']);
  assert.equal(removed.code, 0);
  assert.ok(JSON.parse(removed.stdout).removed.length > 0);
});

test('verify exits non-zero when the install has drifted', t => {
  const home = tempDir('cli-drift');
  t.after(() => removeDir(home));

  run(['install', 'claude', '--preset', 'minimal', '--home', home, '--json']);
  require('node:fs').rmSync(path.join(home, '.claude', 'ecc', 'rules', 'engineering-baseline.md'));

  const verified = run(['verify', 'claude', '--home', home, '--json']);
  assert.equal(verified.code, 1, 'drift is a non-zero exit so scripts notice');
  assert.equal(JSON.parse(verified.stdout).clean, false);
});

test('plan against a fixture registry writes nothing', t => {
  const registryRoot = fixtureRegistry();
  const home = tempDir('cli-plan');
  t.after(() => {
    removeDir(registryRoot);
    removeDir(home);
  });

  // The CLI resolves the registry from its own package, so this exercises the
  // shipped content while keeping the target sandboxed.
  const result = run(['plan', 'claude', '--preset', 'standard', '--home', home, '--json']);
  assert.equal(result.code, 0);
  assert.equal(require('node:fs').existsSync(path.join(home, '.claude')), false);
  assert.ok(JSON.parse(result.stdout).create.length > 0);
});
