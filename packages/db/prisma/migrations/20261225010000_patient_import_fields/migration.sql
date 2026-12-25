-- Contact details and the previous system's ID, so a clinic's existing patients can be imported.
ALTER TABLE "Patient"
  ADD COLUMN IF NOT EXISTS "email" TEXT,
  ADD COLUMN IF NOT EXISTS "addressStreet" TEXT,
  ADD COLUMN IF NOT EXISTS "addressCity" TEXT,
  ADD COLUMN IF NOT EXISTS "addressProvince" TEXT,
  ADD COLUMN IF NOT EXISTS "addressPostalCode" TEXT,
  ADD COLUMN IF NOT EXISTS "addressCountry" TEXT,
  ADD COLUMN IF NOT EXISTS "externalId" TEXT,
  ADD COLUMN IF NOT EXISTS "previousLastVisit" TIMESTAMP(3);

-- Family members often share one phone number, so it can no longer be unique.
DROP INDEX IF EXISTS "Patient_practiceId_phoneE164_key";
CREATE INDEX IF NOT EXISTS "Patient_practiceId_phoneE164_idx" ON "Patient"("practiceId", "phoneE164");

-- Importing the same file twice must not create the same patient twice.
CREATE UNIQUE INDEX IF NOT EXISTS "Patient_practiceId_externalId_key" ON "Patient"("practiceId", "externalId");

-- Email and address used to be kept only in the saved profile section. Copy them over,
-- skipping the made-up "@careloop.local" emails that older builds saved.
UPDATE "Patient" p
SET
  "email" = CASE
    WHEN s."payload" #>> '{contact,email}' ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
      AND s."payload" #>> '{contact,email}' NOT LIKE '%@careloop.local'
    THEN s."payload" #>> '{contact,email}'
  END,
  "addressStreet" = NULLIF(TRIM(s."payload" #>> '{contact,address,street}'), ''),
  "addressCity" = NULLIF(TRIM(s."payload" #>> '{contact,address,city}'), ''),
  "addressProvince" = NULLIF(TRIM(s."payload" #>> '{contact,address,state}'), ''),
  "addressPostalCode" = NULLIF(TRIM(s."payload" #>> '{contact,address,postal_code}'), ''),
  "addressCountry" = NULLIF(TRIM(s."payload" #>> '{contact,address,country}'), '')
FROM "PatientRecordSectionsKv" s
WHERE s."patientId" = p."id" AND s."section" = 'profile';
