import { prisma } from "@/lib/prisma";
import { DELETE_INVENTORY_PHRASE } from "@/lib/settings";
import { deleteAllInventory } from "../actions";
import { pageAdmin } from "@/lib/permissions";

const ERRORS: Record<string, string> = {
  phrase: `Nothing was deleted: type ${DELETE_INVENTORY_PHRASE} exactly.`,
  password: "Nothing was deleted: that password isn't right.",
};

export default async function DangerZonePage({
  searchParams,
}: {
  searchParams: Record<string, string | undefined>;
}) {
  await pageAdmin();
  const [total, fromQuickBooks] = await Promise.all([
    prisma.inventoryItem.count(),
    prisma.inventoryItem.count({ where: { qboItemId: { not: null } } }),
  ]);
  const error = searchParams.error ? ERRORS[searchParams.error] : undefined;

  return (
    <>
      <div className="page-header">
        <h1>Danger Zone</h1>
      </div>

      {searchParams.deleted !== undefined && (
        <p className="notice notice-success" role="status">
          Deleted {searchParams.deleted} inventory item(s).
        </p>
      )}
      {error && (
        <p className="notice notice-danger" role="alert">
          {error}
        </p>
      )}

      <div className="card card-danger">
        <p className="section-title">Delete all inventory</p>
        <p>
          Permanently deletes <strong>all {total} inventory item(s)</strong> ({fromQuickBooks} from
          QuickBooks, {total - fromQuickBooks} added by hand). This can&apos;t be undone.
        </p>
        <p className="meta">
          Use this when switching QuickBooks companies (for example from the sandbox to the real
          company). Nothing is deleted in QuickBooks itself, and quotes, jobs and invoices keep their
          line items, descriptions and prices. The vendors of these items and their price history are
          deleted too; the vendors themselves stay. Disconnecting QuickBooks never deletes inventory; only
          this button does.
        </p>
        <form action={deleteAllInventory} className="stack" autoComplete="off">
          <div className="field">
            <label htmlFor="phrase">
              Type <code>{DELETE_INVENTORY_PHRASE}</code> to confirm
            </label>
            <input id="phrase" name="phrase" required autoComplete="off" spellCheck={false} />
          </div>
          <div className="field">
            <label htmlFor="password">Your password</label>
            <input
              id="password"
              name="password"
              type="password"
              required
              autoComplete="current-password"
            />
          </div>
          <div>
            <button type="submit" className="btn btn-destructive" disabled={total === 0}>
              Delete all inventory
            </button>
          </div>
        </form>
      </div>
    </>
  );
}
