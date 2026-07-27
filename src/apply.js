'use strict';

// Writes happen here, and only here. Two properties matter more than speed:
//
//   - Journaled: every write records what was there before, so a failure halfway
//     through restores the target instead of leaving a half-installed harness.
//   - State last: the state file is written only after the content writes commit,
//     so it is never a record of something that did not happen.

const fs = require('fs');

const fsx = require('./fsx');
const state = require('./state');

function applyPlan({ plan, diff, registry, resolution, request, force = false, now = null }) {
  if (diff.conflict.length > 0 && !force) {
    const detail = diff.conflict.map(entry => `${entry.destination} (${entry.reason})`).join(', ');
    throw new Error(`refusing to overwrite files ecc does not own: ${detail}. Re-run with --force to overwrite.`);
  }

  const journal = [];
  const written = [];

  function recordAndWrite(operation) {
    const absolute = fsx.fromRelative(plan.targetRoot, operation.destination);
    const existed = fsx.exists(absolute);
    journal.push({
      absolute,
      existed,
      previous: existed ? fs.readFileSync(absolute) : null,
    });
    fsx.writeFileAtomic(absolute, operation.contents);
    written.push(operation);
  }

  try {
    for (const operation of [...diff.create, ...diff.update, ...diff.conflict]) {
      recordAndWrite(operation);
    }

    // Files this tool wrote on a previous run that the current selection no longer
    // includes. Anything the user has since edited is left in place.
    const removed = [];
    for (const orphan of diff.orphaned) {
      const absolute = fsx.fromRelative(plan.targetRoot, orphan.path);
      if (!fsx.exists(absolute)) {
        continue;
      }
      if (orphan.hash && fsx.hashFile(absolute) !== orphan.hash && !force) {
        continue;
      }
      journal.push({ absolute, existed: true, previous: fs.readFileSync(absolute), removal: true });
      fsx.removeFileAndEmptyParents(absolute, plan.targetRoot);
      removed.push(orphan.path);
    }

    const files = [...diff.unchanged, ...written].map(operation => ({
      path: operation.destination,
      bundle: operation.bundle,
      source: operation.source,
      entry: 'file',
      hash: operation.hash,
    }));
    files.sort((a, b) => a.path.localeCompare(b.path));

    const nextState = state.createState({
      target: { id: plan.target.id, scope: plan.target.scope, root: plan.targetRoot },
      request: {
        preset: resolution.preset,
        bundles: request.bundles || [],
        include: request.include || [],
        exclude: request.exclude || [],
      },
      resolution: { selected: resolution.selected, skipped: resolution.skipped },
      files,
      registryVersion: registry.version,
      now,
    });

    state.writeState(plan.targetRoot, nextState);

    return {
      created: diff.create.map(operation => operation.destination),
      updated: diff.update.map(operation => operation.destination),
      unchanged: diff.unchanged.map(operation => operation.destination),
      overwritten: diff.conflict.map(operation => operation.destination),
      removed,
      statePath: state.statePathFor(plan.targetRoot),
      state: nextState,
    };
  } catch (error) {
    rollback(journal, plan.targetRoot);
    throw error;
  }
}

function rollback(journal, targetRoot) {
  // Reverse order so directory cleanup sees the deepest paths first.
  for (const entry of journal.reverse()) {
    try {
      if (entry.existed) {
        fsx.writeFileAtomic(entry.absolute, entry.previous);
      } else {
        fsx.removeFileAndEmptyParents(entry.absolute, targetRoot);
      }
    } catch {
      // A rollback failure must not mask the original error; the caller reports that.
    }
  }
}

/** Remove everything the state file claims, then the state file itself. */
function removeInstall({ targetRoot, installedState, force = false }) {
  const removed = [];
  const kept = [];

  for (const file of installedState.files) {
    const absolute = fsx.fromRelative(targetRoot, file.path);
    if (!fsx.exists(absolute)) {
      continue;
    }
    if (file.hash && fsx.hashFile(absolute) !== file.hash && !force) {
      kept.push({ path: file.path, reason: 'edited after install' });
      continue;
    }
    fsx.removeFileAndEmptyParents(absolute, targetRoot);
    removed.push(file.path);
  }

  state.removeState(targetRoot);
  return { removed, kept };
}

module.exports = { applyPlan, removeInstall };
