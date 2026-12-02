// The business agreement (issue #154): what a business agrees to when it lists on The Plug. One copy, used for the
// page a business reads, the signing, and the fingerprint stored with the signature, so the record always matches the
// exact text they saw. A DRAFT until the lawyer has reviewed it: change AGREEMENT_VERSION whenever the text changes.
import { CONCIERGE_FEE_PERCENT } from "./fees";

export const AGREEMENT_VERSION = "1.0 (draft for legal review)";

export type AgreementSection = { title: string; points: string[] };

export const AGREEMENT: AgreementSection[] = [
  {
    title: "1. Who this agreement is between",
    points: [
      "This agreement is between The Plug Africa (\"The Plug\", \"we\") and the business named when it is signed (\"you\"). It applies from the moment you sign it on theplugafrica.org.",
      "The person signing confirms they are allowed to sign for the business.",
    ],
  },
  {
    title: "2. What The Plug does for you",
    points: [
      "We list your business on theplugafrica.org once our team has checked it, and show customers your details, photos, services, reviews and verification status.",
      "We send you customers: people who contact you directly through your listing (each with a PLG- reference code), and customers our concierge brings to you (with a CNC- reference).",
      "Some businesses, such as lawyers, are reached only through our concierge. If that applies to you, your contact details are never shown and every customer comes through the concierge.",
    ],
  },
  {
    title: "3. Checks before you go live",
    points: [
      "Before your listing goes live, you email our team the documents we ask for (such as your business registration, the owner's ID, your TIN, proof of address and any licence your trade needs) at hello@theplugafrica.org, quoting your reference.",
      "Our team checks them and may visit your address. The website does not store your documents.",
      "While we check, your listing may appear marked \"In review\". It shows as \"Verified\" only when every check has passed. You must tell us promptly if anything we checked changes or expires.",
    ],
  },
  {
    title: "4. Fees",
    points: [
      "Monthly listing fee: a fixed fee each month to keep your listing live. The amount is shown in your dashboard before it starts, and it starts only when your listing is Verified. It is charged in Ghana cedis through Paystack.",
      `Commission: ${CONCIERGE_FEE_PERCENT}% of the agreed price of every deal you make with a customer who came to you through The Plug, whether they contacted you directly or our concierge arranged it.`,
      "The Plug never handles the money a customer pays you for your goods or services. We only collect our own fees, through Paystack.",
      "Fees are due within 14 days of the payment link being sent. We may pause your listing while fees are overdue.",
    ],
  },
  {
    title: "5. Recording deals honestly",
    points: [
      "You agree to record every deal you make with a customer who came through The Plug, with its true agreed price, in your dashboard or when we ask. Customers are asked to confirm the price.",
      "You agree not to move a customer off The Plug to avoid our fee. A deal with a customer The Plug introduced to you, for the same need, within 12 months of the introduction counts as a deal through The Plug.",
      "If a customer reports a problem, we will contact you and may ask for records of the deal.",
    ],
  },
  {
    title: "6. How you treat customers",
    points: [
      "You will describe your business, prices and availability honestly, keep your listing up to date, reply to customers within a reasonable time and deliver what you agree.",
      "You are responsible for your goods and services, your staff, your licences and permits, and your taxes.",
      "You will handle customers' personal information only to serve them, and in line with Ghana's Data Protection Act, 2012 (Act 843).",
    ],
  },
  {
    title: "7. Reviews",
    points: [
      "Customers can review your business using their reference code. Reviews are checked by our team before they appear. You must not write or pay for reviews of your own business or a competitor's.",
    ],
  },
  {
    title: "8. Your content",
    points: [
      "You confirm you have the right to the photos and descriptions you add, and you allow The Plug to show them on the site and in our marketing of your listing.",
    ],
  },
  {
    title: "9. Ending this agreement",
    points: [
      "Either side can end this agreement with 30 days' notice by email. We may suspend or remove a listing straight away for false information, serious complaints, fraud or unpaid fees.",
      "Fees for deals made before the agreement ends remain payable.",
    ],
  },
  {
    title: "10. Responsibility and law",
    points: [
      "The Plug is a directory and introduction service. We are not a party to your deals with customers and are not responsible for them.",
      "As far as the law allows, our liability to you is limited to the fees you paid us in the 3 months before the claim.",
      "This agreement is governed by the laws of Ghana. We will first try to settle any disagreement by talking; if that fails, the courts of Ghana will decide it.",
    ],
  },
];

/** The exact text, as signed, for the fingerprint. */
export const agreementText = () => [`The Plug Africa business agreement, version ${AGREEMENT_VERSION}`, ...AGREEMENT.flatMap((s) => [s.title, ...s.points])].join("\n");

/** SHA-256 of the agreement text, hex. Stored with every signature. */
export async function agreementHash() {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(agreementText())));
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** What the business emails to the team (decided 2 Dec 2026: the site never stores these). */
export const DOCUMENTS_TO_SEND = [
  "Business registration certificate (Office of the Registrar of Companies)",
  "The owner's Ghana Card, or passport for foreign nationals",
  "Tax Identification Number (TIN)",
  "Proof of the business address (a utility bill or lease)",
  "Any licence or permit your trade needs (for example a pharmacy, food or security licence)",
];

export const DOCUMENTS_EMAIL = "hello@theplugafrica.org";
