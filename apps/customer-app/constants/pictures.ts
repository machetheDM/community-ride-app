import type { ImageSourcePropType } from "react-native";

/**
 * The generated pictures of the new look (the owner's choice, 22 December 2026: placeholders
 * first). Each name is one numbered prompt in docs/ui/kasi-move/new-look/image-prompts.md, with
 * its size and its weight limit. Until a picture exists the screen shows our own drawing or an
 * icon, never an empty box.
 *
 * To place one: save it in assets/images/look/ at the size the prompt gives (cut out, WebP or
 * PNG) and add its line below, for example
 *
 *   bannerFood: require("../assets/images/look/02-banner-kota.webp"),
 *
 * Never a product: a product shows the store's own approved photo or "No photo yet"
 * (components/ProductPhotos.tsx).
 */
export type PictureName =
  | "welcomeRider" | "bannerFood" | "bannerMinibus"
  | "tileRide" | "tileFood" | "tileGrocery" | "tilePharmacy" | "tileFashion" | "tileHardware"
  | "vehicleSedan" | "vehicleMinivan" | "vehicleBakkie" | "vehicleScooter" | "vehicleBicycle";

export const PICTURES: Partial<Record<PictureName, ImageSourcePropType>> = {};

/** The booking screen's vehicle types and their pictures. */
export const VEHICLE_PICTURE: Record<string, PictureName> = {
  SEDAN: "vehicleSedan",
  MINIVAN: "vehicleMinivan",
  BAKKIE: "vehicleBakkie",
  SCOOTER: "vehicleScooter",
  BICYCLE: "vehicleBicycle",
};
