-- Globale Fachpresets (Singleton id=1) — persistente Ablage statt backend/subject-presets.json
CREATE TABLE IF NOT EXISTS "SubjectPresetStore" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "presets" JSONB NOT NULL DEFAULT '[]'::jsonb,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SubjectPresetStore_pkey" PRIMARY KEY ("id")
);
