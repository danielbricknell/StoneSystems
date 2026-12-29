import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Montserrat } from "next/font/google";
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

const montserrat = Montserrat({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-montserrat",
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
    <html lang="en" className={montserrat.variable}>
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
