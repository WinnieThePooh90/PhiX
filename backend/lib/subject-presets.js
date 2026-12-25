const fs = require('fs');
const path = require('path');

const MAX_SUBJECT_PRESETS = 200;
const MAX_TEXT_LEN = 120;
const ALLOWED_GRADE_SYSTEMS = new Set(['classic', 'points', 'points_half']);

class PresetValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'PresetValidationError';
    this.status = 400;
  }
}

const DEFAULT_SUBJECT_PRESETS = [
  {
    id: 'physik',
    name: 'Physik',
    badge: '2 WStd. · 2:1',
    details: '2 Wochenstunden · 2:1 (Schriftlich:Mündlich) · GFS',
    values: {
      subject: 'Physik',
      kursstufe: false,
      hours: 2,
      gradeSystem: 'classic',
      weighting: { written: 2, oral: 1, tests: 1 },
      advancedWeightingEnabled: false,
      testsAsHalfExam: false,
      testsAsOral: false,
      testsPerKlausurEnabled: false,
      testsPerKlausur: 10,
      referatAsExam: false,
      referatAsOral: false,
      referatWrittenPercentEnabled: false,
      referatWrittenPercent: 100,
      referatOralPercentEnabled: false,
      referatOralPercent: 100,
      referatFinalPercentEnabled: false,
      referatFinalPercent: 100,
      testsWritten: false,
      gfsAccepted: true,
      projectsAccepted: false,
      referateAccepted: false,
    },
  },
];

function cloneDefaultSubjectPresets() {
  return DEFAULT_SUBJECT_PRESETS.map((p) => ({
    ...p,
    values: {
      ...p.values,
      weighting: { ...p.values.weighting },
    },
  }));
}

function parseFiniteNonNegative(raw, fallback, { strict = false, label = 'Gewichtung' } = {}) {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const n = Number(String(raw).replace(',', '.'));
  if (!Number.isFinite(n) || n < 0) {
    if (strict) throw new PresetValidationError(`${label} muss eine Zahl ≥ 0 sein.`);
    return fallback;
  }
  return n;
}

function parseClampedInt(raw, min, max, fallback) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function describeAdvancedWeighting(values) {
  if (!values || values.advancedWeightingEnabled !== true) return [];
  const parts = [];
  if (values.testsWritten !== false) {
    if (values.testsAsHalfExam === true) parts.push('Tests = halbe Klausur');
    else if (values.testsAsOral === true) parts.push('Tests wie mündlich');
    else if (values.testsPerKlausurEnabled === true) {
      const x = parseClampedInt(values.testsPerKlausur, 1, 99, 10);
      parts.push(`${x} Tests = 1 Klausur`);
    }
  }
  if (values.referateAccepted === true) {
    if (values.referatAsExam === true) parts.push('Referat wie Klausur');
    else if (values.referatWrittenPercentEnabled === true) {
      parts.push(`Referat ${parseClampedInt(values.referatWrittenPercent, 0, 100, 100)}% schriftlich`);
    } else if (values.referatOralPercentEnabled === true) {
      parts.push(`Referat ${parseClampedInt(values.referatOralPercent, 0, 100, 100)}% mündlich`);
    } else if (values.referatFinalPercentEnabled === true) {
      parts.push(`Referat ${parseClampedInt(values.referatFinalPercent, 0, 100, 100)}% Gesamtnote`);
    }
  }
  return parts;
}

