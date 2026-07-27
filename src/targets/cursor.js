'use strict';

// Cursor's surface is rule files with a .mdc extension and its own frontmatter
// keys. Rules written for any harness are plain markdown, so this adapter renames
// and tops up the frontmatter rather than asking pack authors to care.

const { createTarget, ensureFrontmatter } = require('./base');

function place(pack) {
  switch (pack.kind) {
    case 'rule':
      return `rules/${pack.name}.mdc`;
    case 'command':
      return `commands/${pack.name}.md`;
    default:
      return null;
  }
}

function rename(pack, fileName) {
  if (pack.kind === 'rule') {
    return fileName.replace(/\.md$/, '.mdc');
  }
  return null;
}

function transform(pack, contents) {
  if (pack.kind !== 'rule') {
    return contents;
  }
  // alwaysApply defaults to false: a rule pack should be opt-in per request,
  // not silently prepended to every prompt in the editor.
  return ensureFrontmatter(contents, {
    description: pack.name.replace(/-/g, ' '),
    alwaysApply: 'false',
  });
}

const cursorProject = createTarget({
  id: 'cursor',
  title: 'Cursor (project)',
  scope: 'project',
  rootSegments: ['.cursor'],
  accepts: ['rule', 'command'],
  layout: { rule: 'rules/<name>.mdc', command: 'commands/<name>.md' },
  place,
  rename,
  transform,
});

module.exports = { cursorProject };
