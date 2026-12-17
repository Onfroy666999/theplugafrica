import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Photo addresses on R2 and Supabase (#223). No Worker here, so there's no bucket: only the address rules.
vi.mock("@opennextjs/cloudflare", () => ({
  getCloudflareContext: () => {
    throw new Error("not on Workers");
  },
}));

const { isAllowedPhoto, r2Key, r2Prefix, storageEnabled } = await import("@/lib/storage");

describe("photo addresses (#223)", () => {
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("PHOTOS_URL", "https://photos.theplugafrica.org");
    vi.stubEnv("SUPABASE_URL", "https://abc.supabase.co");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("serves R2 photos from the custom domain, or from /photos/ in development", () => {
    expect(r2Prefix()).toBe("https://photos.theplugafrica.org/");
    vi.stubEnv("NODE_ENV", "development");
    expect(r2Prefix()).toBe("/photos/");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("PHOTOS_URL", "http://photos.example.com");
    expect(r2Prefix()).toBe("/photos/");
  });

  it("finds the key of an R2 photo, and only a plain file under uploads/", () => {
    expect(r2Key("https://photos.theplugafrica.org/uploads/m1-ab12.jpg")).toBe("uploads/m1-ab12.jpg");
    expect(r2Key("/photos/uploads/m1-ab12.jpg")).toBe("uploads/m1-ab12.jpg");
    expect(r2Key("https://photos.theplugafrica.org/secret/x.jpg")).toBeNull();
    expect(r2Key("https://photos.theplugafrica.org/uploads/../x.jpg")).toBeNull();
    expect(r2Key("https://photos.theplugafrica.org/uploads/a/b.jpg")).toBeNull();
    expect(r2Key("https://photos.theplugafrica.org.evil.com/uploads/x.jpg")).toBeNull();
  });

  it("allows site files, R2 photos and our Supabase bucket, nothing else", () => {
    expect(isAllowedPhoto("/images/rentals.jpg")).toBe(true);
    expect(isAllowedPhoto("https://photos.theplugafrica.org/uploads/m1-ab12.jpg")).toBe(true);
    expect(isAllowedPhoto("https://abc.supabase.co/storage/v1/object/public/business-photos/uploads/x.jpg")).toBe(true);
    expect(isAllowedPhoto("https://example.com/uploads/x.jpg")).toBe(false);
    expect(isAllowedPhoto("//example.com/x.jpg")).toBe(false);
  });

  it("uses Supabase when there's no bucket, and nothing without either", () => {
    expect(storageEnabled()).toBe(false);
    vi.stubEnv("SUPABASE_SECRET_KEY", "test");
    expect(storageEnabled()).toBe(true);
  });
});
