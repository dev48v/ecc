'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const { loadRegistry, discoverPacks, PACKAGE_ROOT } = require('../src/registry');
const { fixtureRegistry, removeDir, writeFile } = require('./helpers');

test('discovers shipped packs with the right kinds and layouts', () => {
  const packs = discoverPacks(PACKAGE_ROOT);
  const byId = new Map(packs.map(pack => [pack.id, pack]));

  assert.ok(byId.has('skill/tdd-loop'), 'skill packs are directories under packs/skills');
  assert.equal(byId.get('skill/tdd-loop').layout, 'directory');
  assert.ok(byId.get('skill/tdd-loop').files.includes('SKILL.md'));

  assert.ok(byId.has('rule/engineering-baseline'));
  assert.equal(byId.get('rule/engineering-baseline').layout, 'file');

  assert.ok(byId.has('hook/guard-destructive-bash'));
  assert.deepEqual(
    byId.get('hook/guard-destructive-bash').files.sort(),
    ['guard.js', 'hook.json']
  );
});

test('shipped registry loads, and every preset resolves to known bundles', () => {
  const registry = loadRegistry();

  assert.ok(registry.bundles.length > 0);
  assert.ok(Object.keys(registry.presets).length >= 3);

  for (const preset of Object.values(registry.presets)) {
    for (const bundleId of preset.bundles) {
      assert.ok(registry.bundlesById.has(bundleId), `${preset.id} references ${bundleId}`);
    }
  }
});

test('every pack gets a synthetic single-pack bundle', () => {
  const registry = loadRegistry();

  for (const pack of registry.packs) {
    const synthetic = registry.bundlesById.get(`only:${pack.id}`);
    assert.ok(synthetic, `expected only:${pack.id}`);
    assert.deepEqual(synthetic.packIds, [pack.id]);
    assert.equal(synthetic.synthetic, true);
  }
});

test('a kind wildcard selector expands to every pack of that kind', () => {
  const root = fixtureRegistry({
    bundles: [{ id: 'all-rules', targets: ['claude'], packs: ['rules/*'] }],
    presets: { only: { bundles: ['all-rules'] } },
  });

  try {
    const registry = loadRegistry({ root });
    assert.deepEqual(registry.bundlesById.get('all-rules').packIds.sort(), ['rule/alpha', 'rule/beta']);
  } finally {
    removeDir(root);
  }
});

test('bad registry data fails loudly rather than installing nothing', () => {
  const cases = [
    {
      label: 'unknown pack',
      bundles: [{ id: 'bad', targets: ['claude'], packs: ['rule/nope'] }],
      presets: { p: { bundles: ['bad'] } },
      expected: /unknown pack: rule\/nope/,
    },
    {
      label: 'unknown target',
      bundles: [{ id: 'bad', targets: ['emacs'], packs: ['rule/alpha'] }],
      presets: { p: { bundles: ['bad'] } },
      expected: /unknown targets: emacs/,
    },
    {
      label: 'no targets',
      bundles: [{ id: 'bad', targets: [], packs: ['rule/alpha'] }],
      presets: { p: { bundles: ['bad'] } },
      expected: /lists no targets/,
    },
    {
      label: 'preset referencing a missing bundle',
      bundles: [{ id: 'ok', targets: ['claude'], packs: ['rule/alpha'] }],
      presets: { p: { bundles: ['ghost'] } },
      expected: /unknown bundles: ghost/,
    },
    {
      label: 'dependency on a missing bundle',
      bundles: [{ id: 'ok', targets: ['claude'], packs: ['rule/alpha'], dependsOn: ['ghost'] }],
      presets: { p: { bundles: ['ok'] } },
      expected: /depends on unknown bundles: ghost/,
    },
  ];

  for (const testCase of cases) {
    const root = fixtureRegistry({ bundles: testCase.bundles, presets: testCase.presets });
    try {
      assert.throws(() => loadRegistry({ root }), testCase.expected, testCase.label);
    } finally {
      removeDir(root);
    }
  }
});

test('a skill directory without SKILL.md is rejected', () => {
  const root = fixtureRegistry();
  try {
    writeFile(root, 'packs/skills/broken/notes.md', '# not a skill entry\n');
    assert.throws(() => loadRegistry({ root }), /pack skill\/broken is missing its SKILL\.md/);
  } finally {
    removeDir(root);
  }
});
