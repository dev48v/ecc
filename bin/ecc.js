#!/usr/bin/env node
'use strict';

// Formatting only. Every command delegates to src/index.js so the CLI and the
// programmatic API cannot drift apart. --json on everything, because a tool that
// runs inside an agent will be parsed more often than it is read.

const ecc = require('../src');

const USAGE = `ecc — install agent packs into any coding-agent harness

Usage
  ecc install <target> [options]     write packs into a harness
  ecc plan <target> [options]        show what install would do, write nothing
  ecc verify <target>                compare disk against the recorded install
  ecc repair <target> [--force]      restore missing or stale files
  ecc remove <target> [--force]      undo an install
  ecc catalog [--all]                list targets, presets, bundles, packs
  ecc status                         show every target and whether it is installed

Options
  --preset <id>        start from a named preset
  --bundle <id>        add a bundle (repeatable; accepts pack ids like skill/tdd)
  --exclude <id>       drop a bundle or pack (repeatable)
  --project <path>     project root for project-scoped targets (default: cwd)
  --home <path>        home directory for home-scoped targets (default: os home)
  --force              overwrite or delete files ecc does not own
  --json               machine-readable output
  -h, --help           this text

Examples
  ecc plan claude --preset standard
  ecc install claude-project --preset minimal --bundle skill/verification-loop
  ecc verify claude && ecc repair claude
`;

const REPEATABLE = new Set(['bundle', 'exclude']);
const VALUED = new Set(['preset', 'bundle', 'exclude', 'project', 'home']);

function parseArgs(argv) {
  const options = { bundles: [], exclude: [] };
  const positional = [];

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];

    if (token === '-h' || token === '--help') {
      options.help = true;
      continue;
    }
    if (token === '--json') {
      options.json = true;
      continue;
    }
    if (token === '--force') {
      options.force = true;
      continue;
    }
    if (token === '--all') {
      options.includeSynthetic = true;
      continue;
    }
    if (token.startsWith('--')) {
      const [flag, inlineValue] = token.slice(2).split('=');
      if (!VALUED.has(flag)) {
        throw new Error(`unknown option: --${flag}`);
      }
      const value = inlineValue !== undefined ? inlineValue : argv[++index];
      if (value === undefined) {
        throw new Error(`--${flag} needs a value`);
      }
      if (REPEATABLE.has(flag)) {
        (flag === 'bundle' ? options.bundles : options.exclude).push(value);
      } else if (flag === 'project') {
        options.projectRoot = value;
      } else if (flag === 'home') {
        options.homeDir = value;
      } else {
        options[flag] = value;
      }
      continue;
    }

    positional.push(token);
  }

  return { options, positional };
}

function requireTarget(positional) {
  const target = positional[1];
  if (!target) {
    throw new Error(`this command needs a target. Known targets: ${ecc.targets.listTargetIds().join(', ')}`);
  }
  return target;
}

function list(label, values) {
  if (!values || values.length === 0) {
    return;
  }
  console.log(`\n${label} (${values.length})`);
  for (const value of values) {
    console.log(`  ${typeof value === 'string' ? value : JSON.stringify(value)}`);
  }
}

function printPlan(result) {
  console.log(`target      ${result.target}`);
  console.log(`root        ${result.targetRoot}`);
  console.log(`preset      ${result.preset || '(none)'}`);
  console.log(`bundles     ${result.selected.length} selected, ${result.skipped.length} skipped`);
  console.log(`files       ${result.create.length} new, ${result.update.length} updated, ${result.unchanged.length} unchanged`);
  list('create', result.create);
  list('update', result.update);
  list('conflict — needs --force', result.conflict.map(entry => `${entry.path} (${entry.reason})`));
  list('no longer selected', result.orphaned);
  list('skipped', result.skipped.map(entry => `${entry.bundle}: ${entry.reason}`));
  if (result.droppedRequests.length > 0) {
    console.log(`\nyou asked for these and they do not apply here: ${result.droppedRequests.join(', ')}`);
  }
}

