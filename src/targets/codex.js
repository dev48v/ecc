'use strict';

// Codex-style harnesses read one instruction file plus a config directory. They
// have no agent or hook surface, so those pack kinds are simply not accepted —
// the resolver reports them as skipped rather than failing the install.

const { createTarget } = require('./base');

const LAYOUT = {
  skill: 'ecc/skills/<name>/',
  command: 'prompts/<name>.md',
  rule: 'ecc/rules/<name>.md',
  mcp: 'ecc/mcp/<name>.json',
};

function place(pack) {
  switch (pack.kind) {
    case 'skill':
      return `ecc/skills/${pack.name}`;
    case 'command':
      return `prompts/${pack.name}.md`;
    case 'rule':
      return `ecc/rules/${pack.name}.md`;
    case 'mcp':
      return `ecc/mcp/${pack.name}.json`;
    default:
      return null;
  }
}

const codexHome = createTarget({
  id: 'codex',
  title: 'Codex (home)',
  scope: 'home',
  rootSegments: ['.codex'],
  accepts: ['skill', 'command', 'rule', 'mcp'],
  layout: LAYOUT,
  place,
});

module.exports = { codexHome };
