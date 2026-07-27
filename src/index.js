'use strict';

// Programmatic API. The CLI is a thin formatter over these functions, which keeps
// `ecc install` and an embedding tool on exactly the same behaviour.

const os = require('os');

const apply = require('./apply');
const planner = require('./plan');
const state = require('./state');
const targets = require('./targets');
const verifier = require('./verify');
const { loadRegistry } = require('./registry');
const { resolveRequest } = require('./resolve');

function buildContext(options = {}) {
  return {
    homeDir: options.homeDir || os.homedir(),
    projectRoot: options.projectRoot || process.cwd(),
  };
}

function prepare(options) {
  const registry = loadRegistry({ root: options.registryRoot });
  const request = {
    target: options.target,
    preset: options.preset || null,
    bundles: options.bundles || [],
    include: options.include || [],
    exclude: options.exclude || [],
  };
  const resolution = resolveRequest(registry, request);
  const context = buildContext(options);
  const plan = planner.buildPlan(registry, resolution, context);
  const previousState = state.readState(plan.targetRoot);
  const diff = planner.diffPlan(plan, previousState);

  return { registry, request, resolution, context, plan, previousState, diff };
}

function planInstall(options) {
  const prepared = prepare(options);
  return {
    target: prepared.plan.target.id,
    targetRoot: prepared.plan.targetRoot,
    preset: prepared.resolution.preset,
    selected: prepared.resolution.selected,
    skipped: prepared.resolution.skipped,
    droppedRequests: prepared.resolution.droppedRequests,
    create: prepared.diff.create.map(operation => operation.destination),
    update: prepared.diff.update.map(operation => operation.destination),
    unchanged: prepared.diff.unchanged.map(operation => operation.destination),
    conflict: prepared.diff.conflict.map(operation => ({
      path: operation.destination,
      reason: operation.reason,
    })),
    orphaned: prepared.diff.orphaned.map(file => file.path),
    fileCount: prepared.plan.fileCount,
  };
}

function install(options) {
  const prepared = prepare(options);
  const result = apply.applyPlan({
    plan: prepared.plan,
    diff: prepared.diff,
    registry: prepared.registry,
    resolution: prepared.resolution,
    request: prepared.request,
    force: Boolean(options.force),
    now: options.now || null,
  });

  return {
    target: prepared.plan.target.id,
    targetRoot: prepared.plan.targetRoot,
    preset: prepared.resolution.preset,
    selected: prepared.resolution.selected,
    skipped: prepared.resolution.skipped,
    droppedRequests: prepared.resolution.droppedRequests,
    ...result,
  };
}

function verify(options) {
  const context = buildContext(options);
  const target = targets.getTarget(options.target);
  const targetRoot = target.resolveRoot(context);
  const installedState = state.readState(targetRoot);

  if (!installedState) {
    return { target: target.id, targetRoot, installed: false };
  }

  // Re-plan from the recorded request so "stale" means "the packs moved on".
  let plan = null;
  try {
    const registry = loadRegistry({ root: options.registryRoot });
    const resolution = resolveRequest(registry, {
      target: target.id,
      preset: installedState.request.preset,
      bundles: installedState.request.bundles,
      include: installedState.request.include,
      exclude: installedState.request.exclude,
    });
    plan = planner.buildPlan(registry, resolution, context);
  } catch {
    // A registry that can no longer satisfy the old request still lets us report
    // missing and hand-edited files, which is the more urgent half of verify.
    plan = null;
  }

  const report = verifier.verifyInstall({ targetRoot, installedState, plan });
  return { target: target.id, targetRoot, installed: true, state: installedState, ...report };
}

function repair(options) {
  const context = buildContext(options);
  const target = targets.getTarget(options.target);
  const targetRoot = target.resolveRoot(context);
  const installedState = state.readState(targetRoot);

  if (!installedState) {
    throw new Error(`nothing installed for ${target.id} at ${targetRoot}`);
  }

  return install({
    ...options,
    preset: installedState.request.preset,
    bundles: installedState.request.bundles,
    include: installedState.request.include,
    exclude: installedState.request.exclude,
  });
}

function remove(options) {
  const context = buildContext(options);
  const target = targets.getTarget(options.target);
  const targetRoot = target.resolveRoot(context);
  const installedState = state.readState(targetRoot);

  if (!installedState) {
    return { target: target.id, targetRoot, installed: false, removed: [], kept: [] };
  }

  const result = apply.removeInstall({
    targetRoot,
    installedState,
    force: Boolean(options.force),
  });

  return { target: target.id, targetRoot, installed: true, ...result };
}

function catalog(options = {}) {
  const registry = loadRegistry({ root: options.registryRoot });
  return {
    version: registry.version,
    targets: targets.listTargets().map(target => ({
      id: target.id,
      title: target.title,
      scope: target.scope,
      accepts: target.accepts,
      layout: target.layout,
    })),
    presets: Object.values(registry.presets).map(preset => ({
      id: preset.id,
      description: preset.description,
      bundles: preset.bundles,
    })),
    bundles: registry.bundles
      .filter(bundle => !bundle.synthetic || options.includeSynthetic)
      .map(bundle => ({
        id: bundle.id,
        title: bundle.title,
        description: bundle.description,
        targets: bundle.targets,
        dependsOn: bundle.dependsOn,
        packs: bundle.packIds,
        weight: bundle.weight,
        stability: bundle.stability,
        synthetic: bundle.synthetic,
      })),
    packs: registry.packs.map(pack => ({
      id: pack.id,
      kind: pack.kind,
      files: pack.files.length,
    })),
  };
}

function status(options = {}) {
  const context = buildContext(options);
  return targets.listTargets().map(target => {
    let targetRoot = null;
    try {
      targetRoot = target.resolveRoot(context);
    } catch {
      return { target: target.id, scope: target.scope, installed: false, targetRoot: null };
    }
    const installedState = state.readState(targetRoot);
    return {
      target: target.id,
      scope: target.scope,
      targetRoot,
      installed: Boolean(installedState),
      installedAt: installedState ? installedState.installedAt : null,
      bundles: installedState ? installedState.resolution.selected.length : 0,
      files: installedState ? installedState.files.length : 0,
    };
  });
}

module.exports = {
  buildContext,
  planInstall,
  install,
  verify,
  repair,
  remove,
  catalog,
  status,
  loadRegistry,
  resolveRequest,
  targets,
  state,
};
