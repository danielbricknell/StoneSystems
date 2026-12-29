"use client";

import { useState } from "react";

// Jobber's "Mark as optional" on a quote line: the customer can take it or
// leave it. It counts in the total only while it's included.
export function OptionalFields({ optional: saved = false, selected = false }: { optional?: boolean; selected?: boolean }) {
  const [optional, setOptional] = useState(saved);
  return (
    <>
      <label className="field-inline">
        <input type="checkbox" name="optional" checked={optional} onChange={(event) => setOptional(event.target.checked)} /> Mark
        as optional
      </label>
      {optional && (
        <label className="field-inline">
          <input type="checkbox" name="selected" defaultChecked={saved && selected} /> Include in the total
        </label>
      )}
    </>
  );
}
