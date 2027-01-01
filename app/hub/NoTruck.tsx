import Link from "next/link";
import { allows, type Access } from "@/lib/permission-rules";

/** In place of a truck's list when they have no truck. */
export function NoTruck({ person, access }: { person?: { fullName: string }; access: Access }) {
  return (
    <p className="empty">
      {person ? `${person.fullName} has` : "You have"} no truck assigned.{" "}
      {allows(access, "offices", "edit") ? (
        <>
          Assign one in <Link href="/offices">Offices</Link>.
        </>
      ) : (
        "Ask the office to assign one."
      )}
    </p>
  );
}
