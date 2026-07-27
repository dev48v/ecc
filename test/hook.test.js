'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const test = require('node:test');

const guard = require('../packs/hooks/guard-destructive-bash/guard');

const GUARD = path.join(__dirname, '..', 'packs', 'hooks', 'guard-destructive-bash', 'guard.js');

function runGuard(payload) {
  try {
    execFileSync(process.execPath, [GUARD], { input: payload, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
    return { code: 0, stderr: '' };
  } catch (error) {
    return { code: error.status, stderr: error.stderr || '' };
  }
}

test('irreversible commands are blocked, in any flag order', () => {
  const blocked = [
    'rm -rf /tmp/whatever',
    'rm -fr build',
    'rm --recursive --force node_modules',
    'git reset --hard origin/main',
    'git push --force origin main',
    'git push -f',
    'git clean -fd',
    'dd if=/dev/zero of=/dev/sda',
    'mkfs.ext4 /dev/sdb1',
    'chmod -R 777 /var/www',
    'pkill -9 node',
    'killall chrome',
  ];

  for (const command of blocked) {
    assert.ok(guard.inspect(command), `expected to block: ${command}`);
  }
});

test('ordinary and reversible commands pass', () => {
  const allowed = [
    'rm build/output.txt',
    'rm -r build',
    'git reset HEAD~1',
    'git push origin feature/x',
    'git push --force-with-lease origin feature/x',
    'git clean -n',
    'npm test',
    'node --test test/',
    'chmod 644 config.json',
    'kill 12345',
    '',
  ];

  for (const command of allowed) {
    assert.equal(guard.inspect(command), null, `expected to allow: ${command}`);
  }
});

test('the command is read from either payload shape', () => {
  assert.equal(guard.extractCommand('{"command":"rm -rf x"}'), 'rm -rf x');
  assert.equal(guard.extractCommand('{"tool_input":{"command":"rm -rf y"}}'), 'rm -rf y');
  assert.equal(guard.extractCommand('{"toolInput":{"command":"rm -rf z"}}'), 'rm -rf z');
  assert.equal(guard.extractCommand('rm -rf raw'), 'rm -rf raw');
  assert.equal(guard.extractCommand(''), '');
});

test('running the hook blocks with exit 2 and explains the alternative', () => {
  const blocked = runGuard(JSON.stringify({ tool_input: { command: 'git push --force origin main' } }));
  assert.equal(blocked.code, 2);
  assert.match(blocked.stderr, /blocked \(git-force-push\)/);
  assert.match(blocked.stderr, /--force-with-lease/);

  const allowed = runGuard(JSON.stringify({ tool_input: { command: 'npm test' } }));
  assert.equal(allowed.code, 0);
  assert.equal(allowed.stderr, '');
});

test('every danger entry carries a reason and an alternative', () => {
  for (const danger of guard.DANGERS) {
    assert.ok(danger.id && danger.why && danger.instead, `incomplete rule: ${danger.id}`);
    assert.ok(danger.pattern instanceof RegExp);
  }
});
