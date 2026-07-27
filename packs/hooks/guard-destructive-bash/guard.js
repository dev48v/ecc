#!/usr/bin/env node
'use strict';

// Reads a hook payload on stdin, decides whether the command is irreversible, and
// exits non-zero with an explanation if so. Deliberately a real file rather than a
// one-liner embedded in a config string: this needs to be readable, testable and
// debuggable, and quoting a program inside JSON inside a shell is how that is lost.

const DANGERS = [
  {
    id: 'recursive-force-delete',
    // rm -rf, rm -fr, and the long forms.
    pattern: /\brm\s+(-[a-zA-Z]*r[a-zA-Z]*f|-[a-zA-Z]*f[a-zA-Z]*r|--recursive\s+--force|--force\s+--recursive)\b/,
    why: 'recursive force delete cannot be undone',
    instead: 'delete a specific path, or move it aside first',
  },
  {
    id: 'git-hard-reset',
    pattern: /\bgit\s+reset\s+(--hard|--merge)\b/,
    why: 'a hard reset discards uncommitted work with no recovery',
    instead: 'git stash, or commit to a scratch branch first',
  },
  {
    id: 'git-force-push',
    pattern: /\bgit\s+push\b[^\n]*(--force(?!-with-lease)|(^|\s)-f(\s|$))/,
    why: 'a force push rewrites history other people may have pulled',
    instead: 'git push --force-with-lease, after confirming with the branch owner',
  },
  {
    id: 'git-clean-force',
    pattern: /\bgit\s+clean\b[^\n]*-[a-zA-Z]*f/,
    why: 'git clean -f deletes untracked files permanently',
    instead: 'git clean -n first, then delete the specific paths',
  },
  {
    id: 'raw-disk-write',
    pattern: /\b(dd|mkfs(\.\w+)?)\b[^\n]*\bof=\/dev\/|\bmkfs(\.\w+)?\s+\/dev\//,
    why: 'writing to a block device destroys the filesystem on it',
    instead: 'nothing in a coding task needs this — confirm with a human',
  },
  {
    id: 'permission-wipe',
    pattern: /\bchmod\s+(-R\s+)?777\b|\bchown\s+-R\s+[^\s]+\s+\/(\s|$)/,
    why: 'world-writable or root-wide ownership changes are a security regression',
    instead: 'set the narrowest permission the task needs',
  },
  {
    id: 'broad-process-kill',
    pattern: /\b(pkill|killall)\s+(-9\s+)?(node|chrome|chromium|httpd|mysqld|python)\b/,
    why: 'killing every process of a kind takes down the user\'s own work, not just yours',
    instead: 'kill the specific pid you started',
  },
];

function readStdin() {
  const fs = require('fs');
  try {
    return fs.readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}

function extractCommand(payload) {
  if (!payload) {
    return '';
  }
  try {
    const parsed = JSON.parse(payload);
    return (
      parsed.command
      || (parsed.tool_input && parsed.tool_input.command)
      || (parsed.toolInput && parsed.toolInput.command)
      || ''
    );
  } catch {
    // Not JSON: treat the whole payload as the command line.
    return payload;
  }
}

function inspect(command) {
  const normalized = String(command || '').replace(/\s+/g, ' ').trim();
  if (!normalized) {
    return null;
  }
  return DANGERS.find(danger => danger.pattern.test(normalized)) || null;
}

function main() {
  const command = extractCommand(readStdin());
  const finding = inspect(command);

  if (!finding) {
    return 0;
  }

  process.stderr.write(
    `blocked (${finding.id}): ${finding.why}.\n`
    + `command: ${String(command).trim()}\n`
    + `instead: ${finding.instead}\n`
    + 'If this is genuinely intended, ask the operator to run it.\n'
  );
  return 2;
}

module.exports = { inspect, extractCommand, DANGERS };

if (require.main === module) {
  process.exitCode = main();
}
