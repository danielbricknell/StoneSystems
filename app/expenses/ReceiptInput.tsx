"use client";

import { useState } from "react";
import { shrinkPhoto } from "@/lib/offline-store";
import { MAX_RECEIPT_BYTES, RECEIPT_TYPES } from "./receipt-limits";

// Take a photo of the receipt or pick a file. Photos are made smaller before
// they're sent, so they go through on a weak signal.
export function ReceiptInput({ label }: { label: string }) {
  const [message, setMessage] = useState("");
  return (
    <div className="field">
      <label htmlFor="receipt">{label}</label>
      <input
        id="receipt"
        name="receipt"
        type="file"
        accept={RECEIPT_TYPES.join(",")}
        onChange={async (event) => {
          const input = event.currentTarget;
          const file = input.files?.[0];
          input.setCustomValidity("");
          setMessage("");
          if (!file) return;
          if (file.type.startsWith("image/")) {
            setMessage("Getting the photo ready…");
            input.setCustomValidity("The photo is still being made ready. Try again in a moment.");
            const small = await shrinkPhoto(file);
            if (input.files?.[0] !== file) return; // another file was picked meanwhile
            if (small !== file) {
              const files = new DataTransfer();
              files.items.add(new File([small], file.name.replace(/\.\w+$/, "") + ".jpg", { type: small.type }));
              input.files = files.files;
            }
            input.setCustomValidity("");
            setMessage("");
          }
          if ((input.files?.[0]?.size ?? 0) > MAX_RECEIPT_BYTES) {
            input.setCustomValidity("That file is too big. Use a photo, or a PDF of up to 4 MB.");
            input.reportValidity();
          }
        }}
      />
      <span className="meta" role="status">
        {message || "A photo or a PDF."}
      </span>
    </div>
  );
}
