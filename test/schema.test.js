'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const { validateState, checkJsonSchema, buildJsonSchema, STATE_SCHEMA_ID } = require('../src/schema');

function validState() {
  return {
    schema: STATE_SCHEMA_ID,
    installedAt: '2026-01-01T00:00:00.000Z',
    verifiedAt: null,
    target: { id: 'claude', scope: 'home', root: '/home/user/.claude' },
    request: { preset: 'standard', bundles: [], include: [], exclude: [] },
    resolution: { selected: ['core-rules'], skipped: [] },
    source: { version: '0.1.0', commit: null, registryVersion: 1 },
    files: [{
      path: 'ecc/rules/engineering-baseline.md',
      bundle: 'core-rules',
      source: 'packs/rules/engineering-baseline.md',
      entry: 'file',
      hash: 'sha256:abc',
    }],
  };
}

test('the checked-in JSON Schema is generated from the validator, not maintained by hand', () => {
  const result = checkJsonSchema();
  assert.equal(result.ok, true, result.reason);
});

test('the generated schema forbids unknown fields at every level', () => {
  const schema = buildJsonSchema();
  assert.equal(schema.additionalProperties, false);
  assert.equal(schema.properties.target.additionalProperties, false);
  assert.equal(schema.properties.files.items.additionalProperties, false);
});

test('a well-formed state validates', () => {
  const result = validateState(validState());
  assert.deepEqual(result.errors, []);
  assert.equal(result.ok, true);
});

test('every field the writer depends on is enforced', () => {
  const cases = [
    ['wrong schema id', state => { state.schema = 'something-else'; }, /schema: must equal/],
    ['missing installedAt', state => { delete state.installedAt; }, /installedAt: required/],
    ['unknown scope', state => { state.target.scope = 'global'; }, /target\.scope: must be one of/],
    ['extra field', state => { state.surprise = 1; }, /surprise: unknown field/],
    ['non-integer registry version', state => { state.source.registryVersion = 'one'; }, /registryVersion: must be an integer/],
    ['registry version below one', state => { state.source.registryVersion = 0; }, /registryVersion: must be an integer/],
    ['file entry missing a hash key', state => { delete state.files[0].hash; }, /files\[0\]\.hash: required/],
    ['bundles not an array', state => { state.request.bundles = 'core-rules'; }, /request\.bundles: must be an array/],
    ['skipped entry missing a reason', state => { state.resolution.skipped = [{ bundle: 'x' }]; }, /skipped\[0\]\.reason: required/],
  ];

  for (const [label, mutate, expected] of cases) {
    const state = validState();
    mutate(state);
    const result = validateState(state);
    assert.equal(result.ok, false, `${label} should be rejected`);
    assert.ok(result.errors.some(error => expected.test(error)), `${label}: got ${result.errors.join('; ')}`);
  }
});

test('nullable fields accept null but not the wrong type', () => {
  const withNulls = validState();
  withNulls.verifiedAt = null;
  withNulls.request.preset = null;
  withNulls.source.commit = null;
  assert.equal(validateState(withNulls).ok, true);

  const withWrongType = validState();
  withWrongType.verifiedAt = 42;
  assert.equal(validateState(withWrongType).ok, false);
});
