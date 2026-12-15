// What a receipt can be. Vercel refuses uploads over 4.5 MB (a technical
// limit, not a business setting); photos are shrunk on the device first.
export const MAX_RECEIPT_BYTES = 4 * 1024 * 1024;
export const RECEIPT_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/heic", "application/pdf"];

export const EXPENSE_ERRORS: Record<string, string> = {
  missing: "Enter what it was, the date and an amount above zero.",
  future: "The date can't be in the future.",
  receipt: "The receipt has to be a photo or a PDF of up to 4 MB.",
};
