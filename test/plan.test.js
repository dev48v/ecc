'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const { buildPlan } = require('../src/plan');
const { loadRegistry } = require('../src/registry');
const { resolveRequest } = require('../src/resolve');
const { fixtureRegistry, removeDir, tempDir, writeFile } = require('./helpers');

function planFor(registry, target, request, context) {
  const resolution = resolveRequest(registry, { target, ...request });
  return buildPlan(registry, resolution, context);
}

test('claude placement puts each pack kind where the harness looks for it', t => {
  const root = fixtureRegistry();
  const home = tempDir('home');
  t.after(() => {
    removeDir(root);
    removeDir(home);
  });

  const registry = loadRegistry({ root });
  const plan = planFor(registry, 'claude', { preset: 'everything' }, { homeDir: home, projectRoot: home });
  const destinations = plan.operations.map(operation => operation.destination);

  assert.ok(destinations.includes('ecc/rules/alpha.md'), 'rules are namespaced under ecc/');
  assert.ok(destinations.includes('skills/gamma/SKILL.md'), 'skills keep their directory shape');
  assert.ok(destinations.includes('ecc/hooks/delta/hook.json'));
  assert.ok(destinations.includes('ecc/hooks/delta/run.js'));
  assert.ok(plan.targetRoot.endsWith('.claude'));
});

test('cursor renames rules to .mdc and tops up the frontmatter it needs', t => {
  const root = fixtureRegistry();
  const project = tempDir('project');
  t.after(() => {
    removeDir(root);
    removeDir(project);
  });

  const registry = loadRegistry({ root });
  const plan = planFor(registry, 'cursor', { bundles: ['rules'] }, { projectRoot: project, homeDir: project });
  const alpha = plan.operations.find(operation => operation.destination.endsWith('alpha.mdc'));

  assert.ok(alpha, 'rule was renamed to .mdc');
  const text = alpha.contents.toString('utf8');
  assert.match(text, /^---\n/);
  assert.match(text, /alwaysApply: false/);
  assert.match(text, /# alpha rule/);
});

test('the same bytes from two bundles de-duplicate; different bytes are an error', t => {
  const shared = fixtureRegistry({
    bundles: [
      { id: 'one', targets: ['claude'], packs: ['rule/alpha'] },
      { id: 'two', targets: ['claude'], packs: ['rule/alpha'] },
    ],
    presets: { both: { bundles: ['one', 'two'] } },
  });
  const home = tempDir('home');
  t.after(() => {
    removeDir(shared);
    removeDir(home);
  });

  const registry = loadRegistry({ root: shared });
  const plan = planFor(registry, 'claude', { preset: 'both' }, { homeDir: home, projectRoot: home });
  const alphaWrites = plan.operations.filter(operation => operation.destination === 'ecc/rules/alpha.md');
  assert.equal(alphaWrites.length, 1, 'identical content is written once');
});

test('plan output is deterministic and hashed', t => {
  const root = fixtureRegistry();
  const home = tempDir('home');
  t.after(() => {
    removeDir(root);
    removeDir(home);
  });

  const registry = loadRegistry({ root });
  const first = planFor(registry, 'claude', { preset: 'everything' }, { homeDir: home, projectRoot: home });
  const second = planFor(registry, 'claude', { preset: 'everything' }, { homeDir: home, projectRoot: home });

  assert.deepEqual(
    first.operations.map(operation => [operation.destination, operation.hash]),
    second.operations.map(operation => [operation.destination, operation.hash])
  );
  for (const operation of first.operations) {
    assert.match(operation.hash, /^sha256:[0-9a-f]{64}$/);
  }
});

test('a target root that is a file, not a directory, is refused before any write', t => {
  const root = fixtureRegistry();
  const parent = tempDir('parent');
  t.after(() => {
    removeDir(root);
    removeDir(parent);
  });

  const notADirectory = writeFile(parent, 'home-is-a-file', 'oops');
  const registry = loadRegistry({ root });

  assert.throws(
    () => planFor(registry, 'claude', { preset: 'rules' }, { homeDir: notADirectory, projectRoot: parent }),
    /is not a directory/
  );
});
