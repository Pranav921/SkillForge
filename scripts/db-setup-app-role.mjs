// `npm run db:setup-app-role`: lets the `skillforge_app` role log in, with the
// password from SKILLFORGE_APP_DB_PASSWORD, using SKILLFORGE_DATABASE_ADMIN_URL.
// Run it after `npm run db:migrate`. It prints neither value.
import { CA_SETTING, databaseTls, refusalMessage } from "./lib/db-tls.mjs";
import { describeError, setAppRolePassword } from "./lib/pg-migrate.mjs";

const url = process.env.SKILLFORGE_DATABASE_ADMIN_URL;
const password = process.env.SKILLFORGE_APP_DB_PASSWORD;
if (!url || !password) {
  console.error(
    "SKILLFORGE_DATABASE_ADMIN_URL and SKILLFORGE_APP_DB_PASSWORD must both be set (see .env.example).",
  );
  process.exit(1);
}
const { refused } = databaseTls(url, process.env[CA_SETTING]);
if (refused) {
  console.error(refusalMessage(refused, "SKILLFORGE_DATABASE_ADMIN_URL"));
  process.exit(1);
}

try {
  if (await setAppRolePassword(url, password)) {
    console.log("The skillforge_app role can now log in with the configured password.");
  } else {
    console.error("The skillforge_app role does not exist yet. Run `npm run db:migrate` first.");
    process.exit(1);
  }
} catch (error) {
  console.error(`Role setup failed (${describeError(error)}). No URL or password is printed.`);
  process.exit(1);
}
