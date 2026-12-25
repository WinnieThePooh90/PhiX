const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  MAX_SUBJECT_PRESETS,
  PresetValidationError,
  DEFAULT_SUBJECT_PRESETS,
  buildPresetSummary,
  normalizeSubjectPresetValues,
  normalizeSubjectPresetsPayload,
  readSubjectPresetsFromDb,
  writeSubjectPresetsToDb,
  resolveCourseGradeSystemForCreate,
} = require('../lib/subject-presets');
const { clearAllPhixData } = require('../lib/phix-backup');

function createMockPresetPrisma(initialRow = null) {
  let row = initialRow;
  return {
    getRow: () => row,
    subjectPresetStore: {
      findUnique: async ({ where }) => (where?.id === 1 && row ? { ...row } : null),
      upsert: async ({ where, update, create }) => {
        if (where?.id !== 1) throw new Error('Unexpected id');
        if (row) {
          row = { ...row, ...update, updatedAt: new Date() };
        } else {
          row = { ...create, updatedAt: new Date() };
        }
        return { ...row };
      },
      findMany: async () => (row ? [{ ...row }] : []),
      deleteMany: async () => {
        const count = row ? 1 : 0;
        row = null;
        return { count };
      },
    },
  };
}

describe('subject-presets (Persistenz, Validierung & Zusammenfassung)', () => {
  it('initialisiert beim Erststart mit DEFAULT_SUBJECT_PRESETS ohne klassenlehrerEnabled/albumEnabled', async () => {
    const prisma = createMockPresetPrisma();
    const list = await readSubjectPresetsFromDb(prisma, {
      legacyFilePath: path.join(os.tmpdir(), `phix-nonexistent-${Date.now()}.json`),
    });
    assert.equal(list.length, DEFAULT_SUBJECT_PRESETS.length);
    assert.equal(list[0].id, 'physik');
    assert.equal('klassenlehrerEnabled' in list[0].values, false);
    assert.equal('albumEnabled' in list[0].values, false);
    assert.ok(prisma.getRow());
  });

  it('migriert eine vorhandene Legacy-Datei einmalig in die Datenbank', async () => {
    const tmpFile = path.join(os.tmpdir(), `phix-legacy-presets-${Date.now()}.json`);
    fs.writeFileSync(
      tmpFile,
      JSON.stringify([
        {
          id: 'mathe-lk',
          name: 'Mathe LK',
          values: {
            subject: 'Mathematik',
            kursstufe: true,
            hours: 5,
            gradeSystem: 'points',
            weighting: { written: 2, oral: 1, tests: 0 },
            testsWritten: false,
            gfsAccepted: true,
            klassenlehrerEnabled: true,
            albumEnabled: true,
          },
        },
      ]),
      'utf8',
    );
    try {
      const prisma = createMockPresetPrisma();
      const list = await readSubjectPresetsFromDb(prisma, { legacyFilePath: tmpFile });
      assert.equal(list.length, 1);
      assert.equal(list[0].id, 'mathe-lk');
      assert.equal(list[0].values.kursstufe, true);
      assert.equal(list[0].values.gradeSystem, 'points');
      assert.equal('klassenlehrerEnabled' in list[0].values, false);
      assert.equal('albumEnabled' in list[0].values, false);
    } finally {
      fs.unlinkSync(tmpFile);
    }
  });

  it('speichert bewusst leeres Array [] dauerhaft ohne Zombie-Preset', async () => {
    const prisma = createMockPresetPrisma();
    await readSubjectPresetsFromDb(prisma, {
      legacyFilePath: path.join(os.tmpdir(), `phix-nonexistent-${Date.now()}.json`),
    });
    const saved = await writeSubjectPresetsToDb(prisma, []);
    assert.deepEqual(saved, []);
    const reloaded = await readSubjectPresetsFromDb(prisma, {
      legacyFilePath: path.join(os.tmpdir(), `phix-nonexistent-${Date.now()}.json`),
    });
    assert.deepEqual(reloaded, []);
  });

  it('bewahrt Gewichtung 0 (z. B. 0:1) und erlaubt leeren Fachnamen sowie leere Wochenstunden', () => {
    const [preset] = normalizeSubjectPresetsPayload([
      {
        id: 'nebenfach',
        name: 'Nebenfach mündlich',
        values: {
          subject: '',
          kursstufe: false,
          hours: null,
          gradeSystem: 'classic',
          weighting: { written: 0, oral: 1, tests: 0 },
          testsWritten: false,
          gfsAccepted: false,
          projectsAccepted: false,
          referateAccepted: false,
        },
      },
    ]);
    assert.equal(preset.values.subject, '');
    assert.equal(preset.values.hours, null);
    assert.equal(preset.values.weighting.written, 0);
    assert.equal(preset.values.weighting.oral, 1);
    assert.equal(preset.badge, '0:1');
    assert.doesNotMatch(preset.details, /Wochenstunden/);
    assert.throws(
      () => normalizeSubjectPresetValues({ hours: 0, weighting: { written: 1, oral: 1 } }, { strict: true }),
      PresetValidationError,
    );
    assert.throws(
      () => normalizeSubjectPresetValues({ hours: 21, weighting: { written: 1, oral: 1 } }, { strict: true }),
      PresetValidationError,
    );
  });

  it('bereinigt widersprüchliche und inaktive erweiterte Gewichtungs-Flags', () => {
    const vals = normalizeSubjectPresetValues(
      {
        subject: 'Deutsch',
        testsWritten: false,
        advancedWeightingEnabled: false,
        testsAsHalfExam: true,
        testsAsOral: true,
        testsPerKlausurEnabled: true,
        referateAccepted: true,
        referatAsExam: true,
        referatWrittenPercentEnabled: true,
      },
      { strict: true },
    );
    assert.equal(vals.testsAsHalfExam, false);
    assert.equal(vals.testsAsOral, false);
    assert.equal(vals.testsPerKlausurEnabled, false);
    assert.equal(vals.referatAsExam, false);
    assert.equal(vals.referatWrittenPercentEnabled, false);
    assert.equal(vals.referatAsOral, true);
  });

  it('lehnt ungültige Payloads mit PresetValidationError ab', () => {
    assert.throws(() => normalizeSubjectPresetsPayload('not-an-array'), PresetValidationError);
    assert.throws(
      () => normalizeSubjectPresetsPayload([{ id: 'a', name: '', values: {} }]),
      PresetValidationError,
    );
    assert.throws(
      () =>
        normalizeSubjectPresetsPayload([
          { id: 'dup', name: 'A', values: {} },
          { id: 'dup', name: 'B', values: {} },
        ]),
      PresetValidationError,
    );
    assert.throws(
      () =>
        normalizeSubjectPresetsPayload([
          {
            id: 'zero',
            name: 'Zero',
            values: {
              hours: 2,
              testsWritten: false,
              weighting: { written: 0, oral: 0, tests: 5 },
            },
          },
        ]),
      PresetValidationError,
    );
    assert.throws(
      () =>
        normalizeSubjectPresetsPayload([
          {
            id: 'neg',
            name: 'Negativ',
            values: {
              hours: 2,
              weighting: { written: -1, oral: 2, tests: 1 },
            },
          },
        ]),
      PresetValidationError,
    );
    const tooMany = Array.from({ length: MAX_SUBJECT_PRESETS + 1 }, (_, i) => ({
      id: `p_${i}`,
      name: `Preset ${i}`,
      values: { hours: 2, weighting: { written: 1, oral: 1, tests: 1 } },
    }));
    assert.throws(() => normalizeSubjectPresetsPayload(tooMany), PresetValidationError);
  });

  it('erstellt korrekte Zusammenfassungen für testsPerKlausur, Referat und points_half', () => {
    const summary = buildPresetSummary({
      subject: 'Sport',
      kursstufe: true,
      hours: 2,
      gradeSystem: 'points_half',
      weighting: { written: 2, oral: 1, tests: 1 },
      testsWritten: true,
      gfsAccepted: true,
      projectsAccepted: false,
      referateAccepted: true,
      advancedWeightingEnabled: true,
      testsPerKlausurEnabled: true,
      testsPerKlausur: 8,
      referatOralPercentEnabled: true,
      referatOralPercent: 50,
    });
    assert.equal(summary.badge, 'KS · 2 WStd. · 2:1 · 0,5er NP');
    assert.match(summary.details, /8 Tests = 1 Klausur/);
    assert.match(summary.details, /Referat 50% mündlich/);
    assert.match(summary.details, /Punkte \(0,5er\)/);
  });

  it('behält points_half bei Kursstufe-Neuanlage (Fix B4)', () => {
    assert.equal(resolveCourseGradeSystemForCreate(true, 'points_half'), 'points_half');
    assert.equal(resolveCourseGradeSystemForCreate(true, 'points'), 'points');
    assert.equal(resolveCourseGradeSystemForCreate(true, 'classic'), 'points');
    assert.equal(resolveCourseGradeSystemForCreate(false, 'points_half'), 'points_half');
    assert.equal(resolveCourseGradeSystemForCreate(false, 'unknown'), 'classic');
    assert.equal(resolveCourseGradeSystemForCreate(false, undefined), 'classic');
  });

  it('löscht subjectPresetStore bei clearAllPhixData (Werksreset)', async () => {
    const cleared = [];
    const make = (name) => ({
      deleteMany: async () => {
        cleared.push(name);
        return { count: 0 };
      },
    });
    const tx = {
      notesListEntry: make('notesListEntry'),
      notesList: make('notesList'),
      homeworkListEntry: make('homeworkListEntry'),
      homeworkList: make('homeworkList'),
      collectionListEntry: make('collectionListEntry'),
      collectionList: make('collectionList'),
      attendanceListEntry: make('attendanceListEntry'),
      attendanceList: make('attendanceList'),
      moneyListEntry: make('moneyListEntry'),
      moneyList: make('moneyList'),
      gfsEntry: make('gfsEntry'),
      referatEntry: make('referatEntry'),
      albumPhoto: make('albumPhoto'),
      userAuswertungshilfe: make('userAuswertungshilfe'),
      test: make('test'),
      project: make('project'),
      oral: make('oral'),
      exam: make('exam'),
      student: make('student'),
      course: make('course'),
      schoolRosterStudent: make('schoolRosterStudent'),
      schoolRosterYear: make('schoolRosterYear'),
      userSettings: make('userSettings'),
      userCrypto: make('userCrypto'),
      appRegistration: make('appRegistration'),
      autoBackupConfig: make('autoBackupConfig'),
      subjectPresetStore: make('subjectPresetStore'),
      appUser: make('appUser'),
    };
    await clearAllPhixData(tx);
    assert.ok(cleared.includes('subjectPresetStore'));
  });
});
