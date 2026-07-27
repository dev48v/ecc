'use strict';

// Filesystem helpers shared by the planner, the applier and the verifier.
// Everything that touches paths goes through here so the "relative, POSIX,
// inside the root" rules are enforced in exactly one place.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

function toPosix(value) {
  return String(value).split(path.sep).join('/').replace(/\/+/g, '/');
}

function toRelative(root, absolute) {
  const relative = path.relative(root, absolute);
  if (relative === '' || relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error(`path escapes target root: ${absolute}`);
  }
  return toPosix(relative);
}

function fromRelative(root, relative) {
  const absolute = path.resolve(root, relative);
  // Re-derive the relative form to reject traversal smuggled into state files.
  toRelative(root, absolute);
  return absolute;
}

function isInside(root, candidate) {
  const relative = path.relative(root, candidate);
  return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative);
}

function exists(target) {
  return fs.existsSync(target);
}

function isDirectory(target) {
  try {
    return fs.statSync(target).isDirectory();
  } catch {
    return false;
  }
}

function hashBuffer(buffer) {
  return `sha256:${crypto.createHash('sha256').update(buffer).digest('hex')}`;
}

function hashFile(target) {
  return hashBuffer(fs.readFileSync(target));
}

/** Every file under `root`, as POSIX paths relative to it, sorted. */
function walkFiles(root) {
  if (!isDirectory(root)) {
    return [];
  }

  const found = [];
  const stack = [root];
  while (stack.length > 0) {
    const current = stack.pop();
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const absolute = path.join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(absolute);
      } else if (entry.isFile()) {
        found.push(toRelative(root, absolute));
      }
    }
  }

  return found.sort();
}

function ensureDir(target) {
  fs.mkdirSync(target, { recursive: true });
}

function writeFileAtomic(target, contents) {
  ensureDir(path.dirname(target));
  const staging = `${target}.ecc-tmp-${process.pid}`;
  fs.writeFileSync(staging, contents);
  fs.renameSync(staging, target);
}

function readJson(target, label) {
  try {
    return JSON.parse(fs.readFileSync(target, 'utf8'));
  } catch (error) {
    throw new Error(`failed to read ${label || target}: ${error.message}`);
  }
}

function writeJson(target, value) {
  writeFileAtomic(target, `${JSON.stringify(value, null, 2)}\n`);
}

/** Remove a file, then any directories left empty above it, stopping at `stopAt`. */
function removeFileAndEmptyParents(target, stopAt) {
  if (exists(target)) {
    fs.rmSync(target, { force: true });
  }

  let parent = path.dirname(target);
  while (isInside(stopAt, parent)) {
    let remaining;
    try {
      remaining = fs.readdirSync(parent);
    } catch {
      return;
    }
    if (remaining.length > 0) {
      return;
    }
    fs.rmdirSync(parent);
    parent = path.dirname(parent);
  }
}

module.exports = {
  toPosix,
  toRelative,
  fromRelative,
  isInside,
  exists,
  isDirectory,
  hashBuffer,
  hashFile,
  walkFiles,
  ensureDir,
  writeFileAtomic,
  readJson,
  writeJson,
  removeFileAndEmptyParents,
};
