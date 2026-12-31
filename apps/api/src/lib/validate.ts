import { z, ZodSchema, ZodError } from "zod";
import { NextRequest } from "next/server";
import { DELIVERY_STATUSES, ORDER_STATUSES, RIDE_STATUSES } from "@ride/db/lifecycle";
import { REPORT_CATEGORIES, REPORT_NOTE_MAX, REPORT_NOTE_MIN } from "@ride/db/reports";
import { ValidationError } from "./errors";

export async function parseBody<T>(req: NextRequest, schema: ZodSchema<T>): Promise<T> {
  try {
    const body = await req.json();
    return schema.parse(body);
  } catch (error) {
    if (error instanceof ZodError) {
      const fields: Record<string, string[]> = {};
      for (const issue of error.issues) {
        const path = issue.path.join(".") || "_root";
        if (!fields[path]) fields[path] = [];
        fields[path].push(issue.message);
      }
      throw new ValidationError("Validation failed", fields);
    }
    throw new ValidationError("Invalid request body");
  }
}

export function parseQuery<T>(req: NextRequest, schema: ZodSchema<T>): T {
  const { searchParams } = new URL(req.url);
  const raw: Record<string, string> = {};
  searchParams.forEach((value, key) => {
    raw[key] = value;
  });
  try {
    return schema.parse(raw);
  } catch (error) {
    if (error instanceof ZodError) {
      const fields: Record<string, string[]> = {};
      for (const issue of error.issues) {
        const path = issue.path.join(".") || "_root";
        if (!fields[path]) fields[path] = [];
        fields[path].push(issue.message);
      }
      throw new ValidationError("Invalid query parameters", fields);
    }
    throw new ValidationError("Invalid query parameters");
  }
}

// ── Common Schemas ──

export const phoneSchema = z
  .string()
  .min(1, "Phone number is required")
  .transform((p) => {
    const digits = p.replace(/\D/g, "");
    if (digits.startsWith("0") && digits.length === 10) return "+27" + digits.slice(1);
    if (digits.startsWith("27") && digits.length === 11) return "+" + digits;
    if (digits.startsWith("27") && digits.length === 12) return "+" + digits;
    return "+" + digits;
  })
  .pipe(z.string().min(10, "Invalid phone number"));

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

/**
 * Note the absence of `fareEstimate`.
 *
 * It used to be accepted from the client and stored verbatim, which made the price
 * of a ride whatever the caller said it was. The server now derives it from the
 * routed distance and `PricingConfig` (see `lib/fare.ts`). Zod strips unknown keys
 * by default, so an older app build still sending the field is harmless — the value
 * is simply discarded rather than trusted.
 *
 * Coordinates stay optional: when the app supplies them (from autocomplete) the
 * server uses them directly, and when it does not the server geocodes the address
 * itself. Either way a ride is never stored at 0,0 the way it was before.
 */
export const rideCreateSchema = z.object({
  pickupAddress: z.string().min(1, "Pickup address is required").max(300),
  dropoffAddress: z.string().min(1, "Dropoff address is required").max(300),
  pickupLat: z.number().min(-90).max(90).optional(),
  pickupLng: z.number().min(-180).max(180).optional(),
  dropoffLat: z.number().min(-90).max(90).optional(),
  dropoffLng: z.number().min(-180).max(180).optional(),
  vehicleType: z.enum(["SEDAN", "MINIVAN", "BAKKIE", "SCOOTER", "BICYCLE"]).default("SEDAN"),
  paymentMethod: z.enum(["CASH", "CARD", "YOCO", "OZOW", "WALLET"]).default("CASH"),
  scheduledAt: z.string().datetime().optional(),
  /**
   * How many people ride (R1). A count, never a price: the server multiplies its
   * own fare by it and checks it against the vehicle's seats.
   */
  passengers: z.number().int().min(1).max(15).default(1),
  /** Where exactly, when the pickup has no name: "blue gate next to the spaza" (R2). */
  pickupNote: z
    .string()
    .trim()
    .max(140, "Keep the note under 140 characters")
    .optional()
    .transform((n) => (n ? n : undefined)),
});

// ── Maps proxy schemas ──

const latLngSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

export const geocodeSchema = z.object({
  address: z.string().min(1, "Address is required").max(300),
});

/**
 * The phone's position, to be named after the nearest place (R2). Any point on
 * Earth parses; one outside South Africa is answered unnamed without a Maps call.
 */
export const reverseGeocodeSchema = latLngSchema;

export const routeSchema = z.object({
  origin: latLngSchema,
  destination: latLngSchema,
});

export const autocompleteSchema = z.object({
  input: z.string().min(1, "Search text is required").max(200),
  // Required, not optional: without it every request is billed, instead of at
  // most the first 12 for each address.
  sessionToken: z.string().min(8).max(64),
  bias: z
    .object({
      center: latLngSchema,
      radiusMeters: z.number().min(1).max(50_000),
    })
    .optional(),
});

export const placeResolveSchema = z.object({
  placeId: z.string().min(1, "Place ID is required").max(300),
  sessionToken: z.string().min(8).max(64),
});

