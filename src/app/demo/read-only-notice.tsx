import Link from "next/link";

/** On every page of the example Adventure: what it is, and how to play. */
export function ReadOnlyNotice() {
  return (
    <aside aria-label="About this example" className="card demo-notice">
      <p>
        <strong>Read-only example.</strong> Look around freely. Nothing here can be submitted or
        saved.
      </p>
      <Link href="/sign-in" className="btn btn-primary">
        Sign in to play
      </Link>
    </aside>
  );
}
