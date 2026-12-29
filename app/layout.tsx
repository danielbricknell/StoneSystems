import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import localFont from "next/font/local";
import Link from "next/link";
import "./globals.css";
import { getSession } from "@/lib/auth";
import { isAdminRole, isFieldTechRole } from "@/lib/roles";
import SidebarNav from "@/components/SidebarNav";
import { MobileTabBar } from "@/components/MobileTabBar";
import { SettingsMenu } from "@/components/SettingsMenu";
import { TimerBar } from "@/components/TimerBar";
import { prisma } from "@/lib/prisma";
import { getSetting } from "@/lib/settings";
import { workTitle } from "@/lib/time-work";
import { ServiceWorkerRegister } from "@/components/ServiceWorkerRegister";
import { ClearOfflineData, OfflineSync } from "@/components/OfflineSync";

// The font files are kept in the app (app/fonts) rather than downloaded from
// Google by every build: a bad reply from Google failed a production deploy
// on 2026-12-29.
const montserrat = localFont({
  src: "./fonts/montserrat-latin.woff2",
  weight: "400 800",
  variable: "--font-montserrat",
});

// Letters such as ł and ş. Browsers only download it when a page has one.
const montserratExtended = localFont({
  src: "./fonts/montserrat-latin-ext.woff2",
  weight: "400 800",
  variable: "--font-montserrat-extended",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF",
    },
  ],
});

// The company name comes from Settings → Company Settings.
export async function generateMetadata(): Promise<Metadata> {
  let name = "Stone Systems";
  try {
    name = (await getSetting("company.details")).name;
  } catch {
    // Database unavailable: fall back to the default name.
  }
  return {
    title: `${name} — Field Service`,
    description: "Customer, job, scheduling, and QBO sync management.",
    // Installed on iPhone/iPad (Share → Add to Home Screen) it opens
    // full-screen like an app.
    appleWebApp: { capable: true, title: name, statusBarStyle: "default" },
    // Setting `icons` turns off Next's automatic link to app/icon.png, so the
    // browser tab icon (the logo's shield) has to be listed here too.
    icons: {
      icon: { url: "/icon.png", type: "image/png", sizes: "512x512" },
      apple: "/icons/apple-touch-icon.png",
    },
  };
}

export const viewport: Viewport = {
  themeColor: "#2569b0",
  // Lets the phone tab bar pad itself clear of the iPhone home indicator.
  viewportFit: "cover",
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const session = await getSession();
  const asOf = new Date().toISOString();
  const timer = session
    ? await prisma.timeEntry.findFirst({
        where: { userId: session.userId, clockOut: null },
        orderBy: { clockIn: "desc" },
        include: { job: { select: { title: true } } },
      })
    : null;

  return (
    <html lang="en" className={`${montserrat.variable} ${montserratExtended.variable}`}>
      <body>
        <ServiceWorkerRegister />
        {session ? (
          <div className="app-shell">
            <OfflineSync userId={session.userId} />
            <SidebarNav isFieldTech={isFieldTechRole(session.roleName)} isAdmin={isAdminRole(session.roleName)} />
            <div className="app-main">
              <header className="topbar">
                <form action="/search" method="get" className="topbar-search">
                  <input type="search" name="q" placeholder="Search…" aria-label="Search" />
                </form>
                <div className="topbar-actions">
                  <SettingsMenu
                    fullName={session.fullName}
                    email={session.email}
                    roleName={session.roleName}
                    isAdmin={isAdminRole(session.roleName)}
                  />
                </div>
              </header>
              <TimerBar
                asOf={asOf}
                timer={timer && { jobId: timer.jobId, title: workTitle(timer), since: timer.clockIn.toISOString() }}
              />
              <div className="app-content">{children}</div>
            </div>
            <MobileTabBar canCreate={!isFieldTechRole(session.roleName)} />
          </div>
        ) : (
          <>
            <ClearOfflineData />
            <nav className="topnav">
              <Link href="/" className="brand-logo">
                {/* eslint-disable-next-line @next/next/no-img-element -- small static
                    asset; not worth routing through the image optimizer */}
                <img src="/logo.png" alt="Stone Systems" width={85} height={36} />
              </Link>
            </nav>
            {children}
          </>
        )}
      </body>
    </html>
  );
}
