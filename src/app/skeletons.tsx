import type { CSSProperties, ReactNode } from "react";

/**
 * Loading skeletons: static shapes in --line (no shimmer), laid out like the final regions
 * so nothing moves when the content arrives. The words are for screen readers only.
 */

function Bar({ w = "100%", h = "1rem" }: { w?: string; h?: string }) {
  const style: CSSProperties = { width: w, height: h };
  return <span className="sk" style={style} />;
}

function Busy({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div aria-busy="true" className="contents">
      <p className="sr-only">{label}</p>
      <div aria-hidden="true" className="contents">
        {children}
      </div>
    </div>
  );
}

/** Home: the page title, then the Adventure list. */
export function HomeSkeleton() {
  return (
    <Busy label="Loading Home">
      <Bar w="12rem" h="1.75rem" />
      <div className="sk-list">
        <Bar h="4.5rem" />
        <Bar h="4.5rem" />
        <Bar h="4.5rem" />
      </div>
    </Busy>
  );
}

/** The Skill Tree: the bar, then the map (or List) filling the workspace. */
export function TreeSkeleton() {
  return (
    <div className="tree-workspace" aria-busy="true">
      <p className="sr-only">Loading the Skill Tree</p>
      <div className="tree-bar" aria-hidden="true">
        <Bar w="12rem" h="1.25rem" />
      </div>
      <div className="sk-canvas" aria-hidden="true">
        <span className="sk sk-node" style={{ left: "8%", top: "3rem" }} />
        <span className="sk sk-node" style={{ left: "8%", top: "9rem" }} />
        <span className="sk sk-node" style={{ left: "38%", top: "6rem" }} />
        <span className="sk sk-node" style={{ left: "38%", top: "12rem" }} />
        <span className="sk sk-node" style={{ left: "68%", top: "9rem" }} />
      </div>
    </div>
  );
}

/** A Skill page or Boss Quest: the title, then the reading column. */
export function ReadingSkeleton({ label }: { label?: string }) {
  const shapes = (
    <div className="sk-reading" aria-hidden="true">
      <Bar w="55%" h="2rem" />
      <Bar />
      <Bar w="92%" />
      <Bar w="96%" />
      <Bar w="70%" />
    </div>
  );
  return label ? <Busy label={label}>{shapes}</Busy> : shapes;
}

/** A neutral loading region with no shapes, for a boundary whose result is not known yet. */
export function NeutralLoading() {
  return (
    <div aria-busy="true">
      <p className="sr-only">Loading</p>
    </div>
  );
}

/** The account page: the title, then its three sections. */
export function AccountSkeleton() {
  return (
    <Busy label="Loading your account">
      <Bar w="14rem" h="1.5rem" />
      <div className="sk-list">
        <Bar h="4rem" />
        <Bar h="5rem" />
        <Bar h="6rem" />
      </div>
    </Busy>
  );
}

/** Sign-in: the provider buttons' place. */
export function SignInSkeleton() {
  return (
    <Busy label="Loading sign-in">
      <div className="auth-actions">
        <Bar h="2.5rem" />
        <Bar h="2.5rem" />
      </div>
      <Bar h="3rem" />
    </Busy>
  );
}
