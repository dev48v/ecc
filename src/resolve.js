'use strict';

// Turn a request into a set of bundles. Two rules carry all the weight:
//
//   - A bundle the target cannot accept is SKIPPED, with a reason. Users ask for
//     presets that span harnesses; failing the whole install because one bundle
//     does not apply punishes them for the tool's own heterogeneity.
//   - A dependency the user explicitly EXCLUDED is an error. Silently installing
//     something they excluded, or silently dropping something they asked for,
//     are both worse than a clear refusal.

const { getTarget } = require('./targets');

/** `skill/tdd` is shorthand for the synthetic bundle that installs just that pack. */
function normalizeSelector(selector, registry) {
  const value = String(selector || '').trim();
  if (!value) {
    throw new Error('empty selector');
  }
  if (registry.bundlesById.has(value)) {
    return value;
  }
  const asPack = `only:${value}`;
  if (registry.bundlesById.has(asPack)) {
    return asPack;
  }
  throw new Error(`unknown bundle or pack: ${value}`);
}

function resolveRequest(registry, request = {}) {
  const target = getTarget(request.target);
  const presetId = request.preset || null;

  if (presetId && !registry.presets[presetId]) {
    throw new Error(`unknown preset: ${presetId}. Known presets: ${Object.keys(registry.presets).join(', ')}`);
  }

  const requestedIds = [];
  if (presetId) {
    requestedIds.push(...registry.presets[presetId].bundles);
  }
  for (const selector of [...(request.bundles || []), ...(request.include || [])]) {
    requestedIds.push(normalizeSelector(selector, registry));
  }

  const excludedIds = new Set((request.exclude || []).map(selector => normalizeSelector(selector, registry)));
  const requested = [...new Set(requestedIds)].filter(id => !excludedIds.has(id));

  if (requestedIds.length === 0) {
    throw new Error('nothing requested: pass a preset, a bundle, or a pack');
  }
  if (requested.length === 0) {
    throw new Error('every requested bundle was also excluded');
  }

  const selected = new Set();
  const skipped = new Map();
  const visiting = new Set();

  function unsupportedPackKinds(bundle) {
    const kinds = bundle.packIds
      .map(packId => registry.packsById.get(packId))
      .filter(pack => pack && !target.supports(pack))
      .map(pack => pack.kind);
    return [...new Set(kinds)];
  }

  /** @returns {boolean} true when the bundle (and its dependencies) are installable here. */
  function walk(bundleId, requiredBy) {
    const bundle = registry.bundlesById.get(bundleId);
    if (!bundle) {
      throw new Error(`unknown bundle: ${bundleId}`);
    }

    if (excludedIds.has(bundleId)) {
      if (requiredBy) {
        throw new Error(`${requiredBy} depends on ${bundleId}, which you excluded`);
      }
      return false;
    }

    if (selected.has(bundleId)) {
      return true;
    }

    if (!bundle.targets.includes(target.id)) {
      skipped.set(bundleId, `not available for ${target.id}`);
      return false;
    }

    const unsupportedKinds = unsupportedPackKinds(bundle);
    if (unsupportedKinds.length > 0 && unsupportedKinds.length === new Set(bundle.packIds.map(id => registry.packsById.get(id).kind)).size) {
      skipped.set(bundleId, `${target.id} has no surface for ${unsupportedKinds.join(', ')} packs`);
      return false;
    }

    if (visiting.has(bundleId)) {
      throw new Error(`circular bundle dependency at ${bundleId}`);
    }

    visiting.add(bundleId);
    for (const dependencyId of bundle.dependsOn) {
      if (!walk(dependencyId, bundleId)) {
        visiting.delete(bundleId);
        skipped.set(bundleId, `dependency ${dependencyId} is unavailable for ${target.id}`);
        return false;
      }
    }
    visiting.delete(bundleId);

    selected.add(bundleId);
    return true;
  }

  const droppedRequests = [];
  for (const bundleId of requested) {
    if (!walk(bundleId, null)) {
      droppedRequests.push(bundleId);
    }
  }

  if (selected.size === 0) {
    throw new Error(`nothing in this request applies to ${target.id}: ${[...skipped.entries()].map(([id, reason]) => `${id} (${reason})`).join(', ')}`);
  }

  // Registry order keeps output stable across runs regardless of request order.
  const selectedInOrder = registry.bundles.filter(bundle => selected.has(bundle.id)).map(bundle => bundle.id);

  return {
    target,
    preset: presetId,
    requested,
    selected: selectedInOrder,
    skipped: [...skipped.entries()].map(([bundle, reason]) => ({ bundle, reason })),
    excluded: [...excludedIds],
    // Requested by name yet not installable: the caller should say this out loud.
    droppedRequests,
  };
}

module.exports = { resolveRequest, normalizeSelector };
