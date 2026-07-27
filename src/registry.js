'use strict';

// The registry is the read-only view of "what exists": packs discovered on disk,
// bundles and presets declared as data. Adding a pack is a content change, never
// a code change — the only hand-written grouping is which bundles a preset holds,
// because that is a genuine human judgement about context budget.

const fs = require('fs');
const path = require('path');

const fsx = require('./fsx');

const PACKAGE_ROOT = path.join(__dirname, '..');

// A pack kind describes where its content lives and how a harness should treat it.
const PACK_KINDS = Object.freeze({
  skill: { dir: 'skills', layout: 'directory', entry: 'SKILL.md' },
  agent: { dir: 'agents', layout: 'file', entry: null },
  command: { dir: 'commands', layout: 'file', entry: null },
  rule: { dir: 'rules', layout: 'file', entry: null },
  hook: { dir: 'hooks', layout: 'directory', entry: 'hook.json' },
  mcp: { dir: 'mcp', layout: 'file', entry: null },
});

const WEIGHTS = Object.freeze(['light', 'medium', 'heavy']);
const STABILITIES = Object.freeze(['stable', 'preview']);

function packKindFromDir(dirName) {
  const found = Object.entries(PACK_KINDS).find(([, spec]) => spec.dir === dirName);
  return found ? found[0] : null;
}

