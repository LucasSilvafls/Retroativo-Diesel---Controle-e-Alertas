import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createJiti } from 'jiti';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const jiti = createJiti(import.meta.url, {
  alias: {
    '@': ROOT_DIR,
  },
});

const targets = process.argv.slice(2);
const files =
  targets.length > 0
    ? targets
    : [
        'engine/test_calc_engine.mjs',
        'tests/test_alerts_automation.ts',
        'tests/test_p0_1_security.ts',
        'tests/test_p0_2_database_rls.ts',
        'tests/test_p0_3_bot_ssrf.ts',
        'tests/test_p0_4_integrity_exports.ts',
        'tests/test_p0_5_contracts_pin.ts',
        'tests/test_p1_p3_hardening.ts',
        'tests/test_auth_2fa_rbac.ts',
      ];

for (const file of files) {
  await jiti.import(path.resolve(ROOT_DIR, file));
}
