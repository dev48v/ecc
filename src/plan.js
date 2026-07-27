'use strict';

// A plan is the full list of writes an install would perform, with the exact bytes
// already resolved (transforms applied) and hashed. `--dry-run` prints this; apply
// executes this. One code path, so the preview cannot lie.

const fs = require('fs');
const path = require('path');

const fsx = require('./fsx');
const state = require('./state');

function buildPlan(registry, resolution, context) {
  const target = resolution.target;
  const targetRoot = target.resolveRoot(context);

  const blocking = target.validate(context).filter(issue => issue.severity === 'error');
  if (blocking.length > 0) {
    throw new Error(`cannot install to ${target.id}: ${blocking.map(issue => issue.message).join('; ')}`);
  }

  const operations = [];
  const claimedBy = new Map();
  const collisions = [];

  for (const bundleId of resolution.selected) {
    const bundle = registry.bundlesById.get(bundleId);

    for (const packId of bundle.packIds) {
      const pack = registry.packsById.get(packId);
      if (!pack) {
        throw new Error(`bundle ${bundleId} references unknown pack ${packId}`);
      }

      for (const operation of target.planPack(pack, bundleId)) {
        const absoluteSource = path.join(registry.root, ...operation.source.split('/'));
        const raw = fs.readFileSync(absoluteSource);
        const contents = operation.transform ? operation.transform(pack, raw) : raw;

        const previous = claimedBy.get(operation.destination);
        if (previous) {
          // Same bytes from two bundles is harmless de-duplication; different bytes
          // is an authoring bug that must not be resolved by write order.
          if (previous.hash !== fsx.hashBuffer(contents)) {
            collisions.push({
              destination: operation.destination,
              between: [previous.bundle, bundleId],
            });
          }
          continue;
        }

        const record = {
          bundle: bundleId,
          pack: pack.id,
          source: operation.source,
          destination: operation.destination,
          entry: 'file',
          hash: fsx.hashBuffer(contents),
          contents,
        };
        claimedBy.set(operation.destination, record);
        operations.push(record);
      }
    }
  }

  if (collisions.length > 0) {
    const detail = collisions
      .map(collision => `${collision.destination} (${collision.between.join(' vs ')})`)
      .join(', ');
    throw new Error(`two bundles write different content to the same path: ${detail}`);
  }

  operations.sort((a, b) => a.destination.localeCompare(b.destination));

  return {
    target,
    targetRoot,
    statePath: state.statePathFor(targetRoot),
    operations,
    fileCount: operations.length,
    bundleCount: resolution.selected.length,
  };
}

/**
 * Compare a plan against what is already on disk. This is what makes a second
 * install a no-op, and what tells the user when they are about to clobber
 * something they edited by hand.
 */
function diffPlan(plan, previousState) {
  const recorded = new Map(
    (previousState ? previousState.files : []).map(file => [file.path, file])
  );

  const create = [];
  const update = [];
  const unchanged = [];
  const conflict = [];

  for (const operation of plan.operations) {
    const absolute = fsx.fromRelative(plan.targetRoot, operation.destination);
    const known = recorded.get(operation.destination);

    if (!fsx.exists(absolute)) {
      create.push(operation);
      continue;
    }

    const onDiskHash = fsx.hashFile(absolute);
    if (onDiskHash === operation.hash) {
      unchanged.push(operation);
      continue;
    }

    // Present, different, and not something we wrote: leave it alone unless forced.
    if (!known || known.hash !== onDiskHash) {
      conflict.push({ ...operation, onDiskHash, reason: known ? 'edited after install' : 'not written by ecc' });
      continue;
    }

    update.push(operation);
  }

  const planned = new Set(plan.operations.map(operation => operation.destination));
  const orphaned = [...recorded.values()].filter(file => !planned.has(file.path));

  return { create, update, unchanged, conflict, orphaned };
}

module.exports = { buildPlan, diffPlan };