function discoverPacks(root) {
  const packs = [];

  for (const [kind, spec] of Object.entries(PACK_KINDS)) {
    const kindRoot = path.join(root, 'packs', spec.dir);
    if (!fsx.isDirectory(kindRoot)) {
      continue;
    }

    for (const entry of fs.readdirSync(kindRoot, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (spec.layout === 'directory') {
        if (!entry.isDirectory()) {
          continue;
        }
        const packRoot = path.join(kindRoot, entry.name);
        const files = fsx.walkFiles(packRoot);
        if (spec.entry && !files.includes(spec.entry)) {
          throw new Error(`pack ${kind}/${entry.name} is missing its ${spec.entry}`);
        }
        packs.push({
          id: `${kind}/${entry.name}`,
          kind,
          name: entry.name,
          layout: 'directory',
          sourcePath: fsx.toPosix(path.relative(root, packRoot)),
          files,
        });
        continue;
      }

      if (!entry.isFile() || !entry.name.endsWith('.md') && !entry.name.endsWith('.json')) {
        continue;
      }
      const name = entry.name.replace(/\.(md|json)$/, '');
      packs.push({
        id: `${kind}/${name}`,
        kind,
        name,
        layout: 'file',
        sourcePath: fsx.toPosix(path.relative(root, path.join(kindRoot, entry.name))),
        files: [entry.name],
      });
    }
  }

  return packs;
}

function expandPackSelector(selector, packs) {
  const normalized = String(selector || '').trim();
  if (!normalized) {
    throw new Error('a bundle pack selector must not be empty');
  }

  if (normalized.endsWith('/*')) {
    const dirName = normalized.slice(0, -2);
    const kind = packKindFromDir(dirName) || (PACK_KINDS[dirName] ? dirName : null);
    if (!kind) {
      throw new Error(`unknown pack kind in selector: ${normalized}`);
    }
    const matched = packs.filter(pack => pack.kind === kind);
    if (matched.length === 0) {
      throw new Error(`selector ${normalized} matches no packs`);
    }
    return matched.map(pack => pack.id);
  }

  const found = packs.find(pack => pack.id === normalized);
  if (!found) {
    throw new Error(`unknown pack: ${normalized}`);
  }
  return [found.id];
}

function readBundles(root, packs, supportedTargets) {
  const file = path.join(root, 'presets', 'bundles.json');
  const data = fsx.readJson(file, 'presets/bundles.json');
  const declared = Array.isArray(data.bundles) ? data.bundles : [];
  const bundles = [];

  for (const raw of declared) {
    if (!raw.id) {
      throw new Error('every bundle needs an id');
    }
    const targets = Array.isArray(raw.targets) ? raw.targets : [];
    const unknownTargets = targets.filter(target => !supportedTargets.includes(target));
    if (targets.length === 0) {
      throw new Error(`bundle ${raw.id} lists no targets`);
    }
    if (unknownTargets.length > 0) {
      throw new Error(`bundle ${raw.id} lists unknown targets: ${unknownTargets.join(', ')}`);
    }
    if (raw.weight && !WEIGHTS.includes(raw.weight)) {
      throw new Error(`bundle ${raw.id} has unknown weight ${raw.weight}`);
    }
    if (raw.stability && !STABILITIES.includes(raw.stability)) {
      throw new Error(`bundle ${raw.id} has unknown stability ${raw.stability}`);
    }

    const packIds = [...new Set((raw.packs || []).flatMap(selector => expandPackSelector(selector, packs)))];
    if (packIds.length === 0) {
      throw new Error(`bundle ${raw.id} resolves to no packs`);
    }

    bundles.push({
      id: raw.id,
      title: raw.title || raw.id,
      description: raw.description || '',
      targets,
      dependsOn: [...new Set(raw.dependsOn || [])],
      packIds,
      default: Boolean(raw.default),
      weight: raw.weight || 'light',
      stability: raw.stability || 'stable',
      synthetic: false,
    });
  }

  return { version: data.version || 1, bundles };
}

/**
 * One synthetic bundle per pack, so any single pack is installable without a
 * human registering it in three places. Derived, never hand-written.
 */
function syntheticBundles(packs, declaredIds, supportedTargets) {
  return packs
    .map(pack => ({
      id: `only:${pack.id}`,
      title: `Only ${pack.id}`,
      description: `Install just the ${pack.id} pack.`,
      targets: supportedTargets.slice(),
      dependsOn: [],
      packIds: [pack.id],
      default: false,
      weight: 'light',
      stability: 'stable',
      synthetic: true,
    }))
    .filter(bundle => !declaredIds.has(bundle.id));
}

function readPresets(root, bundlesById) {
  const file = path.join(root, 'presets', 'presets.json');
  const data = fsx.readJson(file, 'presets/presets.json');
  const raw = data.presets && typeof data.presets === 'object' ? data.presets : {};
  const presets = {};

  for (const [id, value] of Object.entries(raw)) {
    const bundles = Array.isArray(value.bundles) ? value.bundles : [];
    if (bundles.length === 0) {
      throw new Error(`preset ${id} lists no bundles`);
    }
    const unknown = bundles.filter(bundleId => !bundlesById.has(bundleId));
    if (unknown.length > 0) {
      throw new Error(`preset ${id} references unknown bundles: ${unknown.join(', ')}`);
    }
    presets[id] = {
      id,
      description: value.description || '',
      bundles: [...new Set(bundles)],
    };
  }

  return { version: data.version || 1, presets };
}

function loadRegistry(options = {}) {
  const root = options.root || PACKAGE_ROOT;
  const supportedTargets = options.supportedTargets || require('./targets').listTargetIds();

  const packs = discoverPacks(root);
  const { version: bundlesVersion, bundles: declaredBundles } = readBundles(root, packs, supportedTargets);
  const declaredIds = new Set(declaredBundles.map(bundle => bundle.id));
  const bundles = [...declaredBundles, ...syntheticBundles(packs, declaredIds, supportedTargets)];
  const bundlesById = new Map(bundles.map(bundle => [bundle.id, bundle]));

  for (const bundle of declaredBundles) {
    const unknown = bundle.dependsOn.filter(dependency => !bundlesById.has(dependency));
    if (unknown.length > 0) {
      throw new Error(`bundle ${bundle.id} depends on unknown bundles: ${unknown.join(', ')}`);
    }
  }

  const { version: presetsVersion, presets } = readPresets(root, bundlesById);

  return {
    root,
    version: Math.max(bundlesVersion, presetsVersion),
    supportedTargets,
    packs,
    packsById: new Map(packs.map(pack => [pack.id, pack])),
    bundles,
    bundlesById,
    presets,
  };
}

module.exports = {
  PACKAGE_ROOT,
  PACK_KINDS,
  WEIGHTS,
  STABILITIES,
  packKindFromDir,
  discoverPacks,
  loadRegistry,
};
