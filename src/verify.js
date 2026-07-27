'use strict';

// Drift comes in three flavours and they need different answers:
//
//   missing       — we wrote it, it is gone            -> repair restores it
//   stale         — we wrote it, the pack has changed  -> repair updates it
//   user-modified — we wrote it, a human changed it    -> repair refuses without --force
//
// Collapsing the third into the second is how a tool eats someone's edits.

const fsx = require('./fsx');

function verifyInstall({ targetRoot, installedState, plan = null }) {
  const plannedByPath = new Map(
    (plan ? plan.operations : []).map(operation => [operation.destination, operation])
  );

  const missing = [];
  const stale = [];
  const userModified = [];
  const intact = [];

  for (const file of installedState.files) {
    let absolute;
    try {
      absolute = fsx.fromRelative(targetRoot, file.path);
    } catch (error) {
      userModified.push({ path: file.path, reason: error.message });
      continue;
    }

    if (!fsx.exists(absolute)) {
      missing.push({ path: file.path, bundle: file.bundle });
      continue;
    }

    const onDisk = fsx.hashFile(absolute);
    if (file.hash && onDisk !== file.hash) {
      userModified.push({ path: file.path, bundle: file.bundle, recorded: file.hash, onDisk });
      continue;
    }

    const planned = plannedByPath.get(file.path);
    if (planned && planned.hash !== onDisk) {
      stale.push({ path: file.path, bundle: file.bundle, expected: planned.hash, onDisk });
      continue;
    }

    intact.push(file.path);
  }

  // Files the current selection would install that the state has never recorded:
  // usually a new pack added to a bundle since the last install.
  const recorded = new Set(installedState.files.map(file => file.path));
  const additions = [...plannedByPath.keys()].filter(destination => !recorded.has(destination));

  const clean = missing.length === 0 && stale.length === 0 && userModified.length === 0 && additions.length === 0;

  return { clean, missing, stale, userModified, additions, intact };
}

function summarizeDrift(report) {
  if (report.clean) {
    return `in sync: ${report.intact.length} files`;
  }
  const parts = [];
  if (report.missing.length > 0) {
    parts.push(`${report.missing.length} missing`);
  }
  if (report.stale.length > 0) {
    parts.push(`${report.stale.length} stale`);
  }
  if (report.userModified.length > 0) {
    parts.push(`${report.userModified.length} modified by hand`);
  }
  if (report.additions.length > 0) {
    parts.push(`${report.additions.length} new`);
  }
  return `drift: ${parts.join(', ')}`;
}

module.exports = { verifyInstall, summarizeDrift };
