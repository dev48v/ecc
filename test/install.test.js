'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const ecc = require('../src');
const { fixtureRegistry, removeDir, tempDir, readFile, exists, writeFile } = require('./helpers');

function setup(t, options = {}) {
  const registryRoot = fixtureRegistry(options.registry || {});
  const home = tempDir('home');
  t.after(() => {
    removeDir(registryRoot);
    removeDir(home);
  });
  const base = { registryRoot, homeDir: home, projectRoot: home, target: 'claude' };
  return { registryRoot, home, base };
}

test('install writes the planned files and records state', t => {
  const { home, base } = setup(t);

  const result = ecc.install({ ...base, preset: 'everything' });

  assert.ok(result.created.length > 0);
  assert.equal(result.updated.length, 0);
  assert.ok(exists(home, '.claude/ecc/rules/alpha.md'));
  assert.ok(exists(home, '.claude/skills/gamma/SKILL.md'));
  assert.ok(exists(home, '.claude/ecc/install-state.json'));

  const state = JSON.parse(readFile(home, '.claude/ecc/install-state.json'));
  assert.equal(state.schema, 'ecc.install-state/1');
  assert.equal(state.target.id, 'claude');
  assert.equal(state.request.preset, 'everything');
  for (const file of state.files) {
    assert.ok(!path.isAbsolute(file.path), 'state paths stay relative to the target root');
    assert.match(file.hash, /^sha256:/);
  }
});

test('plan writes nothing and matches what install then does', t => {
  const { home, base } = setup(t);

  const planned = ecc.planInstall({ ...base, preset: 'everything' });
  assert.equal(exists(home, '.claude'), false, 'plan touched the disk');

  const installed = ecc.install({ ...base, preset: 'everything' });
  assert.deepEqual(planned.create.sort(), installed.created.sort());
});

test('installing twice changes nothing the second time', t => {
  const { base } = setup(t);

  ecc.install({ ...base, preset: 'everything' });
  const second = ecc.install({ ...base, preset: 'everything' });

  assert.equal(second.created.length, 0);
  assert.equal(second.updated.length, 0);
  assert.ok(second.unchanged.length > 0);
});

