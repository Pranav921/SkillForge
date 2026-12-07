// Runs once when a server instance starts. It only logs: a production server
// with a bad setting still serves its public pages, and protected pages refuse.

export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { checkRuntimeConfig } = await import("./server/runtime-config");
  checkRuntimeConfig();
}
