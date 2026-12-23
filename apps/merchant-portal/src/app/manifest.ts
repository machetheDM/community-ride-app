import type { MetadataRoute } from "next";

/**
 * Makes the portal installable: a vendor with no laptop adds the store dashboard to a
 * tablet's home screen and it opens full screen, like an app (docs/ui/round-2-direction.md,
 * "Installing"). Chrome needs only this manifest, its icons and HTTPS to offer "Install";
 * there is deliberately no service worker, so no signed-in page is ever cached on the device.
 *
 * Both colours are --color-deep in globals.css, the green the portal opens on: the bar the
 * system draws above the app, and the ground behind the icon while it starts.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/dashboard",
    name: "Kasi Move store dashboard",
    short_name: "Kasi Move store",
    description: "Orders, products and your store on Kasi Move.",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#06281d",
    theme_color: "#06281d",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
