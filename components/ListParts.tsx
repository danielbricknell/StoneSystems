import Link from "next/link";
import { listHref, param, type SearchParams, type SortDirection } from "@/lib/list-params";

export type OverviewItem = { label: string; count: number; href: string; amount?: string; active?: boolean };
export type StatCard = { title: string; note: string; value: string; sub?: string };

// The cards across the top of a Jobber list: an Overview of what needs
// attention (each line filters the list), then a few figures.
export function ListOverview({ items, stats = [] }: { items?: OverviewItem[]; stats?: StatCard[] }) {
  return (
    <div className="overview-grid">
      {items && (
        <section className="overview-card" aria-label="Overview">
          <p className="overview-title">Overview</p>
          <ul>
            {items.map((item) => (
              <li key={item.label}>
                <Link
                  href={item.href}
                  className={`overview-link${item.active ? " active" : ""}`}
                  aria-current={item.active ? "true" : undefined}
                >
                  <span>
                    {item.label} ({item.count})
                  </span>
                  {item.amount && <span className="meta">{item.amount}</span>}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {stats.map((stat) => (
        <section key={stat.title} className="overview-card" aria-label={stat.title}>
          <p className="overview-title">{stat.title}</p>
          <p className="meta overview-note">{stat.note}</p>
          <p className="overview-value">
            {stat.value}
            {stat.sub && <span className="workflow-amount">{stat.sub}</span>}
          </p>
        </section>
      ))}
    </div>
  );
}

export function ListHeading({ title, count }: { title: string; count: number }) {
  return (
    <h2 className="list-heading">
      {title}{" "}
      <span className="meta">
        ({count} {count === 1 ? "result" : "results"})
      </span>
    </h2>
  );
}

// A column heading that sorts the list; clicking again reverses it.
export function SortHeader({
  path,
  params,
  sort,
  column,
  children,
  className,
}: {
  path: string;
  params: SearchParams;
  sort: { key: string; dir: SortDirection };
  column: string;
  children: React.ReactNode;
  className?: string;
}) {
  const active = sort.key === column;
  const nextDir = active && sort.dir === "asc" ? "desc" : "asc";
  return (
    <th className={className} aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}>
      <Link href={listHref(path, params, { sort: column, dir: nextDir })} className="sort-link">
        {children}
        <span aria-hidden="true" className={active ? "sort-arrow active" : "sort-arrow"}>
          {active ? (sort.dir === "asc" ? "▲" : "▼") : "↕"}
        </span>
      </Link>
    </th>
  );
}

export function ShowMore({
  path,
  params,
  shown,
  total,
  step,
}: {
  path: string;
  params: SearchParams;
  shown: number;
  total: number;
  step: number;
}) {
  if (shown >= total) return null;
  return (
    <p className="show-more">
      <span className="meta">
        Showing {shown} of {total}
      </span>{" "}
      <Link href={listHref(path, params, { show: shown + step })} className="btn btn-secondary" scroll={false}>
        Show more
      </Link>
    </p>
  );
}

/** True when any filter or search is narrowing the list. */
export function isFiltered(params: SearchParams, keys: string[]): boolean {
  return keys.some((key) => param(params, key) !== "");
}
