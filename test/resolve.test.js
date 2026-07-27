'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const { loadRegistry } = require('../src/registry');
const { resolveRequest } = require('../src/resolve');
const { fixtureRegistry, removeDir } = require('./helpers');

function withFixture(options, run) {
  const root = fixtureRegistry(options);
  try {
    return run(loadRegistry({ root }));
  } finally {
    removeDir(root);
  }
}

test('a preset pulls in its bundles and their dependencies', () => {
  withFixture({}, registry => {
    const result = resolveRequest(registry, { target: 'claude', preset: 'everything' });
    assert.deepEqual(result.selected.sort(), ['hooks-only', 'rules', 'skills']);
    assert.equal(result.skipped.length, 0);
  });
});

test('a dependency is installed even when only the dependent is requested', () => {
  withFixture({}, registry => {
    const result = resolveRequest(registry, { target: 'claude', bundles: ['skills'] });
    assert.ok(result.selected.includes('rules'), 'rules is a dependency of skills');
  });
});

test('a bundle the target cannot accept is skipped, not fatal', () => {
  withFixture({}, registry => {
    // Cursor accepts rules and commands only, so the skill bundle cannot apply.
    const result = resolveRequest(registry, { target: 'cursor', preset: 'everything' });

    assert.ok(result.selected.includes('rules'));
    assert.ok(!result.selected.includes('skills'));

    const skipped = new Map(result.skipped.map(entry => [entry.bundle, entry.reason]));
    assert.match(skipped.get('skills'), /not available for cursor/);
    assert.match(skipped.get('hooks-only'), /no surface for hook packs/);
    assert.deepEqual(result.droppedRequests.sort(), ['hooks-only', 'skills']);
  });
});

test('excluding a dependency of something you requested is an error', () => {
  withFixture({}, registry => {
    assert.throws(
      () => resolveRequest(registry, { target: 'claude', bundles: ['skills'], exclude: ['rules'] }),
      /skills depends on rules, which you excluded/
    );
  });
});

test('excluding a requested bundle just drops it', () => {
  withFixture({}, registry => {
    const result = resolveRequest(registry, {
      target: 'claude',
      preset: 'everything',
      exclude: ['hooks-only'],
    });
    assert.ok(!result.selected.includes('hooks-only'));
    assert.ok(result.selected.includes('rules'));
  });
});

test('a pack id is accepted as shorthand for its single-pack bundle', () => {
  withFixture({}, registry => {
    const result = resolveRequest(registry, { target: 'claude', bundles: ['rule/alpha'] });
    assert.deepEqual(result.selected, ['only:rule/alpha']);
  });
});

test('circular dependencies are reported, not looped over', () => {
  withFixture({
    bundles: [
      { id: 'a', targets: ['claude'], packs: ['rule/alpha'], dependsOn: ['b'] },
      { id: 'b', targets: ['claude'], packs: ['rule/beta'], dependsOn: ['a'] },
    ],
    presets: { loop: { bundles: ['a', 'b'] } },
  }, registry => {
    assert.throws(
      () => resolveRequest(registry, { target: 'claude', preset: 'loop' }),
      /circular bundle dependency/
    );
  });
});

test('a request where nothing applies to the target is an error, not an empty install', () => {
  withFixture({}, registry => {
    assert.throws(
      () => resolveRequest(registry, { target: 'zed', bundles: ['skills'] }),
      /nothing in this request applies to zed/
    );
  });
});

test('unknown presets, bundles and targets are named in the error', () => {
  withFixture({}, registry => {
    assert.throws(() => resolveRequest(registry, { target: 'claude', preset: 'nope' }), /unknown preset: nope/);
    assert.throws(() => resolveRequest(registry, { target: 'claude', bundles: ['nope'] }), /unknown bundle or pack: nope/);
    assert.throws(() => resolveRequest(registry, { target: 'nope', preset: 'rules' }), /unknown target: nope/);
  });
});

test('an empty request is refused', () => {
  withFixture({}, registry => {
    assert.throws(() => resolveRequest(registry, { target: 'claude' }), /nothing requested/);
  });
});

test('selection order follows the registry, not the request', () => {
  withFixture({}, registry => {
    const forward = resolveRequest(registry, { target: 'claude', bundles: ['rules', 'skills'] });
    const backward = resolveRequest(registry, { target: 'claude', bundles: ['skills', 'rules'] });
    assert.deepEqual(forward.selected, backward.selected);
  });
});
