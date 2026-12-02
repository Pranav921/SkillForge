import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    ".next-e2e/**",
    ".next-e2e-ai/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Generated, git-ignored output folders:
    "test-results/**",
    "playwright-report/**",
    "ui-evidence/**",
    "evaluation-raw/**",
  ]),
]);

export default eslintConfig;
