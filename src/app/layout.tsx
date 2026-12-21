import type { Metadata, Viewport } from "next";
import { isDaytime } from "@/lib/sun";
import { buildZoneTable } from "@/lib/time";
import "./globals.css";

export const metadata: Metadata = {
  title: "Home",
  description: "Household dashboard",
  appleWebApp: { capable: true, title: "Home", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#0f1012",
};

export const dynamic = "force-dynamic";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  // First paint already uses the right theme; the client keeps it updated.
  const theme = isDaytime() ? "light" : "dark";
  return (
    <html lang="en-CA" data-theme={theme}>
      <body>
        {/* Current time zone rules for the iPad (see ZoneTable in src/lib/time.ts). */}
        <script dangerouslySetInnerHTML={{ __html: `window.__HD_TZ=${JSON.stringify(zoneTable())}` }} />
        {children}
      </body>
    </html>
  );
}

let cached: { day: string; table: ReturnType<typeof buildZoneTable> } | undefined;
function zoneTable() {
  const day = new Date().toISOString().slice(0, 10);
  if (cached?.day !== day) cached = { day, table: buildZoneTable() };
  return cached.table;
}