export const fareQuoteSchema = z.object({
  origin: latLngSchema,
  destination: latLngSchema,
  vehicleType: z.enum(["SEDAN", "MINIVAN", "BAKKIE", "SCOOTER", "BICYCLE"]).default("SEDAN"),
  /** People travelling (R1); a type that cannot carry this many is quoted as unavailable. */
  passengers: z.number().int().min(1).max(15).default(1),
});

/** A free-text reason: trimmed, and blank treated as absent so "   " is no reason. */
const reasonSchema = z
  .string()
  .trim()
  .max(500)
  .optional()
  .transform((r) => (r ? r : undefined));

/**
 * A ride status change. The status must be one the schema knows (anything else
 * is a 400); whether this caller may make this move from the ride's current
 * status is `@ride/db/lifecycle`'s question, asked by the route.
 *
 * Note the absence of `fareActual`. It used to be read straight from the body,
 * so the driver could complete a trip at R0 or R5,000 (PLAN.md hole 4). The
 * server now sets it on completion. Zod strips unknown keys, so a driver app
 * that still sends the field gets its trip completed at the server's fare, not
 * an error.
 */
export const rideTransitionSchema = z.object({
  status: z.enum(RIDE_STATUSES),
  cancelReason: reasonSchema,
  /**
   * The driver's choice, when accepting a ride for two or more, to give the group
   * discount (R1). A yes or no, never a percentage: the size is `PricingConfig`'s.
   */
  groupDiscount: z.boolean().optional(),
});

const orderItemSchema = z.object({
  productId: z.string().min(1),
  quantity: z.number().int().min(1).max(99),
  notes: z.string().max(200).optional(),
});

/** The delivery fee on the customer's screen, only ever compared with the server's (`unseenFeeRefusal`). */
export const shownFeeSchema = z.string().regex(/^\d{1,6}\.\d{2}$/).optional();

export const orderCreateSchema = z.object({
  storeId: z.string().min(1, "Store ID is required"),
  items: z
    .array(orderItemSchema)
    .min(1, "At least one item is required")
    .max(50, "Too many items")
    // One line per product. Two lines for the same product would each pass the
    // stock check on their own and together oversell it.
    .refine((items) => new Set(items.map((i) => i.productId)).size === items.length, {
      message: "Each product may appear only once; set its quantity instead",
    }),
  deliveryAddress: z.string().min(1, "Delivery address is required").max(300),
  deliveryLat: z.number().min(-90).max(90).optional(),
  deliveryLng: z.number().min(-180).max(180).optional(),
  notes: z.string().max(500).optional(),
  paymentMethod: z.enum(["CASH", "CARD", "YOCO", "OZOW", "WALLET"]).default("CASH"),
  shownDeliveryFee: shownFeeSchema,
});

/**
 * An order status change. Every order status parses, including the two only the
 * delivery lifecycle may set, so that asking for OUT_FOR_DELIVERY is refused as
 * "not your move" (403) rather than as a malformed request.
 */
export const orderStatusSchema = z.object({
  status: z.enum(ORDER_STATUSES),
  cancelReason: reasonSchema,
});

/**
 * A delivery fee quote: how many items (units) are in the cart. The most an order
 * can hold is 50 lines of 99, so a larger number is not a cart (backlog R4).
 */
export const deliveryQuoteQuerySchema = z.object({
  items: z.coerce.number().int().min(1, "At least one item").max(50 * 99, "Too many items"),
});

/** The same, with where it goes. */
export const deliveryQuoteSchema = deliveryQuoteQuerySchema.extend({
  lat: latLngSchema.shape.lat.optional(),
  lng: latLngSchema.shape.lng.optional(),
});

export const orderListQuerySchema = z.object({
  status: z.enum(ORDER_STATUSES).optional(),
});

export const otpRequestSchema = z.object({
  phone: phoneSchema,
});

export const otpVerifySchema = z.object({
  phone: phoneSchema,
  code: z.string().length(6, "OTP must be 6 digits"),
});

/** The 4-digit handover code a customer reads out at the door. */
export const handoverCodeSchema = z.string().regex(/^\d{4}$/, "The handover code is 4 digits");

/**
 * A rider's move on a delivery they hold. Accepting one is its own route
 * (`deliveries/[id]/accept`), because it checks the rider's standing rather than
 * their assignment, so PENDING and ASSIGNED are not statuses a rider can send.
 * DELIVERED needs the customer's handover code (PLAN.md Phase 2.5).
 */
export const deliveryStatusSchema = z
  .object({
    status: z.enum(DELIVERY_STATUSES).refine((s) => s !== "PENDING" && s !== "ASSIGNED", {
      message: "Accept a delivery with POST /api/deliveries/{id}/accept",
    }),
    failReason: reasonSchema,
    handoverCode: handoverCodeSchema.optional(),
  })
  .refine((d) => d.status !== "DELIVERED" || d.handoverCode !== undefined, {
    message: "Ask the customer for their 4-digit handover code",
    path: ["handoverCode"],
  });

