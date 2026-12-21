import type { ReactNode } from "react";

export function Header({ children }: { children?: ReactNode }) {
  return (
    <header className="topbar">
      <div className="topbar-inner">
        <a className="brand" href="/">
          <span className="brand-mark">OG</span>
          <span className="brand-name">
            Outsource Global <span className="brand-product">Recruit</span>
          </span>
        </a>
        <div className="topbar-right">
          {children}
          <span className="badge">Demo data</span>
        </div>
      </div>
    </header>
  );
}
