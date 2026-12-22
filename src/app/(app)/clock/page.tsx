"use client";

import { useApp } from "@/components/AppContext";
import { PageHead } from "@/components/PageHead";
import ClockWidget from "@/widgets/clock/ClockWidget";

/** The clock, filling the screen. */
export default function ClockPage() {
  const { profile } = useApp();
  if (!profile) return null;
  return (
    <div className="page">
      <PageHead title="Clock" />
      <div className="fill"><ClockWidget profile={profile} placement={{ id: "clock", type: "clock", x: 0, y: 0, w: 12, h: 6 }} /></div>
    </div>
  );
}
