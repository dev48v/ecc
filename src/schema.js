'use strict';

// One rule table, two artifacts: the runtime validator below and the published
// JSON Schema under schemas/. Keeping a second hand-written schema in sync by
// discipline is how the two quietly diverge, so the schema is generated from
// this table and `npm run schema:check` fails when the checked-in copy is stale.

const fs = require('fs');
const path = require('path');

const STATE_SCHEMA_ID = 'ecc.install-state/1';
const SCHEMA_FILE = path.join(__dirname, '..', 'schemas', 'install-state.schema.json');

const FILE_ENTRY = {
  kind: 'object',
  fields: {
    // Relative to target.root, POSIX separators. Absolute paths in state are
    // wrong the moment a home directory moves or a repo is cloned elsewhere.
    path: { kind: 'string' },
    bundle: { kind: 'string' },
    source: { kind: 'string' },
    // Only files are tracked. Directories are implied by their contents and are
    // cleaned up when the last file in them goes, so there is no entry kind whose
    // hash could legitimately be absent.
    entry: { kind: 'enum', values: ['file'] },
    // sha256 of the bytes written. Required: an entry without one cannot be
    // checked for drift, which is the entire reason the state file exists.
    hash: { kind: 'string' },
  },
};

const SKIPPED_ENTRY = {
  kind: 'object',
  fields: {
    bundle: { kind: 'string' },
    reason: { kind: 'string' },
  },
};

const STATE_SHAPE = {
  kind: 'object',
  fields: {
    schema: { kind: 'const', value: STATE_SCHEMA_ID },
    installedAt: { kind: 'string' },
    verifiedAt: { kind: 'string', nullable: true },
    target: {
      kind: 'object',
      fields: {
        id: { kind: 'string' },
        scope: { kind: 'enum', values: ['home', 'project'] },
        root: { kind: 'string' },
      },
    },
    request: {
      kind: 'object',
      fields: {
        preset: { kind: 'string', nullable: true },
        bundles: { kind: 'array', items: { kind: 'string' } },
        include: { kind: 'array', items: { kind: 'string' } },
        exclude: { kind: 'array', items: { kind: 'string' } },
      },
    },
    resolution: {
      kind: 'object',
      fields: {
        selected: { kind: 'array', items: { kind: 'string' } },
        skipped: { kind: 'array', items: SKIPPED_ENTRY },
      },
    },
    source: {
      kind: 'object',
      fields: {
        version: { kind: 'string' },
        commit: { kind: 'string', nullable: true },
        registryVersion: { kind: 'integer', minimum: 1 },
      },
    },
    files: { kind: 'array', items: FILE_ENTRY },
  },
};

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function checkValue(value, rule, at, errors) {
  if (value === null || value === undefined) {
    if (rule.nullable) {
      return;
    }
    errors.push(`${at}: required`);
    return;
  }

  switch (rule.kind) {
    case 'const':
      if (value !== rule.value) {
        errors.push(`${at}: must equal ${JSON.stringify(rule.value)}`);
      }
      break;

    case 'string':
      if (typeof value !== 'string' || value === '') {
        errors.push(`${at}: must be a non-empty string`);
      }
      break;

    case 'boolean':
      if (typeof value !== 'boolean') {
        errors.push(`${at}: must be a boolean`);
      }
      break;

    case 'integer':
      if (!Number.isInteger(value) || (rule.minimum !== undefined && value < rule.minimum)) {
        errors.push(`${at}: must be an integer >= ${rule.minimum ?? 0}`);
      }
      break;

    case 'enum':
      if (!rule.values.includes(value)) {
        errors.push(`${at}: must be one of ${rule.values.join(', ')}`);
      }
      break;

    case 'array':
      if (!Array.isArray(value)) {
        errors.push(`${at}: must be an array`);
        break;
      }
      value.forEach((item, index) => checkValue(item, rule.items, `${at}[${index}]`, errors));
      break;

    case 'object':
      if (!isPlainObject(value)) {
        errors.push(`${at}: must be an object`);
        break;
      }
      for (const key of Object.keys(value)) {
        if (!Object.prototype.hasOwnProperty.call(rule.fields, key)) {
          errors.push(`${at}.${key}: unknown field`);
        }
      }
      for (const [key, fieldRule] of Object.entries(rule.fields)) {
        checkValue(value[key], fieldRule, at === '' ? key : `${at}.${key}`, errors);
      }
      break;

    default:
      throw new Error(`schema bug: unknown rule kind ${rule.kind}`);
  }
}

