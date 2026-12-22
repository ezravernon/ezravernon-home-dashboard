"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { useApp } from "./AppContext";
import { Avatar } from "./Avatar";
import { Icon, type IconName } from "./Icons";
import { GoogleSync } from "./GoogleSync";
import { ProfilePicker } from "./ProfilePicker";
import { ThemeController } from "./ThemeController";
import { useNow } from "@/lib/client";
import { formatTime, longDate, toWall, todayWall } from "@/lib/time";

/** Sidebar pages. Add a page here to put it in the navigation rail. */
export const NAV: Array<{ href: string; label: string; icon: IconName }> = [
  { href: "/", label: "Home", icon: "home" },
  { href: "/calendar", label: "Calendar", icon: "calendar" },
  { href: "/todos", label: "To-dos", icon: "todo" },
  { href: "/settings", label: "Settings", icon: "settings" },
];

export function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  useAutoReload();
  return (
    <div className="shell">
      <nav className="rail">
        <div className="brand-mark" aria-hidden>◐</div>
        {NAV.map((item) => {
          const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
          return (
            <Link key={item.href} href={item.href} className={`rail-item ${active ? "on" : ""}`} aria-label={item.label}>
              <Icon name={item.icon} size={22} />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
      <div className="main">
        <Header />
        <div className="content">{children}</div>
      </div>
      <ProfilePicker />
      <ThemeController />
      <GoogleSync />
    </div>
  );
}

function greeting(hour: number) {
  if (hour >= 5 && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 17) return "Good afternoon";
  if (hour >= 17 && hour < 22) return "Good evening";
  return "Good night";
}

function Header() {
  const { profile, setPickerOpen, updateProfile } = useApp();
  const now = useNow("minute");
  const wall = toWall(now);
  const use24h = !!profile?.settings?.clock24h;
  const [time, ampm] = formatTime(wall, use24h).split(" ");

  return (
    <header className="header">
      <div className="greeting">
        <span className="muted">{greeting(Number(wall.slice(11, 13)))},</span>
        <strong>{profile?.name ?? "there"}</strong>
      </div>
      <button
        className="header-clock"
        title="Tap to switch 12/24-hour"
        onClick={() => profile && updateProfile(profile.id, { settings: { ...profile.settings, clock24h: !use24h } })}
      >
        <span className="time">{time}</span>
        {ampm && <span className="ampm">{ampm}</span>}
        <span className="date">{longDate(todayWall(now))}</span>
      </button>
      <button className="header-profile" onClick={() => setPickerOpen(true)} aria-label="Switch profile">
        {profile && <Avatar profile={profile} size={40} />}
        <span className="header-profile-name">
          <strong>{profile?.name ?? "Choose profile"}</strong>
          <span className="muted">Switch profile</span>
        </span>
        <Icon name="down" size={16} />
      </button>
    </header>
  );
}

/**
 * The wall display runs for weeks without anyone touching it. Reload the page
 * once a night (03:30) so new deploys and memory leaks never pile up.
 */
function useAutoReload() {
  useEffect(() => {
    const started = Date.now();
    const timer = setInterval(() => {
      const hhmm = toWall().slice(11, 16);
      if (hhmm === "03:30" && Date.now() - started > 60 * 60_000) window.location.reload();
    }, 30_000);
    return () => clearInterval(timer);
  }, []);
}
