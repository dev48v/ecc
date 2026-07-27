'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

let counter = 0;

/** A throwaway directory that is cleaned up by the caller's t.after(). */
function tempDir(label) {
  counter += 1;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `ecc-${label}-${process.pid}-${counter}-`));
  return dir;
}

function removeDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
}

function writeFile(root, relativePath, contents) {
  const absolute = path.join(root, ...relativePath.split('/'));
  fs.mkdirSync(path.dirname(absolute), { recursive: true });
  fs.writeFileSync(absolute, contents);
  return absolute;
}

function readFile(root, relativePath) {
  return fs.readFileSync(path.join(root, ...relativePath.split('/')), 'utf8');
}

function exists(root, relativePath) {
  return fs.existsSync(path.join(root, ...relativePath.split('/')));
}

/**
 * A minimal registry on disk: two rules, one skill, one hook, plus bundles and
 * presets. Used for resolver and planner edge cases that the shipped content
 * deliberately does not contain (cycles, unsupported-only bundles, collisions).
 */
function fixtureRegistry(options = {}) {
  const root = tempDir('registry');

  writeFile(root, 'package.json', JSON.stringify({ name: 'ecc-fixture', version: '9.9.9' }));
  writeFile(root, 'packs/rules/alpha.md', '# alpha rule\n');
  writeFile(root, 'packs/rules/beta.md', '# beta rule\n');
  writeFile(root, 'packs/skills/gamma/SKILL.md', '---\nname: gamma\n---\n\n# gamma skill\n');
  writeFile(root, 'packs/hooks/delta/hook.json', JSON.stringify({ name: 'delta', events: [] }));
  writeFile(root, 'packs/hooks/delta/run.js', '// delta hook\n');

  const bundles = options.bundles || [
    {
      id: 'rules',
      targets: ['claude', 'claude-project', 'cursor'],
      packs: ['rule/alpha', 'rule/beta'],
    },
    {
      id: 'skills',
      targets: ['claude', 'claude-project'],
      packs: ['skill/gamma'],
      dependsOn: ['rules'],
    },
    {
      id: 'hooks-only',
      targets: ['claude', 'claude-project', 'cursor'],
      packs: ['hook/delta'],
    },
  ];

  const presets = options.presets || {
    everything: { description: 'all fixture bundles', bundles: ['rules', 'skills', 'hooks-only'] },
    rules: { description: 'rules only', bundles: ['rules'] },
  };

  writeFile(root, 'presets/bundles.json', JSON.stringify({ version: 1, bundles }, null, 2));
  writeFile(root, 'presets/presets.json', JSON.stringify({ version: 1, presets }, null, 2));

  return root;
}

module.exports = { tempDir, removeDir, writeFile, readFile, exists, fixtureRegistry };