function validateState(state) {
  const errors = [];
  checkValue(state, STATE_SHAPE, '', errors);
  return { ok: errors.length === 0, errors };
}

function assertValidState(state, label) {
  const { ok, errors } = validateState(state);
  if (!ok) {
    const where = label ? ` (${label})` : '';
    throw new Error(`invalid install state${where}: ${errors.join('; ')}`);
  }
}

function ruleToJsonSchema(rule) {
  const nullable = target => (rule.nullable ? { anyOf: [target, { type: 'null' }] } : target);

  switch (rule.kind) {
    case 'const':
      return nullable({ const: rule.value });
    case 'string':
      return nullable({ type: 'string', minLength: 1 });
    case 'boolean':
      return nullable({ type: 'boolean' });
    case 'integer':
      return nullable({ type: 'integer', minimum: rule.minimum ?? 0 });
    case 'enum':
      return nullable({ enum: rule.values.slice() });
    case 'array':
      return nullable({ type: 'array', items: ruleToJsonSchema(rule.items) });
    case 'object': {
      const properties = {};
      for (const [key, fieldRule] of Object.entries(rule.fields)) {
        properties[key] = ruleToJsonSchema(fieldRule);
      }
      return nullable({
        type: 'object',
        additionalProperties: false,
        required: Object.keys(rule.fields).filter(key => !rule.fields[key].nullable),
        properties,
      });
    }
    default:
      throw new Error(`schema bug: unknown rule kind ${rule.kind}`);
  }
}

function buildJsonSchema() {
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $id: `https://ecc.invalid/schemas/${STATE_SCHEMA_ID.replace('/', '-')}.json`,
    title: 'ECC install state',
    description: 'Record of what ECC wrote into one harness target. Generated from src/schema.js.',
    ...ruleToJsonSchema(STATE_SHAPE),
  };
}

function serializeJsonSchema() {
  return `${JSON.stringify(buildJsonSchema(), null, 2)}\n`;
}

function writeJsonSchema() {
  fs.mkdirSync(path.dirname(SCHEMA_FILE), { recursive: true });
  fs.writeFileSync(SCHEMA_FILE, serializeJsonSchema());
  return SCHEMA_FILE;
}

function checkJsonSchema() {
  if (!fs.existsSync(SCHEMA_FILE)) {
    return { ok: false, reason: 'schemas/install-state.schema.json is missing' };
  }
  const onDisk = fs.readFileSync(SCHEMA_FILE, 'utf8');
  if (onDisk !== serializeJsonSchema()) {
    return { ok: false, reason: 'schemas/install-state.schema.json is stale; run: npm run schema' };
  }
  return { ok: true, reason: 'schema matches the validator' };
}

module.exports = {
  STATE_SCHEMA_ID,
  SCHEMA_FILE,
  STATE_SHAPE,
  validateState,
  assertValidState,
  buildJsonSchema,
  serializeJsonSchema,
  writeJsonSchema,
  checkJsonSchema,
};

if (require.main === module) {
  const mode = process.argv[2];
  if (mode === '--write') {
    console.log(`wrote ${path.relative(process.cwd(), writeJsonSchema())}`);
  } else if (mode === '--check') {
    const result = checkJsonSchema();
    console.log(result.reason);
    process.exitCode = result.ok ? 0 : 1;
  } else {
    process.stdout.write(serializeJsonSchema());
  }
}
