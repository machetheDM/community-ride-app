import type { MetadataRoute } from "next";

/**
 * Makes the portal installable: a vendor with no laptop adds the store dashboard to a
 * tablet's home screen and it opens full screen, like an app (docs/ui/round-2-direction.md,
 * "Installing"). Chrome needs only this manifest, its icons and HTTPS to offer "Install";
 * there is deliberately no service worker, so no signed-in page is ever cached on the device.
 *
 * Colours are the tokens in globals.css: --color-canvas for the bar the system draws above
 * the app (it matches the portal's own top bar) and --color-surface behind the splash.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/dashboard",
    name: "Community Ride store dashboard",
    short_name: "CR Dashboard",
    description: "Orders, products and your store on Community Ride.",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#f7f7f4",
    theme_color: "#ffffff",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
