import type { PolicySection } from "@/lib/privacy";

/**
 * The terms of use (`/terms`; ADR 0021, Google Play's user generated content policy).
 *
 * A draft written from what the code does today. The owner and an attorney approve the words;
 * until then `TERMS_DRAFT` (`@ride/db/terms`) is true and the page says so. New words mean a new
 * `TERMS_VERSION`: `terms.test.ts` fails otherwise, and everyone is asked to agree again.
 */

/** The day the words below last changed. */
export const TERMS_UPDATED = "23 December 2026";

export const TERMS_SECTIONS: PolicySection[] = [
  {
    id: "service",
    title: "What Kasi Move does",
    text: [
      "Kasi Move is a Businesses BlackBox solution. It puts you in touch with drivers, delivery riders, Errand Agents, shops and a pharmacy near you, and shows you the price before you agree to it.",
      "We do not own the vehicles or the shops. Drivers, riders and Errand Agents work for themselves. Each shop sells its own goods, and the pharmacy sells its own medicine.",
    ],
  },
  {
    id: "account",
    title: "Your account",
    list: [
      "You must be 18 or older to have an account. Someone younger may travel with an adult who booked",
      "Use your own phone number, and keep your sign-in codes to yourself. We never ask you for a code",
      "Give a name and a pickup or delivery place that are true, so the person coming can find you",
    ],
  },
  {
    id: "money",
    title: "Paying",
    list: [
      "You pay the driver, rider, Errand Agent, shop or pharmacy directly, in cash or by EFT where the app shows an account. We never hold your money",
      "For a shopping list or a pharmacy order you may be asked for a deposit first. It goes to the Errand Agent or the pharmacy, and they are the ones who return it if it is due back",
      "Pay what the app shows. Nobody may ask you for more",
    ],
  },
  {
    id: "respect",
    title: "What you may not write or do",
    text: ["People read what you write here: notes, questions, answers, messages, names and photos. None of this is allowed, in the app or on a job:"],
    list: [
      "Threats, violence, bullying or harassment",
      "Insults or hate about anyone's race, language, religion, sex, gender, sexuality, disability, health or where they come from",
      "Sexual words, pictures or requests. Anything sexual about a child is reported to the police",
      "Asking for or selling anything illegal, such as drugs, weapons or stolen goods",
      "Lies meant to cheat someone, pretending to be another person, or asking for a code, a PIN or a password",
      "Sharing someone else's phone number, address, health or photo without their permission",
      "Adverts, chain messages, or contacting someone after a job for anything but that job",
    ],
  },
  {
    id: "report",
    title: "Reporting and blocking",
    list: [
      "On a ride, order, list or trip you can tap Report. Our team reads every report. The other person is not told who reported them",
      "You can tap Block on a ride, delivery, list or pharmacy order. We then stop matching the two of you, and neither can write to or call the other in the app. A job already under way is still finished. You can undo it in Profile, under Blocked people",
      "On an event trip everyone travels together, so a block does not change who is on it. Report the person instead",
      "If you break these terms, our team may stop you from starting anything new while we look into it, or for good. You can ask us about it in Help",
      "A false report made to hurt someone breaks these terms too",
    ],
  },
  {
    id: "medicine",
    title: "Medicine and advice",
    text: [
      "Only the pharmacist decides what they can sell you and answers questions about medicine. Our team does not, and no computer answers for them. The app is not for emergencies: call 10177 for an ambulance or 10111 for the police, or 112 from a cellphone.",
    ],
  },
  {
    id: "work",
    title: "If you drive, deliver or shop for others",
    list: [
      "You work for yourself. You need the licence, permit, roadworthy vehicle and insurance that the law asks for, and papers we have checked",
      "You owe us a share of each fee you earn, and joining and monthly fees. The app and our office show you the amounts before you agree to them. We may stop new jobs while too much is owed",
      "Use a customer's address, number and list only for that job",
    ],
  },
  {
    id: "law",
    title: "When something goes wrong",
    text: [
      "Tell us in Help. We will look into it with the person who did the job. South African law applies, and nothing here takes away a right you have under it, such as the Consumer Protection Act.",
    ],
  },
  {
    id: "changes",
    title: "Changes, and leaving",
    text: [
      "If we change these terms, the app shows you the new ones and asks you again. If you do not agree, you can still finish what is under way, and you can delete your account at any time in Profile.",
    ],
  },
];
