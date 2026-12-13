#!/usr/bin/env node
/**
 * Windows code signing for the desktop build: decides whether this build signs its executables with Azure Trusted
 * Signing, and writes the electron-builder options `nx run desktop:make --makerOptionsPath=<file>` should use.
 *
 * Why a copy: electron-builder runs Invoke-TrustedSigning for every file whenever `win.azureSignOptions` is set, and
 * that fails without the Azure credentials. So the committed apps/desktop/src/app/options/maker.options.json stays
 * unsigned (local builds and forks need nothing), and this script adds `win.azureSignOptions` to a copy when the
 * credentials are present.
 *
 * Signing identity: Ever's Azure Trusted Signing account `ever`, certificate profile `ever-public-trust`, publisher
 * `Ever Co. LTD`, the identity Ever Gauzy, Ever Teams and Ever Works sign with.
 *
 *   node scripts/ci/windows-signing-options.mjs --out <file>   writes <file> (signed or not, see the log line)
 *   node scripts/ci/windows-signing-options.mjs --self-test
 *
 * Environment:
 *   AZURE_TENANT_ID, AZURE_CLIENT_ID, AZURE_CLIENT_SECRET  the signing service principal. Only checked for presence
 *                                                          here, never printed; Invoke-TrustedSigning reads them.
 *   AZURE_CODE_SIGNING_ENDPOINT, AZURE_CODE_SIGNING_ACCOUNT, AZURE_CERT_PROFILE_NAME, WINDOWS_PUBLISHER_NAME
 *                                                          optional overrides of the four settings below
 *   REC_DESKTOP_REQUIRE_SIGNING=true                       fail instead of building unsigned when the credentials are
 *                                                          missing (ever-co's own builds: no silent unsigned installer)
 *   MAKER_OPTIONS                                          optional: the options file to copy (default: the app's)
 *
 * No dependencies, so it runs before `yarn install` too.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const DEFAULTS = Object.freeze({
  endpoint: 'https://eus.codesigning.azure.net/',
  codeSigningAccountName: 'ever',
  certificateProfileName: 'ever-public-trust',
  publisherName: 'Ever Co. LTD',
});

const CREDENTIALS = [
  'AZURE_TENANT_ID',
  'AZURE_CLIENT_ID',
  'AZURE_CLIENT_SECRET',
];

const isSet = (env, name) =>
  typeof env[name] === 'string' && env[name].trim() !== '';

/**
 * What to do with these environment variables: `{ sign: true, azureSignOptions }`, `{ sign: false, warning }` (build
 * unsigned) or `{ sign: false, error }` (stop). Messages name variables, never their values.
 */
export function signingPlan(env) {
  const missing = CREDENTIALS.filter((name) => !isSet(env, name));
  if (missing.length === CREDENTIALS.length) {
    const message = `${CREDENTIALS.join(', ')} are not set`;
    if (env.REC_DESKTOP_REQUIRE_SIGNING === 'true') {
      return {
        sign: false,
        error: `${message}, and this build must be signed (REC_DESKTOP_REQUIRE_SIGNING)`,
      };
    }
    return {
      sign: false,
      warning: `${message}: the Windows executables are NOT signed (expected in forks)`,
    };
  }
  if (missing.length > 0) {
    return {
      sign: false,
      error: `Azure Trusted Signing credentials are incomplete, missing: ${missing.join(', ')}`,
    };
  }
  const pick = (name, fallback) =>
    isSet(env, name) ? env[name].trim() : fallback;
  return {
    sign: true,
    azureSignOptions: {
      publisherName: pick('WINDOWS_PUBLISHER_NAME', DEFAULTS.publisherName),
      endpoint: pick('AZURE_CODE_SIGNING_ENDPOINT', DEFAULTS.endpoint),
      certificateProfileName: pick(
        'AZURE_CERT_PROFILE_NAME',
        DEFAULTS.certificateProfileName,
      ),
      codeSigningAccountName: pick(
        'AZURE_CODE_SIGNING_ACCOUNT',
        DEFAULTS.codeSigningAccountName,
      ),
    },
  };
}

/** The maker options with `win.azureSignOptions` added (when given), without the editor-only `$schema` path. */
export function makerOptions(base, azureSignOptions) {
  const { $schema: _schema, ...rest } = base;
  if (!azureSignOptions) return rest;
  return { ...rest, win: { ...(rest.win ?? {}), azureSignOptions } };
}

