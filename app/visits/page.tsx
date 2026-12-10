import { MyVisits } from "./MyVisits";

// My Visits: the signed-in person's own visits. Everything on it comes from
// the copy kept on the device (lib/offline-store.ts), so the service worker
// can open it with no signal. Nothing here may depend on server data.
export default function MyVisitsPage() {
  return (
    <main className="visits">
      <MyVisits />
    </main>
  );
}
