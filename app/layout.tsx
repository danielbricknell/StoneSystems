import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Montserrat } from "next/font/google";
import Link from "next/link";
import "./globals.css";
import { getSession } from "@/lib/auth";
import { isAdminRole, isFieldTechRole } from "@/lib/roles";
import { logout } from "./logout/actions";
import SidebarNav from "@/components/SidebarNav";

const montserrat = Montserrat({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-montserrat",
});

export const metadata: Metadata = {
  title: "Stone Systems — Field Service",
  description: "Customer, job, scheduling, and QBO sync management.",
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const session = await getSession();

  return (
    <html lang="en" className={montserrat.variable}>
      <body>
        {session ? (
          <div className="app-shell">
            <SidebarNav
              isFieldTech={isFieldTechRole(session.roleName)}
              isAdmin={isAdminRole(session.roleName)}
            />
            <div className="app-main">
              <header className="topbar">
                <form action="/search" method="get" className="topbar-search">
                  <input type="search" name="q" placeholder="Search…" aria-label="Search" />
                </form>
                <div className="topbar-actions">
                  <span className="meta">
                    {session.fullName} ({session.roleName})
                  </span>
                  <form action={logout}>
                    <button type="submit" className="btn-danger">
                      Log Out
                    </button>
                  </form>
                </div>
              </header>
              <div className="app-content">{children}</div>
            </div>
          </div>
        ) : (
          <>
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
