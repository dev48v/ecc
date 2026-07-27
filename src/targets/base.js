'use strict';

// Everything an adapter shares lives here: root resolution, pack-kind gating,
// and turning a pack into file operations. An adapter is then just a table of
// "where does this kind of pack go in my layout", which is the only part that is
// genuinely per-harness. If an adapter grows past a screen, this factory is
// missing something.

const path = require('path');

const fsx = require('../fsx');

const OWNERSHIP = 'ecc';

function createTarget(spec) {
  if (!spec.id || !spec.scope || !spec.rootSegments) {
    throw new Error('a target needs id, scope and rootSegments');
  }

  const accepts = new Set(spec.accepts || []);

  const target = {
    id: spec.id,
    title: spec.title || spec.id,
    scope: spec.scope,
    accepts: [...accepts],
    /** Human-readable layout summary, used by `ecc catalog`. */
    layout: spec.layout || {},

    resolveRoot(context) {
      const base = spec.scope === 'home' ? context.homeDir : context.projectRoot;
      if (!base) {
        throw new Error(`target ${spec.id} needs a ${spec.scope === 'home' ? 'home directory' : 'project root'}`);
      }
      return path.join(base, ...spec.rootSegments);
    },

    /** Where a pack's content lands, relative to the target root, or null if unsupported. */
    place(pack) {
      if (!accepts.has(pack.kind)) {
        return null;
      }
      const placement = spec.place ? spec.place(pack) : null;
      return placement || null;
    },

    supports(pack) {
      return target.place(pack) !== null;
    },

    /**
     * Operations are (source file -> destination file) pairs plus the metadata the
     * state file needs. Nothing is written here; the planner stays pure so
     * --dry-run and the real install share one code path.
     */
    planPack(pack, bundleId) {
      const placement = target.place(pack);
      if (!placement) {
        return [];
      }

      if (pack.layout === 'file') {
        const rename = spec.rename ? spec.rename(pack, path.posix.basename(pack.sourcePath)) : null;
        const destination = rename
          ? fsx.toPosix(path.posix.join(path.posix.dirname(placement), rename))
          : placement;
        return [{
          bundle: bundleId,
          pack: pack.id,
          source: pack.sourcePath,
          destination,
          entry: 'file',
          ownership: OWNERSHIP,
          transform: spec.transform || null,
        }];
      }

      return pack.files.map(relativeFile => {
        const rename = spec.rename ? spec.rename(pack, relativeFile) : null;
        const destinationFile = rename || relativeFile;
        return {
          bundle: bundleId,
          pack: pack.id,
          source: fsx.toPosix(path.posix.join(pack.sourcePath, relativeFile)),
          destination: fsx.toPosix(path.posix.join(placement, destinationFile)),
          entry: 'file',
          ownership: OWNERSHIP,
          transform: spec.transform || null,
        };
      });
    },

    /**
     * Pre-flight problems worth stopping for: a project-scoped target pointed at
     * something that is not a directory, mostly. Warnings do not block.
     */
    validate(context) {
      const issues = [];
      const base = spec.scope === 'home' ? context.homeDir : context.projectRoot;
      if (!base) {
        issues.push({ severity: 'error', code: 'missing-base', message: `no ${spec.scope} directory provided` });
        return issues;
      }
      if (fsx.exists(base) && !fsx.isDirectory(base)) {
        issues.push({ severity: 'error', code: 'base-not-directory', message: `${base} is not a directory` });
      }
      if (spec.validate) {
        issues.push(...spec.validate(context));
      }
      return issues;
    },
  };

  return target;
}

/** Frontmatter-preserving rewrite helper, used by adapters with their own file format. */
function ensureFrontmatter(contents, fields) {
  const text = contents.toString('utf8');
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  const body = match ? text.slice(match[0].length) : text;
  const existing = new Map();

  if (match) {
    for (const line of match[1].split(/\r?\n/)) {
      const separator = line.indexOf(':');
      if (separator > 0) {
        existing.set(line.slice(0, separator).trim(), line.slice(separator + 1).trim());
      }
    }
  }

  for (const [key, value] of Object.entries(fields)) {
    if (!existing.has(key)) {
      existing.set(key, value);
    }
  }

  const frontmatter = [...existing.entries()].map(([key, value]) => `${key}: ${value}`).join('\n');
  return Buffer.from(`---\n${frontmatter}\n---\n${body}`, 'utf8');
}

module.exports = { createTarget, ensureFrontmatter, OWNERSHIP };
