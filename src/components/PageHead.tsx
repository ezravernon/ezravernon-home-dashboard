"use client";

import Link from "next/link";
import { Icon } from "./Icons";

/** Title row of a page that opens from a widget, with a button back to Home. */
export function PageHead({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <header className="page-head">
      <Link href="/" className="icon-btn" aria-label="Back to Home"><Icon name="left" /></Link>
      <h1>{title}</h1>
      <span className="spacer" />
      {children}
    </header>
  );
}