/**
 * A scooter rider's own status and position: the same rules as a driver's,
 * without a heading, which nothing on the delivery side reads.
 */
export const riderUpdateSchema = z
  .object({
    isOnline: z.boolean().optional(),
    currentLat: z.number().min(-90).max(90).optional(),
    currentLng: z.number().min(-180).max(180).optional(),
  })
  .refine((d) => (d.currentLat === undefined) === (d.currentLng === undefined), {
    message: "currentLat and currentLng must be sent together",
    path: ["currentLat"],
  });

export const pushTokenSchema = z.object({
  // Bounded: this value is stored and later sent upstream. Expo tokens run to
  // about 50 characters and FCM registration tokens to roughly 200.
  token: z.string().min(1, "Push token is required").max(512),
});

/**
 * A driver's own status and position.
 *
 * The route used to spread the raw body into the update, so a driver could
 * report latitude 1e9, a heading of "north", or `isOnline: "yes"`, and Prisma
 * would either store it or throw a 500 (threat model RD-8). A position is a pair
 * or nothing: a latitude without its longitude is not a place.
 */
export const driverUpdateSchema = z
  .object({
    isOnline: z.boolean().optional(),
    currentLat: z.number().min(-90).max(90).optional(),
    currentLng: z.number().min(-180).max(180).optional(),
    heading: z.number().min(0).max(360).optional(),
  })
  .refine((d) => (d.currentLat === undefined) === (d.currentLng === undefined), {
    message: "currentLat and currentLng must be sent together",
    path: ["currentLat"],
  });

// ─── Event group trips (docs/PLAN.md Phase 3.4 to 3.9) ───────

const rands = z.coerce.number().positive("Offer a price per seat in rands").max(10_000);

/**
 * A passenger's request for seats. There is no total and no fee here: the
 * server prices the floor from the pickup point and the venue, and refuses an
 * offer below it (threat model PL-1).
 */
export const tripRequestCreateSchema = z.object({
  pickupPointId: z.string().min(1).max(64),
  direction: z.enum(["TO_EVENT", "FROM_EVENT"]).default("TO_EVENT"),
  seats: z.coerce.number().int().min(1).max(6),
  pricePerSeat: rands,
  channel: z.string().max(16).optional(),
});

export const counterSchema = z.object({ pricePerSeat: rands });

export const counterResponseSchema = z.object({ accept: z.boolean() });

export const checkInSchema = z.object({ code: z.string().regex(/^\d{4}$/, "The boarding code is 4 digits") });

export const operatorDocumentSchema = z.object({
  kind: z.enum(["DRIVING_PERMIT", "OPERATING_LICENCE", "VEHICLE_LICENCE", "INSURANCE"]),
  reference: z.string().trim().min(4, "Enter the document number").max(40),
  expiresOn: z.coerce.date().optional(),
});

// ── Reports (threat model PL-4) ──

/**
 * A report: a category and a short note. Which categories a side may use is
 * checked in `fileReport`, once the database has said which side the caller is on.
 */
export const reportSchema = z.object({
  category: z.enum(REPORT_CATEGORIES),
  note: z
    .string()
    .trim()
    .min(REPORT_NOTE_MIN, "Say in a sentence what happened")
    .max(REPORT_NOTE_MAX, `At most ${REPORT_NOTE_MAX} characters; the team reviewing it will ask for more`),
});

/** The other person on a job, as the caller knows them. Never a user id: the server looks them up (MS-2). */
const personSchema = z.enum(["RIDER", "STORE", "PAYEE", "CUSTOMER"]);

/**
 * A report from an order, a list or a pharmacy order (ADR 0021). `messageId` points at one of the
 * pharmacist's messages; its words go to our team only with `shareMessage` (MS-1).
 */
export const jobReportSchema = reportSchema.extend({
  about: personSchema,
  messageId: z.string().min(1).max(64).optional(),
  shareMessage: z.boolean().default(false),
});

export const blockSchema = z.object({
  job: z.enum(["RIDE", "ORDER", "ERRAND"]),
  id: z.string().min(1).max(64),
  /** Not needed for a ride, which has one other person. */
  about: personSchema.optional(),
});

export const termsAcceptSchema = z.object({
  version: z.string().min(1).max(40),
  app: z.enum(["customer", "driver"]),
});

// ─── Support chat (ADR 0013) ──────────────────────────────────

/** A question for the chat. Longer than the chat reads is refused, not cut, so nothing is silently dropped. */
export const supportAskSchema = z.object({
  question: z.string().trim().min(1, "Type a question").max(500, "At most 500 characters"),
});

const supportMessage = z
  .string()
  .trim()
  .min(2, "Write a few words for our team")
  .max(1000, "At most 1000 characters; our team will ask for more if they need it");

/** Sending a question to a person, with the approved article the chat showed, if any. */
export const supportTicketSchema = z.object({
  message: supportMessage,
  articleId: z.string().trim().min(1).max(64).optional(),
});

export const supportReplySchema = z.object({ message: supportMessage });
