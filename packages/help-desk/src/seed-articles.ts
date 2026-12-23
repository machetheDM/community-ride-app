/**
 * The first help articles (ADR 0013), written on 18 December 2026 from the code and
 * docs as they stood that day, so every answer is true of the app as built. Each fact
 * names where it comes from in a comment, so a change there can be found here.
 *
 * The demo seed (packages/db/prisma/seed.ts) stores these as APPROVED so the chat has
 * something to show. That approval is the demo's, not the owner's: before launch the
 * owner reads every one in the portal and approves it there (docs/PLAN.md, AGENTS.md
 * Open). A real deployment starts from DRAFT.
 *
 * The evaluation (eval/run.ts) scores the retriever against exactly this set.
 */

export type SeedAudience = "CUSTOMER" | "OPERATOR" | "BOTH";

export interface SeedArticle {
  slug: string;
  title: string;
  audience: SeedAudience;
  body: string;
  examples: string[];
}

export const SEED_ARTICLES: SeedArticle[] = [
  {
    // apps/customer-app/app/ride/book.tsx; POST /api/rides never takes a price (AGENTS.md Refusals).
    slug: "book-a-ride",
    title: "Booking a ride",
    audience: "CUSTOMER",
    body:
      "To get a ride, open the Home tab, tap Where to? and choose where you are going. The app shows the price of the ride before you book: it is worked out by our server from the route, and it is the price you pay. Tap the button to book the ride. The nearest available driver is asked first, and the ride screen shows when a driver accepts and when they arrive.",
    examples: [
      "How do I book a ride?",
      "How do I get a taxi?",
      "I want to request a lift to town",
      "How do I order a car?",
    ],
  },
  {
    // packages/db/src/lifecycle.ts: the customer may cancel while REQUESTED, ACCEPTED or DRIVER_ARRIVED.
    slug: "cancel-a-ride",
    title: "Cancelling a ride",
    audience: "CUSTOMER",
    body:
      "You can cancel a ride from the ride screen until it starts: while we look for a driver, after a driver accepts, and when the driver has arrived. Once you are in the car, the ride can only end by finishing it; if something is wrong during the trip, report it afterwards from the ride screen.",
    examples: [
      "How do I cancel my ride?",
      "I booked by mistake, can I cancel?",
      "Can I cancel after the driver arrived?",
      "The driver is taking too long, I want to cancel",
    ],
  },
  {
    // AGENTS.md non-negotiable 2 and Refusals: the apps offer cash only.
    slug: "paying-cash",
    title: "Paying: cash to the driver or rider",
    audience: "BOTH",
    body:
      "Payments are cash only for now. You pay the driver, the operator of your event trip, or the delivery rider directly, in cash. Community Ride never holds your money. Card and wallet payments are not available: they need a licensed payment provider, and we will say in the app when that changes.",
    examples: [
      "How do I pay?",
      "Can I pay by card?",
      "Do you take EFT or wallet payments?",
      "Who do I give the cash to?",
    ],
  },
  {
    // packages/db: PricingConfig.platformFeePercent = 30 (seed, schema default, fare.ts fallback).
    slug: "platform-fee",
    title: "Our 30% fee",
    audience: "OPERATOR",
    body:
      "Community Ride's fee is 30% of every ride, event trip and delivery fee. You collect the cash from the passenger or customer, and our share is recorded as owed by you when the job is done. Your statement in the app lists every fee due and every payment you made; what you owe is worked out from those entries.",
    examples: [
      "How much commission do you take?",
      "What is the platform fee?",
      "How much of the fare do I keep?",
      "Why do I owe you money after a trip?",
    ],
  },
  {
    // packages/db/src/trips.ts: OWED_LIMIT_RANDS = 500, owedRefusal; the portal records FEE_PAID.
    slug: "owed-limit",
    title: "The R500 owed limit",
    audience: "OPERATOR",
    body:
      "When the fees you owe go over R500, you are paused: you cannot take new rides, deliveries or event trips until you settle. Pay what you owe as arranged with our team; an admin records the payment, and once you are at or under R500 you can take work again. Your statement shows what you owe right now.",
    examples: [
      "Why can't I take new trips?",
      "It says I owe over the limit",
      "How do I settle my fees?",
      "I am paused because of money I owe",
    ],
  },
  {
    // packages/db/src/trips.ts: MAX_SEATS_PER_REQUEST = 6, SEAT_FLOOR_MINIMUM = 20.
    slug: "event-trips",
    title: "Group trips to events",
    audience: "CUSTOMER",
    body:
      "On the Events tab, open an event and ask for seats from a pickup point near you, up to 6 seats at a time. You offer a price per seat; the app shows the lowest offer it accepts, at least R20 a seat. People going from the same pickup point are pooled into one trip, and an operator chooses to accept it or counter with a higher price. You see it all under your event trips.",
    examples: [
      "How do I get a lift to the event?",
      "How do group trips work?",
      "Can I book seats for my friends to the concert?",
      "Why is there a minimum price per seat?",
    ],
  },
  {
    // packages/db/src/trips.ts: COUNTER_WINDOW_MINUTES = 30.
    slug: "counter-offers",
    title: "When an operator counters your offer",
    audience: "BOTH",
    body:
      "An operator may answer a group trip with a higher price per seat. Every passenger on the trip then has 30 minutes to accept or decline it. If the time runs out, the counter lapses and the trip opens again for other operators. Operators: a counter can be at most twice the highest offer on the trip.",
    examples: [
      "The operator wants more money for my seat",
      "What is a counter offer?",
      "How long do I have to accept the new price?",
      "How much can I counter?",
    ],
  },
  {
    // apps/api/src/lib/group-trips.ts: a 4-digit code per passenger, shown while BOOKED.
    slug: "boarding-code",
    title: "Your boarding code",
    audience: "BOTH",
    body:
      "Once an operator books your event trip, you get a 4-digit boarding code in your event trips. Show it to the operator when you get in, and they enter it to check you in. Keep it to yourself until then: it is how the operator knows the seat is yours. Operators: enter each passenger's code as they board; too many wrong codes lock check-in for the trip.",
    examples: [
      "Where is my boarding code?",
      "What code do I give the driver for the event trip?",
      "How do I check in passengers?",
      "The passenger's code does not work",
    ],
  },
  {
    // packages/db/src/reports.ts: PLATE_WINDOW_HOURS = 2.
    slug: "vehicle-and-plate",
    title: "Seeing the vehicle and number plate",
    audience: "CUSTOMER",
    body:
      "For an event trip, you see the operator's first name and the vehicle once your seat is booked. The number plate appears 2 hours before departure, and only then. Only get into the vehicle with that plate. You can also send a share link to family so they know which vehicle you are in.",
    examples: [
      "Why can't I see the number plate?",
      "Which car is picking me up?",
      "How do I know it is the right vehicle?",
      "Can I share my trip with my family?",
    ],
  },
  {
    // apps/api/src/app/api/orders; the delivery fee is shown at checkout (apps/customer-app store screens).
    slug: "ordering-from-stores",
    title: "Ordering from a store",
    audience: "CUSTOMER",
    body:
      "On the Stores tab, choose a store, add what you want, and check out. The checkout shows the items, the delivery fee and the total before you order, and you pay the rider in cash when it arrives. Follow your order on the Orders tab: the store prepares it, and a scooter rider brings it to you.",
    examples: [
      "How do I order food?",
      "How do I buy from a shop in the app?",
      "Where can I see my order?",
      "How much is delivery?",
    ],
  },
  {
    // apps/api/src/lib/delivery.ts: HANDOVER_MAX_ATTEMPTS = 5.
    slug: "delivery-code",
    title: "Your delivery code",
    audience: "CUSTOMER",
    body:
      "Each delivery has a 4-digit handover code, shown on your order. Give it to the rider only once you have your order in your hands: the rider enters it to finish the delivery. After 5 wrong codes the delivery is locked and our team closes it, so ask here for a person if that happens.",
    examples: [
      "What is the code for my delivery?",
      "The rider is asking me for a code",
      "Where do I find my delivery code?",
      "Should I give the rider my code before I get my food?",
    ],
  },
  {
    // apps/api/src/app/api/deliveries/[id]/status/route.ts and lib/delivery.ts.
    slug: "finishing-a-delivery",
    title: "Finishing a delivery: the customer's code",
    audience: "OPERATOR",
    body:
      "To mark a delivery as delivered, hand over the order and enter the 4-digit code the customer gives you. The app tells you how many tries are left. After 5 wrong codes the delivery is locked; do not leave the order with anyone else. Ask here for a person and our team will close it.",
    examples: [
      "The customer's code is wrong",
      "How do I complete a delivery?",
      "The delivery is locked after wrong codes",
      "The customer does not have the code",
    ],
  },
  {
    // packages/db/src/reports.ts: REPORT_WINDOW_DAYS = 30, REPORTS_PER_DAY = 5; ADR 0011.
    slug: "reporting",
    title: "Reporting a driver, operator or passenger",
    audience: "BOTH",
    body:
      "Open the ride or event trip and tap Report, up to 30 days after it. Choose what happened and say it in a few words. Our team reads every report; the person you report is not told who sent it. You see when your report was received and when it was reviewed. One report per trip; if you have more to say, ask here for a person.",
    examples: [
      "How do I report a driver?",
      "The driver was rude",
      "I want to complain about a passenger",
      "Someone drove dangerously, what can I do?",
    ],
  },
  {
    // apps/*/app/report.tsx: the danger banner and 10111.
    slug: "emergency",
    title: "In danger right now",
    audience: "BOTH",
    body:
      "If you are in danger now, call the police on 10111, or 112 from a cellphone. This chat and our team are not an emergency service and cannot send help. When you are safe, report what happened from the ride or trip screen.",
    examples: [
      "I am in danger",
      "The driver is threatening me",
      "Emergency, I need help now",
      "I feel unsafe in the car",
    ],
  },
  {
    // @ride/db/refresh signOutEverywhere; the profile screens (ADR 0010).
    slug: "sign-out-everywhere",
    title: "Lost phone: signing out everywhere",
    audience: "BOTH",
    body:
      "If your phone is lost or stolen, sign in on another phone with your number, open Profile and tap Sign out on all devices. Every phone signed in to your account then has to verify the number again. If you cannot get a new SIM with your number, ask here for a person.",
    examples: [
      "My phone was stolen",
      "How do I log out of all devices?",
      "Someone else has my phone and my account",
      "Sign out everywhere",
    ],
  },
  {
    // packages/db/src/otp.ts: 6 digits, 10 minutes, send caps; apps/*/lib/phone.ts (+27).
    slug: "sign-in-code",
    title: "Signing in with a code",
    audience: "BOTH",
    body:
      "Enter your cellphone number after +27, without the first 0, and we send you a 6-digit code by SMS. The code works for 10 minutes. If it does not arrive, wait a minute before asking for another: there is a limit on how many codes one number can get, to stop others using your number. After too many wrong codes, sign-in waits for 15 minutes.",
    examples: [
      "I did not get my code",
      "How do I sign in?",
      "The OTP is not working",
      "It says too many attempts",
    ],
  },
  {
    // packages/db/src/trips.ts: REQUIRED_OPERATOR_DOCUMENTS, missingDocuments.
    slug: "operator-documents",
    title: "Documents operators need for event trips",
    audience: "OPERATOR",
    body:
      "To see group trips to events you need four documents verified by our team: your driving permit, your operating licence, your vehicle licence and your insurance. Upload them from the operator screen. If one expires or is rejected, event trips are hidden until a new one is verified.",
    examples: [
      "Why can't I see event trips?",
      "What documents do I need?",
      "How do I upload my licence?",
      "My insurance expired",
    ],
  },
  {
    // packages/db/src/crypto.ts, AGENTS.md non-negotiable 6 (POPIA).
    slug: "your-information",
    title: "Your personal information",
    audience: "BOTH",
    body:
      "We keep what the service needs: your name, your number, your trips and orders. Identity numbers are encrypted, and only the last four digits are ever shown. To delete your account and your information, open Profile and tap Delete my account. You may also ask what we hold about you, or ask us to correct it. Ask here for a person and start your message with \"Information request\": a person on our team answers it.",
    examples: [
      "What information do you keep about me?",
      "How do I delete my account?",
      "I want my data removed",
      "Who can see my ID number?",
    ],
  },
  {
    // apps/*/app/(tabs)/profile.tsx: the support chat itself (ADR 0013).
    slug: "about-this-chat",
    title: "How this help chat works",
    audience: "BOTH",
    body:
      "This chat answers with help articles written and checked by our team, word for word. It does not make up answers. When none fits your question, or you ask for a person, you can send your question to our team; their reply appears here under your questions.",
    examples: [
      "Are you a robot?",
      "Who writes these answers?",
      "Where do I see the team's reply?",
      "How does this chat work?",
    ],
  },
];
