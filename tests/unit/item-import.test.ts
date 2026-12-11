import { describe, expect, it } from "vitest";
import { columnHelp, parseCsv, readImport, templateColumns, templateCsv } from "@/lib/item-import";
import { ITEM_KINDS, itemKind, quickFields } from "@/lib/sale-items";

const car = itemKind("car")!;

describe("spreadsheet import for items (#224)", () => {
  it("reads quotes, line breaks in quotes, a byte-order mark and ; as the separator", () => {
    expect(parseCsv('﻿a,b\r\n"x, y","say ""hi""\nthere"\n\n')).toEqual([["a", "b"], ["x, y", 'say "hi"\nthere']]);
    expect(parseCsv("Make;Price\nToyota;1000\n")).toEqual([["Make", "Price"], ["Toyota", "1000"]]);
  });

  it("builds every kind's template from its fields, and the template reads back with its example row skipped", () => {
    for (const k of ITEM_KINDS) {
      const cols = templateColumns(k);
      expect(cols).toContain("Price (cedis)");
      expect(cols.length).toBe(k.fields.length + 3);
      expect(columnHelp(k).filter((c) => c.required).length).toBe(k.fields.filter((f) => f.required).length + 1);
      const r = readImport(k.key, templateCsv(k));
      expect(r).toEqual({ ok: true, rows: [] });
    }
  });

  it("turns rows into items, matching choices in any case and numbers with commas and units", () => {
    const csv = [templateColumns(car).join(","), "foreign used,toyota,Corolla LE,2015,\"98,000 km\",automatic,petrol,Silver,cleared,yes,no,98000,,Clean car"].join("\n");
    const r = readImport("car", csv);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0].row).toBe(2);
    expect(r.rows[0].item?.details).toMatchObject({ condition: "Foreign used", make: "Toyota", model: "Corolla LE", year: 2015, mileage: 98000, transmission: "Automatic", fuel: "Petrol", registered: true });
    expect(r.rows[0].item?.details.exchange).toBeUndefined();
    expect(r.rows[0].title).toContain("Toyota");
    expect(r.rows[0].item?.price).toBe("98000");
  });

  it("names the first problem in a row, with the row number", () => {
    const csv = ["Condition,Make,Year,Mileage (km),Gearbox,Fuel,Price (cedis)", "Foreign used,Toyta,2015,1000,Automatic,Petrol,5000", "Foreign used,Toyota,20018,1000,Automatic,Petrol,5000"].join("\n");
    const r = readImport("car", csv);
    if (!r.ok) throw new Error(r.error);
    expect(r.rows.map((x) => [x.row, x.error])).toEqual([
      [2, "Make: “Toyta” isn't one of the choices"],
      [3, "Year: “20018” isn't a number we can use"],
    ]);
  });

  it("refuses a file without the price or a required column", () => {
    const r = readImport("car", "Make,Year\nToyota,2015\n");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/missing columns: Condition, Mileage \(km\), Gearbox, Fuel, Price \(cedis\)/);
  });

  it("asks every required question when adding an item quickly, and has guided photos for every kind", () => {
    for (const k of ITEM_KINDS) {
      const keys = quickFields(k).map((f) => f.key);
      for (const f of k.fields) if (f.required) expect(keys).toContain(f.key);
      expect(k.shots.length).toBeGreaterThanOrEqual(4);
    }
  });
});
