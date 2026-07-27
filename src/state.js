'use strict';

// The install-state file is the only thing standing between this tool and
// "something wrote to my home directory and I don't know what". It records the
// request, what the request resolved to, and every file written — each with a
// content hash, so a later run can tell a stale file from one the user edited.
//
// One state file per target, stored inside that target's own root: delete the
// project, delete its record.

const path = require('path');
const { execFileSync } = require('child_process');

const fsx = require('./fsx');
const { STATE_SCHEMA_ID, assertValidState } = require('./schema');

const STATE_RELATIVE_PATH = 'ecc/install-state.json';
const PACKAGE_ROOT = path.join(__dirname, '..');

function statePathFor(targetRoot) {
  return path.join(targetRoot, ...STATE_RELATIVE_PATH.split('/'));
}

/** Version + commit of the ECC checkout doing the install, for later diagnosis. */
function describeSource(registryVersion) {
  const pkg = fsx.readJson(path.join(PACKAGE_ROOT, 'package.json'), 'package.json');
  let commit = null;
  try {
    commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
      cwd: PACKAGE_ROOT,
      stdio: ['ignore', 'pipe', 'ignore'],
      encoding: 'utf8',
    }).trim() || null;
  } catch {
    // Installed from a tarball rather than a checkout; version alone will do.
    commit = null;
  }

  return {
    version: pkg.version,
    commit,
    registryVersion,
  };
}

function createState({ target, request, resolution, files, registryVersion, now }) {
  const state = {
    schema: STATE_SCHEMA_ID,
    installedAt: now || new Date().toISOString(),
    verifiedAt: null,
    target: {
      id: target.id,
      scope: target.scope,
      root: target.root,
    },
    request: {
      preset: request.preset || null,
      bundles: [...(request.bundles || [])],
      include: [...(request.include || [])],
      exclude: [...(request.exclude || [])],
    },
    resolution: {
      selected: [...(resolution.selected || [])],
      skipped: (resolution.skipped || []).map(entry => ({
        bundle: entry.bundle,
        reason: entry.reason,
      })),
    },
    source: describeSource(registryVersion),
    files: (files || []).map(file => ({
      path: file.path,
      bundle: file.bundle,
      source: file.source,
      entry: file.entry,
      hash: file.hash,
    })),
  };

  assertValidState(state, 'create');
  return state;
}

function readState(targetRoot) {
  const statePath = statePathFor(targetRoot);
  if (!fsx.exists(statePath)) {
    return null;
  }
  const state = fsx.readJson(statePath, 'install state');
  assertValidState(state, statePath);
  return state;
}

function writeState(targetRoot, state) {
  assertValidState(state, 'write');
  const statePath = statePathFor(targetRoot);
  fsx.writeJson(statePath, state);
  return statePath;
}

function removeState(targetRoot) {
  const statePath = statePathFor(targetRoot);
  if (fsx.exists(statePath)) {
    fsx.removeFileAndEmptyParents(statePath, targetRoot);
    return true;
  }
  return false;
}

function touchVerified(targetRoot, state, now) {
  const updated = { ...state, verifiedAt: now || new Date().toISOString() };
  writeState(targetRoot, updated);
  return updated;
}

module.exports = {
  STATE_RELATIVE_PATH,
  statePathFor,
  describeSource,
  createState,
  readState,
  writeState,
  removeState,
  touchVerified,
};
