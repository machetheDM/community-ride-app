import { DELETED_ITEMS, KEPT_ITEMS, LEAVES_LATER } from "@ride/db/account-deletion";

/**
 * The privacy policy (`/privacy`; ADR 0019, POPIA s18, Google Play's User Data policy).
 *
 * Every line states what the code does today. Change a line with the code it describes, and
 * with the data safety table in docs/store-release.md, which must say the same.
 */

/** The day the words below last changed. A test fails when they change and this does not. */
export const POLICY_UPDATED = "29 December 2026";

export interface PrivacyContact {
  responsibleParty: string;
  address: string;
  informationOfficer: string;
  email: string;
}

/** Who answers for the information, or null while any part is unset: the page is then a draft. */
export function privacyContact(env: Record<string, string | undefined> = process.env): PrivacyContact | null {
  const contact = {
    responsibleParty: env.PRIVACY_RESPONSIBLE_PARTY?.trim() ?? "",
    address: env.PRIVACY_ADDRESS?.trim() ?? "",
    informationOfficer: env.PRIVACY_INFORMATION_OFFICER?.trim() ?? "",
    email: env.PRIVACY_EMAIL?.trim() ?? "",
  };
  const complete = Object.values(contact).every((v) => v !== "") && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email);
  return complete ? contact : null;
}

export interface PolicySection {
  id: string;
  title: string;
  text?: string[];
  list?: readonly string[];
}

export const POLICY_SECTIONS: PolicySection[] = [
  {
    id: "collect",
    title: "What we collect",
    list: [
      "Your phone number, to sign you in with a code. Your name, if you give it",
      "A profile photo, only if you add one. We remove the place and time your phone writes into it",
      "Where you are, only while the app is open and only when you use it for a pickup or a delivery place. You can type an address instead",
      "If you drive or deliver: your position while you work with the app open. We never read it when the app is closed",
      "If you drive or deliver: when you are online, to see at what times we have too few drivers and riders. We delete it after 12 months",
      "Your rides, event trips, orders, delivery addresses and any note you type for the driver, the shop or the rider",
      "If you send a shopping list or a pharmacy order: the list, your messages about it, till slips, and a photo of your prescription if one is needed",
      "What you write to our help team, reports about other people, and the people you block",
      "Which version of our terms of use you accepted, and when",
      "A code from your phone that lets us send you notifications",
      "If you drive, deliver or shop for others: your ID number, licence and permit numbers, your vehicle and its number plate, the fees you owe and paid, and an Errand Agent's bank account",
      "Your internet address, in our server logs and when you sign in or something important changes on your account",
    ],
  },
  {
    id: "use",
    title: "What we use it for",
    list: [
      "To sign you in, and to arrange and price your rides, trips and deliveries",
      "To tell you when something happens on a ride or order",
      "To show you and the other person on a job who to look for, if you add a photo",
      "To keep people safe, stop misuse and look into reports",
      "To keep records of the fees between us and our drivers, riders and Errand Agents",
      "To count how the service is used, under a code in place of your identity",
      "To send you reminders and suggestions, only if you turn them on in your profile. They are off until you do",
    ],
  },
  {
    id: "health",
    title: "Pharmacy orders",
    text: [
      "What you ask a pharmacy for is health information. We store it encrypted, and only you and the pharmacy can read it. We never use it for statistics or suggestions. The order's text and the photo of your prescription are deleted when the order is sealed, declined or cancelled. The messages stay until you delete your account. If you report a message from the pharmacist, our team sees its words only if you choose to send them.",
    ],
  },
  {
    id: "share",
    title: "Who sees it",
    list: [
      "The driver, rider or Errand Agent on your job sees your first name and what they need to do it. They can call you while the job is active, and the phone then shows your number",
      "You see the first name and vehicle of the person on your job",
      "If you add a profile photo, our team checks it first. Then the other person on your ride, order or shopping list sees it in the app, only while the job is running. The people on an event trip, shops, the pharmacy and anyone you send a trip link to do not see it. A photo you added before this stays private until you add it again. Changing or removing a photo deletes the old one",
      "The shop or pharmacy sees the order you placed with it",
      "If you report someone on a ride, delivery or shopping list for an offensive message, our team also gets what they wrote to you on that job. They are not told who reported them",
      "Google Cloud runs our servers and database in Johannesburg. Google Maps receives the places you search for and the points of a trip, to find addresses and routes",
      "BulkSMS.com receives your phone number and the sign-in code, and nothing else",
      "Expo and Google deliver notifications to your phone. A notification never holds a name, an address or a phone number",
      "We do not sell your information, and we show no adverts from other companies",
    ],
    text: ["Google and Expo may handle some of this outside South Africa."],
  },
  {
    id: "protect",
    title: "How we protect it",
    list: [
      "Everything between your phone and our servers is encrypted",
      "ID numbers, document numbers, bank accounts, pharmacy text and safety reports are encrypted again in our database",
      "Our apps show at most the last four digits of anyone's phone number",
      "Only our own services can reach the database, and important changes are logged",
    ],
  },
  {
    id: "keep",
    title: "How long we keep it",
    text: ["We keep your account and its history until you delete the account. Then this is deleted at once:"],
    list: DELETED_ITEMS,
  },
  { id: "kept", title: "What stays after you delete your account", list: KEPT_ITEMS },
  { id: "later", title: "What leaves a little later", list: LEAVES_LATER },
  {
    id: "rights",
    title: "Your rights",
    text: [
      "Under South Africa's Protection of Personal Information Act (POPIA) you may ask what we hold about you, ask us to correct or delete it, and object to how we use it. You can turn reminders and suggestions off at any time in your profile.",
    ],
  },
];
