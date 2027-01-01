import { pageOn } from "@/lib/permissions";
import { MyVisits } from "./MyVisits";

// My Visits: the signed-in person's own visits. Everything on it comes from
// the copy kept on the device (lib/offline-store.ts), so the service worker
// can open it with no signal. Nothing on it may depend on server data; the
// check only decides whether it opens at all.
export default async function MyVisitsPage() {
  await pageOn("visits");
  return (
    <main className="visits">
      <MyVisits />
    </main>
  );
}
