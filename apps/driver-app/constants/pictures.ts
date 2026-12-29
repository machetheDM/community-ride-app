// expo-env.d.ts has this too, but it is generated and not committed, so CI has only this line.
/// <reference types="expo/types/metro-require" />
import type { ImageSourcePropType } from "react-native";

/**
 * The generated pictures of the new look (the owner's decision, 22 December 2026: placeholders
 * first). Each slot has one named file. Save a picture under that name in assets/images/look/ and
 * it appears, with no code change; until then the screen shows our own drawing or an icon, never
 * an empty box. The prompts, sizes and weight limits are in
 * docs/ui/kasi-move/new-look/image-prompts.md, and scripts/check-app-look.mjs refuses a file here
 * with any other name or over its weight.
 *
 * Never a product: a product shows the store's own approved photo or "No photo yet"
 * (components/ProductPhotos.tsx).
 */
export const PICTURE_FILES = {
  welcomeRider: "01-welcome-rider.png",
  bannerFood: "02-banner-kota.png",
  bannerMinibus: "03-banner-minibus.png",
  tileRide: "04-tile-ride.png",
  tileFood: "05-tile-food.png",
  tileGrocery: "06-tile-grocery.png",
  tilePharmacy: "07-tile-pharmacy.png",
  tileFashion: "08-tile-fashion.png",
  tileHardware: "09-tile-hardware.png",
  vehicleSedan: "10-vehicle-sedan.png",
  vehicleMinivan: "11-vehicle-minivan.png",
  vehicleBakkie: "12-vehicle-bakkie.png",
  vehicleScooter: "13-vehicle-scooter.png",
  vehicleBicycle: "14-vehicle-bicycle.png",
  basket: "15-object-basket.png",
  pharmacyBag: "16-object-pharmacy-bag.png",
  parcel: "17-object-parcel.png",
  stage: "18-object-stage.png",
  cash: "19-object-cash.png",
  shoppingList: "20-object-shopping-list.png",
} as const;

export type PictureName = keyof typeof PICTURE_FILES;

/** Whatever pictures are in the folder when the app is bundled. Metro reads the folder, not this list. */
const placed = require.context("../assets/images/look", false, /\.png$/);

/** The slot's picture, or undefined while it has none. */
export function pictureFor(name: PictureName): ImageSourcePropType | undefined {
  const key = `./${PICTURE_FILES[name]}`;
  return placed.keys().includes(key) ? (placed(key) as ImageSourcePropType) : undefined;
}

/** The booking screen's vehicle types and their pictures. */
export const VEHICLE_PICTURE: Record<string, PictureName> = {
  SEDAN: "vehicleSedan",
  MINIVAN: "vehicleMinivan",
  // The nearest render we have to a minibus.
  MINIBUS: "vehicleMinivan",
  BAKKIE: "vehicleBakkie",
  SCOOTER: "vehicleScooter",
  BICYCLE: "vehicleBicycle",
};
