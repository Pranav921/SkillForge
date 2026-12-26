import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FrameSkeleton } from "./shell";

describe("FrameSkeleton", () => {
  it("hides the empty public header from assistive technology while the session loads", () => {
    const html = renderToStaticMarkup(<FrameSkeleton />);
    expect(html).toMatch(/<header[^>]*data-skeleton="public"[^>]*aria-hidden="true"/);
  });
});
