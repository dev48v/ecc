'use strict';

// Claude Code reads skills, agents, commands and hooks from a .claude directory,
// either in the home directory (applies everywhere) or in a project (applies to
// that repo). Same layout both times, so one placement table serves both.

const { createTarget } = require('./base');

const ACCEPTS = ['skill', 'agent', 'command', 'rule', 'hook', 'mcp'];

const LAYOUT = {
  skill: 'skills/<name>/',
  agent: 'agents/<name>.md',
  command: 'commands/<name>.md',
  rule: 'ecc/rules/<name>.md',
  hook: 'ecc/hooks/<name>/',
  mcp: 'ecc/mcp/<name>.json',
};

function place(pack) {
  switch (pack.kind) {
    case 'skill':
      return `skills/${pack.name}`;
    case 'agent':
      return `agents/${pack.name}.md`;
    case 'command':
      return `commands/${pack.name}.md`;
    // Rules and MCP definitions are namespaced: this tool owns ecc/, and never
    // writes outside it except for the surfaces the harness itself defines.
    case 'rule':
      return `ecc/rules/${pack.name}.md`;
    case 'hook':
      return `ecc/hooks/${pack.name}`;
    case 'mcp':
      return `ecc/mcp/${pack.name}.json`;
    default:
      return null;
  }
}

const claudeHome = createTarget({
  id: 'claude',
  title: 'Claude Code (home)',
  scope: 'home',
  rootSegments: ['.claude'],
  accepts: ACCEPTS,
  layout: LAYOUT,
  place,
});

const claudeProject = createTarget({
  id: 'claude-project',
  title: 'Claude Code (project)',
  scope: 'project',
  rootSegments: ['.claude'],
  accepts: ACCEPTS,
  layout: LAYOUT,
  place,
});

module.exports = { claudeHome, claudeProject };
