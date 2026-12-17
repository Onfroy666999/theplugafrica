// Spreadsheet import for items for sale (#224): the template a seller fills in, and reading the file back.
// Pure and client-safe: the website builds the template in the browser, and the server reads every uploaded file
// (sale-items-server.ts importItems) so the website and the apps follow the same rules. Columns come from the
// kind's fields in ITEM_KINDS, so a new kind of item gets its own template with no extra work.

import { itemKind, itemTitle, type ItemField, type ItemKind } from "./sale-items";

export const MAX_IMPORT_BYTES = 1024 * 1024;
const PRICE = "Price (cedis)";
const WAS = "Earlier price (cedis)";
const ABOUT = "About";

const headerOf = (f: ItemField) => (f.kind === "number" && "unit" in f && f.unit ? `${f.label} (${f.unit})` : f.label);
const norm = (s: string) => s.toLowerCase().replace(/\(.*?\)/g, "").replace(/[^a-z0-9]+/g, " ").trim();

/** The column names, in order: the kind's questions, then the price, the earlier price and a description. */
export const templateColumns = (k: ItemKind) => [...k.fields.map(headerOf), PRICE, WAS, ABOUT];

const cell = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/** A CSV with the column names and one example row (which the import skips: its first cell says EXAMPLE). */
export function templateCsv(k: ItemKind): string {
  const example = k.fields.map((f) => {
    if (f.kind === "choice" || f.kind === "multi") return f.options[0];
    if (f.kind === "yesno") return "yes";
    if (f.kind === "number") return String(f.key === "year" ? 2019 : (f.min ?? 0) + 1);
    return "";
  });
  example[0] = `EXAMPLE ${example[0]}`;
  return [templateColumns(k), [...example, "100000", "", "Delete this row"]].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}

/** What each column accepts, for the help beside the upload. */
export function columnHelp(k: ItemKind): { column: string; accepts: string; required: boolean }[] {
  return [
    ...k.fields.map((f) => ({
      column: headerOf(f),
      required: Boolean(f.required),
      accepts:
        f.kind === "choice" ? `One of: ${f.options.join(", ")}` :
        f.kind === "multi" ? `Any of: ${f.options.join(", ")} (separate with ;)` :
        f.kind === "yesno" ? "yes or no" :
        f.kind === "number" ? `A whole number${f.min !== undefined && f.max !== undefined ? ` from ${f.min} to ${f.max}` : ""}` :
        `Text${f.max ? `, up to ${f.max} characters` : ""}`,
    })),
    { column: PRICE, required: true, accepts: "The price in cedis, for example 185000" },
    { column: WAS, required: false, accepts: "Only for a reduced price: the earlier, higher price" },
    { column: ABOUT, required: false, accepts: "A few sentences about it" },
  ];
}

/** Rows and cells of a CSV file. Handles quotes, line breaks inside quotes, a byte-order mark, and ; as the separator (as Excel saves it in some countries). */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, "");
  const first = src.split(/\r?\n/, 1)[0] ?? "";
  const sep = (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cur += c;
    } else if (c === '"' && cur === "") quoted = true;
    else if (c === sep) {
      row.push(cur);
      cur = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(cur);
      rows.push(row);
      row = [];
      cur = "";
    } else cur += c;
  }
  if (cur !== "" || row.length) {
    row.push(cur);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

export type ImportRow = { row: number; title: string; error?: string; item?: { price: string; was: string; about: string; details: Record<string, string | number | boolean | string[]> } };

function answer(f: ItemField, raw: string): { v?: string | number | boolean | string[]; error?: string } {
  const v = raw.trim();
  if (!v) return {};
  if (f.kind === "choice") {
    const hit = f.options.find((o) => norm(o) === norm(v));
    return hit ? { v: hit } : { error: `${f.label}: “${v}” isn't one of the choices` };
  }
  if (f.kind === "multi") {
    const parts = v.split(/[;|]/).map((x) => x.trim()).filter(Boolean);
    const hits = parts.map((x) => f.options.find((o) => norm(o) === norm(x)));
    const bad = parts.find((_, i) => !hits[i]);
    return bad ? { error: `${f.label}: “${bad}” isn't one of the choices` } : { v: hits as string[] };
  }
  if (f.kind === "yesno") {
    if (/^(yes|y|true|1)$/i.test(v)) return { v: true };
    if (/^(no|n|false|0)$/i.test(v)) return {};
    return { error: `${f.label}: write yes or no` };
  }
  if (f.kind === "number") {
    const digits = v.replace(/[\s,]|km$|kms$/gi, "");
    const n = Number(digits);
    if (!/^\d+$/.test(digits) || n < (f.min ?? 0) || n > (f.max ?? 1_000_000)) return { error: `${f.label}: “${v}” isn't a number we can use` };
    return { v: n };
  }
  return { v: v.slice(0, f.max ?? 120) };
}

/**
 * Reads an uploaded file for one kind of item. A whole-file problem (no price column, a required column missing, too
 * big) comes back as `error`; otherwise every data row, each either with its item or with the first problem found.
 */
export function readImport(kindKey: string, text: string): { ok: true; rows: ImportRow[] } | { ok: false; error: string } {
  const k = itemKind(kindKey);
  if (!k) return { ok: false, error: "Choose what kind of items these are." };
  if (text.length > MAX_IMPORT_BYTES) return { ok: false, error: "The file is too big. Split it into smaller files." };
  const table = parseCsv(text);
  if (table.length < 2) return { ok: false, error: "The file needs the column names in its first row, and an item on each row below." };
  const head = table[0].map(norm);
  const col = (name: string) => head.indexOf(norm(name));
  const at: Record<string, number> = Object.fromEntries(k.fields.map((f) => [f.key, Math.max(col(headerOf(f)), col(f.label), col(f.key))]));
  const missing = [...k.fields.filter((f) => f.required && at[f.key] < 0).map(headerOf), ...(col(PRICE) < 0 && col("price") < 0 ? [PRICE] : [])];
  if (missing.length) return { ok: false, error: `The file is missing ${missing.length === 1 ? "a column" : "columns"}: ${missing.join(", ")}. Start from the template.` };
  const price = Math.max(col(PRICE), col("price"));
  const was = Math.max(col(WAS), col("earlier price"), col("was"));
  const about = col(ABOUT);
  const rows: ImportRow[] = [];
  table.slice(1).forEach((cells, i) => {
    const row = i + 2;
    if (/^example\b/i.test((cells[0] ?? "").trim())) return;
    const details: NonNullable<ImportRow["item"]>["details"] = {};
    let error: string | undefined;
    for (const f of k.fields) {
      if (at[f.key] < 0) continue;
      const a = answer(f, cells[at[f.key]] ?? "");
      if (a.error) error ??= a.error;
      else if (a.v !== undefined) details[f.key] = a.v;
    }
    const title = itemTitle(k.key, details);
    rows.push(error ? { row, title, error } : { row, title, item: { price: (cells[price] ?? "").trim(), was: was >= 0 ? (cells[was] ?? "").trim() : "", about: about >= 0 ? (cells[about] ?? "").trim().slice(0, 2000) : "", details } });
  });
  return { ok: true, rows };
}
