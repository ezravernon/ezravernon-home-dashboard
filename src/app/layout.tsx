import type { Metadata, Viewport } from "next";
import { isDaytime } from "@/lib/sun";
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
      <body>{children}</body>
    </html>
  );
}