function selfTest() {
  const assert = (condition, message) => {
    if (!condition) throw new Error(`self-test failed: ${message}`);
  };
  const creds = {
    AZURE_TENANT_ID: 't',
    AZURE_CLIENT_ID: 'c',
    AZURE_CLIENT_SECRET: 'secret-value',
  };

  const signed = signingPlan(creds);
  assert(signed.sign === true, 'all three credentials sign');
  assert(
    JSON.stringify(signed.azureSignOptions) ===
      JSON.stringify({
        publisherName: 'Ever Co. LTD',
        endpoint: 'https://eus.codesigning.azure.net/',
        certificateProfileName: 'ever-public-trust',
        codeSigningAccountName: 'ever',
      }),
    "defaults are Ever's signing identity",
  );
  assert(
    !JSON.stringify(signed).includes('secret-value'),
    'the plan never carries a credential',
  );

  const overridden = signingPlan({
    ...creds,
    AZURE_CERT_PROFILE_NAME: ' other ',
    WINDOWS_PUBLISHER_NAME: '',
  });
  assert(
    overridden.azureSignOptions.certificateProfileName === 'other',
    'a setting can be overridden',
  );
  assert(
    overridden.azureSignOptions.publisherName === 'Ever Co. LTD',
    'an empty override keeps the default',
  );

  const fork = signingPlan({});
  assert(
    fork.sign === false && fork.warning && !fork.error,
    'no credentials: unsigned with a warning',
  );
  const blank = signingPlan({
    AZURE_TENANT_ID: ' ',
    AZURE_CLIENT_ID: '',
    AZURE_CLIENT_SECRET: '',
  });
  assert(
    blank.sign === false && blank.warning,
    'blank values count as missing',
  );
  const required = signingPlan({ REC_DESKTOP_REQUIRE_SIGNING: 'true' });
  assert(
    required.sign === false && required.error,
    'required and missing: error',
  );

  const partial = signingPlan({
    AZURE_TENANT_ID: 't',
    AZURE_CLIENT_SECRET: 'secret-value',
  });
  assert(
    partial.sign === false && /AZURE_CLIENT_ID/.test(partial.error),
    'partial credentials: error naming the missing one',
  );
  assert(
    !partial.error.includes('secret-value'),
    'errors never carry a credential',
  );

  const base = {
    $schema: '../x.json',
    productName: 'P',
    win: { icon: 'i.ico', target: ['nsis'] },
    linux: { icon: 'png' },
  };
  const out = makerOptions(base, signed.azureSignOptions);
  assert(!('$schema' in out), 'the $schema path is dropped');
  assert(
    out.win.icon === 'i.ico' && out.win.target[0] === 'nsis',
    'existing win settings are kept',
  );
  assert(
    out.win.azureSignOptions.codeSigningAccountName === 'ever',
    'azureSignOptions is added under win',
  );
  assert(
    out.linux.icon === 'png' && base.win.azureSignOptions === undefined,
    'other platforms kept, input not changed',
  );
  assert(
    makerOptions(base).win.azureSignOptions === undefined,
    'unsigned copy has no azureSignOptions',
  );
  console.log('windows-signing-options self-test: ok');
}

function main(argv) {
  if (argv.includes('--self-test')) return selfTest();
  const i = argv.indexOf('--out');
  const out = i >= 0 ? argv[i + 1] : undefined;
  if (!out) {
    console.error(
      'usage: windows-signing-options.mjs --out <file> | --self-test',
    );
    process.exit(2);
  }
  const root = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '..',
    '..',
  );
  const source =
    process.env.MAKER_OPTIONS ||
    path.join(root, 'apps/desktop/src/app/options/maker.options.json');
  const base = JSON.parse(readFileSync(source, 'utf8'));

  const plan = signingPlan(process.env);
  if (plan.error) {
    console.log(`::error title=Windows signing::${plan.error}`);
    process.exit(1);
  }
  if (plan.warning)
    console.log(`::warning title=Windows signing::${plan.warning}`);
  writeFileSync(
    out,
    `${JSON.stringify(makerOptions(base, plan.azureSignOptions), null, 2)}\n`,
  );
  if (plan.sign) {
    const o = plan.azureSignOptions;
    console.log(
      `Windows signing: Azure Trusted Signing, account ${o.codeSigningAccountName}, profile ${o.certificateProfileName}, publisher "${o.publisherName}", ${o.endpoint}`,
    );
  }
  console.log(`maker options: ${out}`);
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main(process.argv.slice(2));
}
