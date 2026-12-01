const { spawnSync } = require("node:child_process");
const { join } = require("node:path");

const cli = require.resolve("firebase-tools/lib/bin/firebase.js");
const compat = join(__dirname, "storage-emulator-stream.cjs");
const combined = process.argv.includes("--integration");
const config = process.env.PRINTEASE_EMULATOR_CONFIG;
const checks = ["node --test --test-timeout=45000 firebase/rules.test.cjs"];
if (combined) checks.push("node --test --test-timeout=110000 web-app/tests/cloud.integration.mjs");
const result = spawnSync(process.execPath, [
  "--require", compat, cli, ...(config ? ["--config", config] : []),
  "emulators:exec", "--only", "auth,firestore,storage", "--project", "demo-printease", checks.join(" && "),
], {cwd: join(__dirname, ".."), stdio: "inherit"});

if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