test('a file edited by hand is not silently overwritten', t => {
  const { home, base } = setup(t);
  ecc.install({ ...base, preset: 'everything' });

  writeFile(home, '.claude/ecc/rules/alpha.md', '# my own edit\n');

  assert.throws(
    () => ecc.install({ ...base, preset: 'everything' }),
    /refusing to overwrite files ecc does not own/
  );
  assert.equal(readFile(home, '.claude/ecc/rules/alpha.md'), '# my own edit\n');

  const forced = ecc.install({ ...base, preset: 'everything', force: true });
  assert.deepEqual(forced.overwritten, ['ecc/rules/alpha.md']);
  assert.match(readFile(home, '.claude/ecc/rules/alpha.md'), /# alpha rule/);
});

test('a pre-existing file this tool never wrote is treated as a conflict', t => {
  const { home, base } = setup(t);
  writeFile(home, '.claude/ecc/rules/alpha.md', '# pre-existing\n');

  const planned = ecc.planInstall({ ...base, preset: 'rules' });
  assert.deepEqual(planned.conflict, [{ path: 'ecc/rules/alpha.md', reason: 'not written by ecc' }]);
});

test('dropping a bundle removes the files it owned', t => {
  const { home, base } = setup(t);
  ecc.install({ ...base, preset: 'everything' });
  assert.ok(exists(home, '.claude/skills/gamma/SKILL.md'));

  const narrowed = ecc.install({ ...base, preset: 'rules' });

  assert.ok(narrowed.removed.includes('skills/gamma/SKILL.md'));
  assert.equal(exists(home, '.claude/skills/gamma/SKILL.md'), false);
  assert.equal(exists(home, '.claude/skills/gamma'), false, 'emptied directories are cleaned up');
  assert.ok(exists(home, '.claude/ecc/rules/alpha.md'), 'still-selected files stay');
});

test('verify distinguishes missing, hand-edited and in-sync', t => {
  const { home, base } = setup(t);
  ecc.install({ ...base, preset: 'everything' });

  const clean = ecc.verify(base);
  assert.equal(clean.clean, true);

  fs.rmSync(path.join(home, '.claude', 'ecc', 'rules', 'alpha.md'));
  writeFile(home, '.claude/skills/gamma/SKILL.md', '# edited\n');

  const drifted = ecc.verify(base);
  assert.equal(drifted.clean, false);
  assert.deepEqual(drifted.missing.map(entry => entry.path), ['ecc/rules/alpha.md']);
  assert.deepEqual(drifted.userModified.map(entry => entry.path), ['skills/gamma/SKILL.md']);
});

test('verify reports staleness when a pack changes after install', t => {
  const { registryRoot, base } = setup(t);
  ecc.install({ ...base, preset: 'rules' });

  writeFile(registryRoot, 'packs/rules/alpha.md', '# alpha rule, revised\n');

  const report = ecc.verify(base);
  assert.equal(report.clean, false);
  assert.deepEqual(report.stale.map(entry => entry.path), ['ecc/rules/alpha.md']);
  assert.equal(report.userModified.length, 0, 'a changed source is stale, not user-modified');
});

test('repair restores missing files using the recorded request', t => {
  const { home, base } = setup(t);
  ecc.install({ ...base, preset: 'everything' });
  fs.rmSync(path.join(home, '.claude', 'ecc', 'rules', 'alpha.md'));

  const repaired = ecc.repair(base);

  assert.deepEqual(repaired.created, ['ecc/rules/alpha.md']);
  assert.equal(ecc.verify(base).clean, true);
});

test('remove undoes an install and keeps files edited afterwards', t => {
  const { home, base } = setup(t);
  ecc.install({ ...base, preset: 'everything' });
  writeFile(home, '.claude/ecc/rules/beta.md', '# mine now\n');

  const removed = ecc.remove(base);

  assert.ok(removed.removed.includes('ecc/rules/alpha.md'));
  assert.deepEqual(removed.kept, [{ path: 'ecc/rules/beta.md', reason: 'edited after install' }]);
  assert.equal(exists(home, '.claude/ecc/rules/alpha.md'), false);
  assert.equal(exists(home, '.claude/ecc/rules/beta.md'), true);
  assert.equal(exists(home, '.claude/ecc/install-state.json'), false);
  assert.equal(ecc.verify(base).installed, false);
});

test('remove --force takes the hand-edited files too', t => {
  const { home, base } = setup(t);
  ecc.install({ ...base, preset: 'rules' });
  writeFile(home, '.claude/ecc/rules/beta.md', '# mine now\n');

  const removed = ecc.remove({ ...base, force: true });

  assert.equal(removed.kept.length, 0);
  assert.equal(exists(home, '.claude/ecc/rules/beta.md'), false);
});

test('a failure mid-install rolls back every write and leaves no state', t => {
  const { home, base } = setup(t);
  const realWrite = fs.writeFileSync;
  let writes = 0;

  // Fail on the third content write, after at least one has committed.
  fs.writeFileSync = (file, data, options) => {
    if (String(file).includes('.claude') && !String(file).includes('install-state')) {
      writes += 1;
      if (writes === 3) {
        throw new Error('disk full (simulated)');
      }
    }
    return realWrite(file, data, options);
  };

  try {
    assert.throws(() => ecc.install({ ...base, preset: 'everything' }), /disk full \(simulated\)/);
  } finally {
    fs.writeFileSync = realWrite;
  }

  assert.equal(exists(home, '.claude/ecc/install-state.json'), false, 'no state for a failed install');
  assert.equal(exists(home, '.claude/ecc/rules/alpha.md'), false, 'partial writes were rolled back');
  assert.equal(exists(home, '.claude/skills/gamma/SKILL.md'), false);
});

test('state records the skips so a later reader knows what was left out', t => {
  const { home } = setup(t);
  const registryRoot = fixtureRegistry();
  t.after(() => removeDir(registryRoot));

  ecc.install({
    registryRoot,
    homeDir: home,
    projectRoot: home,
    target: 'cursor',
    preset: 'everything',
  });

  const state = JSON.parse(readFile(home, '.cursor/ecc/install-state.json'));
  const skipped = state.resolution.skipped.map(entry => entry.bundle).sort();
  assert.deepEqual(skipped, ['hooks-only', 'skills']);
});

test('status lists every target and marks the installed ones', t => {
  const { base } = setup(t);
  ecc.install({ ...base, preset: 'rules' });

  const rows = ecc.status(base);
  const claude = rows.find(row => row.target === 'claude');
  const codex = rows.find(row => row.target === 'codex');

  assert.equal(claude.installed, true);
  assert.ok(claude.files > 0);
  assert.equal(codex.installed, false);
});
