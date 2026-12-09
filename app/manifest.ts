import type { MetadataRoute } from "next";
import { getSetting } from "@/lib/settings";

// Makes the site installable as an app (home screen / dock / Start menu).
// The name comes from Settings → Company Settings.
export const dynamic = "force-dynamic";

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  let name = "Stone Systems";
  try {
    name = (await getSetting("company.details")).name || name;
  } catch {
    // Database unavailable: fall back to the default name.
  }
  return {
    id: "/",
    name,
    short_name: name,
    description: "Customers, quotes, jobs, scheduling and invoicing.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#2569b0",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
