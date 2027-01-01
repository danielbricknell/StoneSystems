import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { accessLabel } from "@/lib/permission-rules";
import { getAccess } from "@/lib/permissions";
import { hubNewNeeds } from "@/lib/hub";
import { groupsFor, icon, NewCount, MOBILE_TABS, type NavItem } from "@/components/nav-items";
import { logout } from "@/app/logout/actions";

// The More tab of Jobber's mobile app: who's signed in, every page that
// isn't one of the bottom tabs, then Settings, Manage Team and Log Out (on a
// computer these sit in the sidebar and the gear menu).

const TAB_HREFS = new Set(MOBILE_TABS.map((tab) => tab.href));

function MoreList({ items }: { items: NavItem[] }) {
  return (
    <ul className="mobile-list card">
      {items.map((item) => (
        <li key={item.href}>
          <Link href={item.href} className="mobile-list-item">
            {item.icon}
            <span>{item.label}</span>
            {!!item.count && <NewCount count={item.count} />}
            <span className="mobile-list-chevron">{icon("chevron", 16)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default async function MorePage() {
  const session = await requireSession();
  const access = await getAccess(session.userId);
  const isAdmin = access.admin;

  const groups = groupsFor(access, await hubNewNeeds(access))
    .map((group) => group.filter((item) => !TAB_HREFS.has(item.href)))
    .filter((group) => group.length > 0);

  const initials = session.fullName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("");

  return (
    <main className="more-page">
      <div className="page-header">
        <h1>More</h1>
      </div>

      <div className="card more-profile">
        <span className="avatar" aria-hidden="true">
          {initials}
        </span>
        <span className="account-menu-who">
          <strong>{session.fullName}</strong>
          <span title={session.email}>{session.email}</span>
          <span className="meta">{accessLabel(access)}</span>
        </span>
      </div>

      {groups.map((group) => (
        <MoreList key={group[0]!.href} items={group} />
      ))}

      {isAdmin && (
        <MoreList
          items={[
            { href: "/settings", label: "Settings", icon: icon("settings") },
            { href: "/users", label: "Manage Team", icon: icon("team") },
          ]}
        />
      )}

      <form action={logout} className="mobile-list card">
        <button type="submit" className="mobile-list-item">
          {icon("logout")}
          <span>Log Out</span>
        </button>
      </form>
    </main>
  );
}
