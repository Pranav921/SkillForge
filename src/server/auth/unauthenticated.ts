export const UNAUTHENTICATED_MESSAGE = "Sign in to continue.";

/** The request has no verified signed-in user. Thrown before any database or AI work. */
export class UnauthenticatedError extends Error {
  readonly code = "unauthenticated";
  constructor() {
    super(UNAUTHENTICATED_MESSAGE);
    this.name = "UnauthenticatedError";
  }
}
