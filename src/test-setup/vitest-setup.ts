import { installNetworkGuard } from "./network-guard";

// Runs before every test file (see vitest.config.mts).

installNetworkGuard();

// Tests choose their AI configuration explicitly. Never inherit a developer's
// provider choice or API key from the shell.
for (const name of Object.keys(process.env)) {
  if (/^SKILLFORGE_(AI_|GEMINI_|ANTHROPIC_)/.test(name)) delete process.env[name];
}
