'use strict';

const { claudeHome, claudeProject } = require('./claude');
const { codexHome } = require('./codex');
const { cursorProject } = require('./cursor');
const { opencodeProject, geminiProject, zedProject } = require('./misc');

const TARGETS = Object.freeze([
  claudeHome,
  claudeProject,
  codexHome,
  cursorProject,
  opencodeProject,
  geminiProject,
  zedProject,
]);

function listTargets() {
  return TARGETS.slice();
}

function listTargetIds() {
  return TARGETS.map(target => target.id);
}

function getTarget(id) {
  const found = TARGETS.find(target => target.id === id);
  if (!found) {
    throw new Error(`unknown target: ${id}. Known targets: ${listTargetIds().join(', ')}`);
  }
  return found;
}

module.exports = { listTargets, listTargetIds, getTarget };
