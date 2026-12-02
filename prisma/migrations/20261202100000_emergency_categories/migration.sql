-- Issue #150: emergency categories. Data only, no schema change.

-- Numbers filed as "other" before the categories existed, now under their own services.
UPDATE "EmergencyContact" SET "service" = 'violence', "updatedAt" = NOW() WHERE "id" = 'emg_gh_dovvsu' AND "service" = 'other';
UPDATE "EmergencyContact" SET "service" = 'disaster', "updatedAt" = NOW() WHERE "id" = 'emg_gh_nadmo' AND "service" = 'other';

-- The services private emergency providers are listed under (their slugs match the emergency services).
INSERT INTO "Service" ("id", "category", "slug", "name", "description", "image", "position", "visible", "createdAt", "updatedAt")
SELECT v.id, 'emergency', v.slug, v.name, v.description, v.image, v.position, true, NOW(), NOW()
FROM (VALUES
  ('svc_emergency_ambulance', 'ambulance', 'Private ambulances', 'Private ambulance services that come to you, alongside the National Ambulance Service.', '/images/emergency.jpg', 0),
  ('svc_emergency_hospital', 'hospital', 'Private hospitals & clinics', 'Private hospitals and clinics with an emergency unit.', '/images/emergency-2.jpg', 1),
  ('svc_emergency_pharmacy', 'pharmacy', 'Pharmacies', 'Pharmacies open late or 24 hours.', '/images/emergency-3.jpg', 2),
  ('svc_emergency_security', 'security', 'Private security', 'Guards, alarm response and patrols from licensed security companies.', '/images/emergency-4.jpg', 3),
  ('svc_emergency_towing', 'towing', 'Towing & breakdown', 'Recovery trucks and roadside repair when your car breaks down.', '/images/special-2.jpg', 4)
) AS v(id, slug, name, description, image, position)
WHERE NOT EXISTS (SELECT 1 FROM "Service" s WHERE s."category" = 'emergency' AND s."slug" = v.slug);