function buildPresetSummary(values) {
  if (!values) return { badge: '', details: '' };
  const hours = values.hours ? `${values.hours} WStd.` : '';
  const testsWritten = values.testsWritten !== false;
  const adv = values.advancedWeightingEnabled === true;
  const testsAsHalfExam = adv && testsWritten && values.testsAsHalfExam === true;
  const testsAsOral = adv && testsWritten && values.testsAsOral === true;
  const testsPerKlausur = adv && testsWritten && values.testsPerKlausurEnabled === true;
  const showTestsRatio = testsWritten && !testsAsHalfExam && !testsAsOral;

  const written = values.weighting?.written ?? 2;
  const oral = values.weighting?.oral ?? 1;
  const tests = values.weighting?.tests ?? 1;

  let ratio;
  let ratioDesc;
  if (testsPerKlausur) {
    const x = parseClampedInt(values.testsPerKlausur, 1, 99, 10);
    ratio = `${written}:${oral}`;
    ratioDesc = `${written}:${oral} (Schr.:Mdl., ${x} Tests = 1 Klausur)`;
  } else if (showTestsRatio) {
    ratio = `${written}:${oral}:${tests}`;
    ratioDesc = `${written}:${oral}:${tests} (Schr.:Mdl.:Tests)`;
  } else {
    ratio = `${written}:${oral}`;
    ratioDesc = `${written}:${oral} (Schriftlich:Mündlich)`;
  }

  const gradeTag =
    values.gradeSystem === 'points_half'
      ? '0,5er NP'
      : values.gradeSystem === 'points'
        ? 'NP'
        : null;

  const options = [];
  if (values.kursstufe === true) options.push('Kursstufe');
  if (gradeTag) {
    options.push(values.gradeSystem === 'points_half' ? 'Punkte (0,5er)' : 'Punktesystem');
  }
  if (values.gfsAccepted !== false) options.push('GFS');
  if (testsWritten) options.push('Tests');
  if (values.projectsAccepted === true) options.push('Projekte');
  if (values.referateAccepted === true) options.push('Referate');

  const advParts = describeAdvancedWeighting(values);
  if (advParts.length > 0) {
    options.push(...advParts.filter((p) => !testsPerKlausur || !p.endsWith('= 1 Klausur')));
  }

  const badge = [
    values.kursstufe === true ? 'KS' : null,
    hours,
    ratio,
    values.gradeSystem === 'points_half' ? '0,5er NP' : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const details = [
    hours ? `${values.hours} Wochenstunden` : null,
    ratioDesc,
    options.length > 0 ? options.join(', ') : 'Keine Sonderoptionen',
  ]
    .filter(Boolean)
    .join(' · ');

  return { badge, details };
}

function normalizeSubjectPresetValues(rawValues, { strict = false } = {}) {
  const src = rawValues && typeof rawValues === 'object' ? rawValues : {};

  const subject = String(src.subject ?? '').trim();
  if (strict && subject.length > MAX_TEXT_LEN) {
    throw new PresetValidationError(`Fachname ist zu lang (max. ${MAX_TEXT_LEN} Zeichen).`);
  }

  const kursstufe = src.kursstufe === true;
  let hours = null;
  if (src.hours !== undefined && src.hours !== null && String(src.hours).trim() !== '') {
    const rawHours = Number(String(src.hours).replace(',', '.'));
    if (strict && (!Number.isFinite(rawHours) || rawHours < 1 || rawHours > 20)) {
      throw new PresetValidationError('Wochenstunden müssen zwischen 1 und 20 liegen (oder leer bleiben).');
    }
    if (Number.isFinite(rawHours) && rawHours >= 1) {
      hours = Math.min(20, Math.round(rawHours));
    }
  }

  const rawGradeSystem = String(src.gradeSystem ?? '').trim();
  const gradeSystem = ALLOWED_GRADE_SYSTEMS.has(rawGradeSystem)
    ? rawGradeSystem
    : kursstufe
      ? 'points'
      : 'classic';

  const w = src.weighting && typeof src.weighting === 'object' ? src.weighting : {};
  const weighting = {
    written: parseFiniteNonNegative(w.written, 2, { strict, label: 'Gewichtung Schriftlich' }),
    oral: parseFiniteNonNegative(w.oral, 1, { strict, label: 'Gewichtung Mündlich' }),
    tests: parseFiniteNonNegative(w.tests, 1, { strict, label: 'Gewichtung Tests' }),
  };

  const testsWritten = src.testsWritten !== false;
  const gfsAccepted = src.gfsAccepted !== false;
  const projectsAccepted = src.projectsAccepted === true;
  const referateAccepted = src.referateAccepted === true;

  const advancedWeightingEnabled = src.advancedWeightingEnabled === true;

  let testsAsHalfExam = false;
  let testsAsOral = false;
  let testsPerKlausurEnabled = false;
  const testsPerKlausur = parseClampedInt(src.testsPerKlausur, 1, 99, 10);

  if (advancedWeightingEnabled && testsWritten) {
    if (src.testsAsHalfExam === true) testsAsHalfExam = true;
    else if (src.testsAsOral === true) testsAsOral = true;
    else if (src.testsPerKlausurEnabled === true) testsPerKlausurEnabled = true;
  }

  let referatAsExam = false;
  let referatAsOral = false;
  let referatWrittenPercentEnabled = false;
  let referatOralPercentEnabled = false;
  let referatFinalPercentEnabled = false;
  const referatWrittenPercent = parseClampedInt(src.referatWrittenPercent, 0, 100, 100);
  const referatOralPercent = parseClampedInt(src.referatOralPercent, 0, 100, 100);
  const referatFinalPercent = parseClampedInt(src.referatFinalPercent, 0, 100, 100);

  if (referateAccepted) {
    if (!advancedWeightingEnabled) {
      referatAsOral = true;
    } else if (src.referatAsExam === true) {
      referatAsExam = true;
    } else if (src.referatWrittenPercentEnabled === true) {
      referatWrittenPercentEnabled = true;
    } else if (src.referatOralPercentEnabled === true) {
      referatOralPercentEnabled = true;
    } else if (src.referatFinalPercentEnabled === true) {
      referatFinalPercentEnabled = true;
    } else {
      referatAsOral = true;
    }
  }

  if (strict) {
    const showTestsRatio = testsWritten && !testsAsHalfExam && !testsAsOral;
    const manualSum =
      showTestsRatio && !testsPerKlausurEnabled
        ? weighting.written + weighting.oral + weighting.tests
        : weighting.written + weighting.oral;
    if (manualSum <= 0) {
      throw new PresetValidationError('Die Summe der aktiven Gewichtungen muss größer als 0 sein.');
    }
  }

  return {
    subject: subject.slice(0, MAX_TEXT_LEN),
    kursstufe,
    hours,
    gradeSystem,
    weighting,
    advancedWeightingEnabled,
    testsAsHalfExam,
    testsAsOral,
    testsPerKlausurEnabled,
    testsPerKlausur,
    referatAsExam,
    referatAsOral,
    referatWrittenPercentEnabled,
    referatWrittenPercent,
    referatOralPercentEnabled,
    referatOralPercent,
    referatFinalPercentEnabled,
    referatFinalPercent,
    testsWritten,
    gfsAccepted,
    projectsAccepted,
    referateAccepted,
  };
}

function normalizeSubjectPresetsPayload(rawList, { strict = true } = {}) {
  if (!Array.isArray(rawList)) {
    throw new PresetValidationError('Presets müssen ein Array sein.');
  }
  if (rawList.length > MAX_SUBJECT_PRESETS) {
    throw new PresetValidationError(`Maximal ${MAX_SUBJECT_PRESETS} Presets erlaubt.`);
  }

  const seenIds = new Set();
  const normalized = [];

  for (let i = 0; i < rawList.length; i += 1) {
    const item = rawList[i];
    if (!item || typeof item !== 'object') {
      if (strict) throw new PresetValidationError(`Preset an Position ${i + 1} ist ungültig.`);
      continue;
    }

    const id = String(item.id ?? '').trim().slice(0, MAX_TEXT_LEN);
    if (!id) {
      if (strict) throw new PresetValidationError(`Preset an Position ${i + 1} hat keine ID.`);
      continue;
    }
    if (seenIds.has(id)) {
      if (strict) throw new PresetValidationError(`Doppelte Preset-ID „${id}“.`);
      continue;
    }
    seenIds.add(id);

    const name = String(item.name ?? '').trim();
    if (!name) {
      if (strict) throw new PresetValidationError('Jedes Preset benötigt einen Namen.');
      continue;
    }
    if (strict && name.length > MAX_TEXT_LEN) {
      throw new PresetValidationError(`Preset-Name ist zu lang (max. ${MAX_TEXT_LEN} Zeichen).`);
    }

    const values = normalizeSubjectPresetValues(item.values, { strict });
    const { badge, details } = buildPresetSummary(values);

    normalized.push({
      id,
      name: name.slice(0, MAX_TEXT_LEN),
      badge,
      details,
      values,
    });
  }

  return normalized;
}

function loadLegacyPresetsFromFile(legacyFilePath) {
  if (!legacyFilePath) return null;
  try {
    if (!fs.existsSync(legacyFilePath)) return null;
    const raw = JSON.parse(fs.readFileSync(legacyFilePath, 'utf8'));
    if (!Array.isArray(raw)) return null;
    return normalizeSubjectPresetsPayload(raw, { strict: false });
  } catch (err) {
    console.warn('[presets] Legacy-Datei konnte nicht migriert werden:', err.message);
    return null;
  }
}

async function readSubjectPresetsFromDb(prisma, { legacyFilePath = path.join(__dirname, '..', 'subject-presets.json') } = {}) {
  const existing = await prisma.subjectPresetStore.findUnique({ where: { id: 1 } });
  if (existing && Array.isArray(existing.presets)) {
    return existing.presets;
  }

  const legacy = loadLegacyPresetsFromFile(legacyFilePath);
  const initial = legacy !== null ? legacy : cloneDefaultSubjectPresets();

  const row = await prisma.subjectPresetStore.upsert({
    where: { id: 1 },
    update: {},
    create: { id: 1, presets: initial },
  });
  return Array.isArray(row.presets) ? row.presets : initial;
}

async function writeSubjectPresetsToDb(prisma, rawList) {
  const normalized = normalizeSubjectPresetsPayload(rawList, { strict: true });
  await prisma.subjectPresetStore.upsert({
    where: { id: 1 },
    update: { presets: normalized },
    create: { id: 1, presets: normalized },
  });
  return normalized;
}

function resolveCourseGradeSystemForCreate(kursstufe, requestedGradeSystem) {
  const requested = ALLOWED_GRADE_SYSTEMS.has(requestedGradeSystem) ? requestedGradeSystem : null;
  if (kursstufe) {
    return requested === 'points_half' ? 'points_half' : 'points';
  }
  return requested || 'classic';
}

module.exports = {
  MAX_SUBJECT_PRESETS,
  ALLOWED_GRADE_SYSTEMS,
  PresetValidationError,
  DEFAULT_SUBJECT_PRESETS,
  describeAdvancedWeighting,
  buildPresetSummary,
  normalizeSubjectPresetValues,
  normalizeSubjectPresetsPayload,
  readSubjectPresetsFromDb,
  writeSubjectPresetsToDb,
  resolveCourseGradeSystemForCreate,
};
