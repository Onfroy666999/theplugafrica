import { parseImages } from "./data";
import { hasHours, parseHours } from "./hours";

// How complete a business's page is (#221), for the owner's menu in the apps: a ring with a percentage and the next
// thing to add. Each step is something a customer looks for before getting in touch.

type Page = { images: string; about: string; hours: string; payments: string; areasServed: string; fromPesewas: number | null; details: string; _count: { priceItems: number } };

const STEPS: { key: string; label: string; hint: string; done: (b: Page) => boolean }[] = [
  { key: "photos", label: "Add at least 4 photos", hint: "Pages with photos get more leads", done: (b) => parseImages(b.images).length >= 4 },
  { key: "about", label: "Say more about your work", hint: "A few lines on what you do best", done: (b) => b.about.trim().length >= 120 },
  { key: "prices", label: "Add your prices", hint: "Customers ask about price first", done: (b) => b._count.priceItems > 0 || b.fromPesewas !== null },
  { key: "hours", label: "Add your opening hours", hint: "Complete pages get more leads", done: (b) => hasHours(parseHours(b.hours)) },
  { key: "payments", label: "Say how customers can pay", hint: "Mobile money, card or cash", done: (b) => b.payments.trim().length > 0 },
  { key: "areas", label: "Add the areas you serve", hint: "So the right customers find you", done: (b) => b.areasServed.trim().length > 0 },
  { key: "details", label: "Answer the questions for your trade", hint: "They become search filters", done: (b) => b.details.trim().length > 2 },
];

export function pageCompleteness(b: Page) {
  const missing = STEPS.filter((s) => !s.done(b));
  const percent = Math.round(((STEPS.length - missing.length) / STEPS.length) * 100);
  const next = missing[0] ? { key: missing[0].key, label: missing[0].label, hint: missing[0].hint } : null;
  return { percent, next };
}
