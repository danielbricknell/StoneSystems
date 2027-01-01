import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { ListFilters } from "@/components/ListFilters";
import { ListHeading, ShowMore, SortHeader, isFiltered } from "@/components/ListParts";
import { PAGE_SIZE, matchesSearch, param, rowsToShow, sortFrom, sortRows, type SearchParams } from "@/lib/list-params";
import { can, pageAccess } from "@/lib/permissions";
import { inMenu } from "@/lib/permission-rules";

const PATH = "/vendors";

// Who the business buys from. Jobber has no such page, so it follows Customers.
export default async function VendorsPage({ searchParams }: { searchParams: SearchParams }) {
  const session = await pageAccess((a) => inMenu(a, "customers"));
  const canEdit = await can(session.userId, "customers", "edit");
  const vendors = await prisma.vendor.findMany({
    include: {
      contacts: { orderBy: { createdAt: "asc" } },
      _count: { select: { parts: { where: { active: true } } } },
    },
  });

  const status = param(searchParams, "status");
  const q = param(searchParams, "q");
  const sort = sortFrom(searchParams, ["name", "parts"], { key: "name", dir: "asc" });
  const filtered = vendors.filter(
    (vendor) =>
      (status === "all" || vendor.active === (status !== "inactive")) &&
      matchesSearch(q, [
        vendor.name,
        vendor.phone,
        vendor.email,
        vendor.website,
        vendor.address,
        vendor.accountNumber,
        ...vendor.contacts.flatMap((c) => [c.name, c.email, c.phone]),
      ]),
  );
  const sorted = sortRows(filtered, (vendor) => (sort.key === "name" ? vendor.name : vendor._count.parts), sort.dir);
  const shown = sorted.slice(0, rowsToShow(searchParams));

  return (
    <main>
      <div className="page-header">
        <h1>Vendors</h1>
        {canEdit && (
          <Link href="/vendors/new" className="btn">
          New Vendor
        </Link>
        )}
      </div>

      <ListHeading
        title={isFiltered(searchParams, ["status", "q"]) ? "Filtered vendors" : "Active vendors"}
        count={filtered.length}
      />
      <ListFilters
        action={PATH}
        q={q}
        searchLabel="Search vendors"
        keep={{ sort: param(searchParams, "sort"), dir: param(searchParams, "dir") }}
        filters={[
          {
            name: "status",
            label: "Status",
            value: status,
            options: [
              { value: "", label: "Active" },
              { value: "inactive", label: "Inactive" },
              { value: "all", label: "All" },
            ],
          },
        ]}
      />

      {shown.length === 0 ? (
        <p className="empty">
          {vendors.length === 0 ? "No vendors yet. Add your first one to get started." : "No vendors match."}
        </p>
      ) : (
        <div className="table-scroll">
          <table className="table-clickable">
            <thead>
              <tr>
                <SortHeader path={PATH} params={searchParams} sort={sort} column="name">
                  Name
                </SortHeader>
                <th>Phone</th>
                <th>Email</th>
                <th>Account number</th>
                <SortHeader path={PATH} params={searchParams} sort={sort} column="parts" className="num">
                  Parts
                </SortHeader>
              </tr>
            </thead>
            <tbody>
              {shown.map((vendor) => (
                <tr key={vendor.id}>
                  <td>
                    <Link href={`/vendors/${vendor.id}`} className="row-link">
                      {vendor.name}
                    </Link>{" "}
                    {!vendor.active && <span className="badge">Inactive</span>}
                    {vendor.contacts[0] && <div className="row-sub">{vendor.contacts[0].name}</div>}
                  </td>
                  <td className="nowrap">{vendor.phone ?? "—"}</td>
                  <td>{vendor.email ?? "—"}</td>
                  <td>{vendor.accountNumber ?? "—"}</td>
                  <td className="num">{vendor._count.parts}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <ShowMore path={PATH} params={searchParams} shown={shown.length} total={sorted.length} step={PAGE_SIZE} />
    </main>
  );
}