function printInstall(result) {
  console.log(`installed ${result.selected.length} bundles into ${result.targetRoot}`);
  console.log(`created ${result.created.length}, updated ${result.updated.length}, unchanged ${result.unchanged.length}, removed ${result.removed.length}`);
  list('created', result.created);
  list('updated', result.updated);
  list('overwritten with --force', result.overwritten);
  list('removed', result.removed);
  list('skipped', result.skipped.map(entry => `${entry.bundle}: ${entry.reason}`));
  console.log(`\nstate ${result.statePath}`);
}

function printVerify(result) {
  if (!result.installed) {
    console.log(`${result.target}: nothing installed at ${result.targetRoot}`);
    return;
  }
  console.log(`${result.target}: ${require('../src/verify').summarizeDrift(result)}`);
  list('missing', result.missing.map(entry => entry.path));
  list('stale', result.stale.map(entry => entry.path));
  list('modified by hand', result.userModified.map(entry => entry.path));
  list('new since install', result.additions);
}

function printCatalog(result) {
  console.log(`registry version ${result.version}\n`);
  console.log('targets');
  for (const target of result.targets) {
    console.log(`  ${target.id.padEnd(16)} ${target.scope.padEnd(8)} accepts: ${target.accepts.join(', ')}`);
  }
  console.log('\npresets');
  for (const preset of result.presets) {
    console.log(`  ${preset.id.padEnd(16)} ${preset.bundles.length} bundles — ${preset.description}`);
  }
  console.log('\nbundles');
  for (const bundle of result.bundles) {
    console.log(`  ${bundle.id.padEnd(24)} ${String(bundle.packs.length).padStart(3)} packs  ${bundle.weight.padEnd(6)} ${bundle.targets.join(',')}`);
  }
  console.log(`\n${result.packs.length} packs on disk`);
}

function printStatus(rows) {
  for (const row of rows) {
    const mark = row.installed ? 'installed' : '-';
    console.log(`${row.target.padEnd(16)} ${mark.padEnd(10)} ${row.installed ? `${row.bundles} bundles, ${row.files} files  ` : ''}${row.targetRoot || ''}`);
  }
}

function main(argv) {
  const { options, positional } = parseArgs(argv);
  const command = positional[0];

  if (options.help || !command) {
    process.stdout.write(USAGE);
    return 0;
  }

  const emit = (value, print) => {
    if (options.json) {
      console.log(JSON.stringify(value, null, 2));
    } else {
      print(value);
    }
  };

  switch (command) {
    case 'plan':
      emit(ecc.planInstall({ ...options, target: requireTarget(positional) }), printPlan);
      return 0;

    case 'install':
      emit(ecc.install({ ...options, target: requireTarget(positional) }), printInstall);
      return 0;

    case 'verify': {
      const result = ecc.verify({ ...options, target: requireTarget(positional) });
      emit(result, printVerify);
      return result.installed && !result.clean ? 1 : 0;
    }

    case 'repair':
      emit(ecc.repair({ ...options, target: requireTarget(positional) }), printInstall);
      return 0;

    case 'remove':
      emit(ecc.remove({ ...options, target: requireTarget(positional) }), result => {
        if (!result.installed) {
          console.log(`${result.target}: nothing installed at ${result.targetRoot}`);
          return;
        }
        console.log(`removed ${result.removed.length} files from ${result.targetRoot}`);
        list('kept — edited after install', result.kept.map(entry => `${entry.path} (${entry.reason})`));
      });
      return 0;

    case 'catalog':
      emit(ecc.catalog(options), printCatalog);
      return 0;

    case 'status':
      emit(ecc.status(options), printStatus);
      return 0;

    default:
      throw new Error(`unknown command: ${command}. Run ecc --help.`);
  }
}

if (require.main === module) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    console.error(`ecc: ${error.message}`);
    process.exitCode = 1;
  }
}

module.exports = { main, parseArgs, USAGE };
