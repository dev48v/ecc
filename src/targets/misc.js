'use strict';

// Harnesses whose surface is a subset of the same idea: a config directory with
// commands and instruction files. They differ only in directory names, which is
// exactly what the factory is for.

const { createTarget } = require('./base');

const opencodeProject = createTarget({
  id: 'opencode',
  title: 'OpenCode (project)',
  scope: 'project',
  rootSegments: ['.opencode'],
  accepts: ['command', 'agent', 'rule', 'mcp'],
  layout: {
    command: 'command/<name>.md',
    agent: 'agent/<name>.md',
    rule: 'ecc/rules/<name>.md',
    mcp: 'ecc/mcp/<name>.json',
  },
  place(pack) {
    switch (pack.kind) {
      case 'command':
        return `command/${pack.name}.md`;
      case 'agent':
        return `agent/${pack.name}.md`;
      case 'rule':
        return `ecc/rules/${pack.name}.md`;
      case 'mcp':
        return `ecc/mcp/${pack.name}.json`;
      default:
        return null;
    }
  },
});

const geminiProject = createTarget({
  id: 'gemini',
  title: 'Gemini CLI (project)',
  scope: 'project',
  rootSegments: ['.gemini'],
  accepts: ['command', 'rule', 'mcp'],
  layout: {
    command: 'commands/<name>.md',
    rule: 'ecc/rules/<name>.md',
    mcp: 'ecc/mcp/<name>.json',
  },
  place(pack) {
    switch (pack.kind) {
      case 'command':
        return `commands/${pack.name}.md`;
      case 'rule':
        return `ecc/rules/${pack.name}.md`;
      case 'mcp':
        return `ecc/mcp/${pack.name}.json`;
      default:
        return null;
    }
  },
});

const zedProject = createTarget({
  id: 'zed',
  title: 'Zed (project)',
  scope: 'project',
  rootSegments: ['.zed'],
  accepts: ['command', 'rule'],
  layout: { command: 'commands/<name>.md', rule: 'ecc/rules/<name>.md' },
  place(pack) {
    switch (pack.kind) {
      case 'command':
        return `commands/${pack.name}.md`;
      case 'rule':
        return `ecc/rules/${pack.name}.md`;
      default:
        return null;
    }
  },
});

module.exports = { opencodeProject, geminiProject, zedProject };
