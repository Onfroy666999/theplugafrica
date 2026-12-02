import { describe, expect, it } from "vitest";
import { EMERGENCY_CATEGORIES, EMERGENCY_SERVICES, EmergencySchema, emergencyServiceLabel } from "@/lib/emergency";
import { SERVICE_SEED } from "@/lib/taxonomy";

describe("emergency categories (issue #150)", () => {
  it("has every service once, each in one category, plus Other", () => {
    const values = EMERGENCY_SERVICES.map((s) => s.value);
    expect(new Set(values).size).toBe(values.length);
    expect(values).toEqual(expect.arrayContaining(["ambulance", "police", "fire", "violence", "towing", "disaster", "power", "embassy", "other"]));
    expect(EMERGENCY_CATEGORIES.map((c) => c.key)).toEqual(["health", "security", "fire", "roadside", "disaster", "utilities", "embassies"]);
  });

  it("names services with their category where it helps", () => {
    expect(emergencyServiceLabel("ambulance")).toBe("Health › Ambulance");
    expect(emergencyServiceLabel("fire")).toBe("Fire & rescue");
    expect(emergencyServiceLabel("nope")).toBe("nope");
  });

  it("lists private providers only under real emergency services", () => {
    const values = new Set(EMERGENCY_SERVICES.map((s) => s.value as string));
    for (const s of SERVICE_SEED.emergency ?? []) expect(values.has(s.slug)).toBe(true);
  });

  it("accepts the new services when saving a number", () => {
    expect(EmergencySchema.safeParse({ city: "", service: "violence", name: "Helpline", phone: "055 100 0900" }).success).toBe(true);
    expect(EmergencySchema.safeParse({ city: "", service: "made-up", name: "Helpline", phone: "055 100 0900" }).success).toBe(false);
  });
});
