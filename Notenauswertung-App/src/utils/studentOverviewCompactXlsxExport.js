import { summaryOverviewCompactDetailsExportFilename } from './exportFilenames';
import {
  calculateStudentGrades,
  formatOverviewCalculatedGrade,
  normalizeCourseGradeSystem,
  isPointsBasedGradeSystem,
} from './calculator';
import { getCourseGradingKeysLookup } from './courseArchive';
import {
  usesTestsAsHalfExam,
  usesTestsAsOral,
  usesReferatAsExam,
  usesReferatAsOral,
  usesReferatWrittenPercent,
  usesReferatOralPercent,
  usesReferatFinalPercent,
  resolveCourseWeighting,
} from './courseWeightingOptions';
import {
  buildStudentGradesChartSvg,
  extractStudentSeriesData,
  STUDENT_COMPACT_CHART_WIDTH,
  STUDENT_COMPACT_CHART_HEIGHT,
} from './studentGradesChartSvg';
import { rasterizeSvgStringToPngDataUrl, pngDataUrlToBase64 } from './gradingKeyChartRaster';

async function createWorkbook() {
  const ExcelJS = (await import('exceljs')).default;
  return new ExcelJS.Workbook();
}

function triggerBlobDownload(buffer, filename) {
  const out = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = out;
  anchor.click();
  URL.revokeObjectURL(url);
}

/**
 * Berechnet den formatierten Gesamtnoten-String für einen Schüler.
 */
function getStudentOverallGradeString(student, ctx) {
  const {
    exams,
    orals,
    tests,
    projects,
    gfsEntries,
    referatEntries,
    referatCountsAsExam,
    referatCountsAsOral,
    referatCountsAsPartialWritten,
    referatWrittenPercent,
    referatCountsAsPartialOral,
    referatOralPercent,
    referatCountsAsFinalPercent,
    referatFinalPercent,
    weighting,
    customGradingKeys,
    gradeSys,
    testsWritten,
    testsAsHalfExam,
    testsAsOral,
  } = ctx;

  const isPoints = isPointsBasedGradeSystem(gradeSys);
  const gradingReferatEntries = referatCountsAsExam ? referatEntries : [];
  const gradingOralReferatEntries = referatCountsAsOral ? referatEntries : [];
  const gradingPartialWrittenReferatEntries = referatCountsAsPartialWritten ? referatEntries : [];
  const gradingPartialOralReferatEntries = referatCountsAsPartialOral ? referatEntries : [];
  const referatWrittenUnitWeight = referatCountsAsPartialWritten
    ? Math.min(100, Math.max(0, Math.round(Number(referatWrittenPercent) || 0))) / 100
    : 0;
  const referatOralUnitWeight = referatCountsAsPartialOral
    ? Math.min(100, Math.max(0, Math.round(Number(referatOralPercent) || 0))) / 100
    : 0;
  const gradingFinalPercentReferatEntries = referatCountsAsFinalPercent ? referatEntries : [];
  const referatFinalPercentValue = referatCountsAsFinalPercent
    ? Math.min(100, Math.max(0, Math.round(Number(referatFinalPercent) || 0)))
    : 0;

  const { finalGrade, valuesAreNotenpunkte } = calculateStudentGrades(
    student.id,
    exams,
    orals,
    tests,
    weighting,
    null,
    gfsEntries,
    customGradingKeys,
    gradeSys,
    testsWritten,
    projects,
    testsAsHalfExam,
    testsAsOral,
    gradingReferatEntries,
    gradingOralReferatEntries,
    gradingPartialWrittenReferatEntries,
    referatWrittenUnitWeight,
    gradingPartialOralReferatEntries,
    referatOralUnitWeight,
    gradingFinalPercentReferatEntries,
    referatFinalPercentValue,
  );

  if (finalGrade === null || !Number.isFinite(finalGrade)) return '-';

  const formatted = formatOverviewCalculatedGrade(finalGrade, gradeSys, valuesAreNotenpunkte);
  if (isPoints) return `${formatted} NP`;
  const rounded = Math.round(finalGrade);
  return `${formatted} (${rounded})`;
}

/**
 * Erstellt die kurze Legendenzeile für einen Schüler mit den jeweiligen Notenanzahlen.
 */
function getStudentLegendString(student, ctx) {
  const series = extractStudentSeriesData({ ...ctx, student });
  const parts = [
    `KA (${series.exam.length})`,
    `Mdl. (${series.oral.length})`,
    `Test (${series.test.length})`,
    `GFS/Ref. (${series.gfs_referat.length})`,
    `Proj. (${series.project.length})`,
  ];
  return `Legende: ${parts.join('  ·  ')}`;
}

/**
 * Exportiert die kompakte Detail-Übersicht für alle Schüler als Excel-Datei (maximal 8 Schüler pro DIN-A4-Seite, je 2 nebeneinander).
 */
export async function exportAllStudentsOverviewCompactXlsx({
  students = [],
  config,
  exams = {},
  orals = {},
  tests = {},
  projects = {},
  gfsEntries = [],
  referatEntries = [],
  filename,
}) {
  const sortedStudents = [...students].sort((a, b) =>
    (a.lastName || '').localeCompare(b.lastName || '', 'de') ||
    (a.firstName || '').localeCompare(b.firstName || '', 'de')
  );

  if (sortedStudents.length === 0) return;

  const resolvedGradeSys = normalizeCourseGradeSystem(config?.gradeSystem);
  const resolvedCustomKeys = getCourseGradingKeysLookup(config?.customGradingKeys);
  const resolvedWeighting = resolveCourseWeighting(config?.weighting, config, exams, tests);

  const detailCtx = {
    config,
    exams,
    orals,
    tests,
    projects,
    gfsEntries,
    referatEntries,
    gradeSys: resolvedGradeSys,
    weighting: resolvedWeighting,
    customGradingKeys: resolvedCustomKeys,
    testsWritten: config?.testsWritten !== false,
    testsAsHalfExam: usesTestsAsHalfExam(config),
    testsAsOral: usesTestsAsOral(config),
    showGfs: config?.gfsAccepted !== false,
    showReferate: config?.referateAccepted === true,
    referatCountsAsExam: usesReferatAsExam(config),
    referatCountsAsOral: usesReferatAsOral(config),
    referatCountsAsPartialWritten: usesReferatWrittenPercent(config),
    referatWrittenPercent: config?.referatWrittenPercent ?? 100,
    referatCountsAsPartialOral: usesReferatOralPercent(config),
    referatOralPercent: config?.referatOralPercent ?? 100,
    referatCountsAsFinalPercent: usesReferatFinalPercent(config),
    referatFinalPercent: config?.referatFinalPercent ?? 100,
  };

  // 1. Vorab-Rasterisierung aller Diagramme (parallel)
  const chartBase64List = await Promise.all(
    sortedStudents.map(async (student) => {
      try {
        const svgString = buildStudentGradesChartSvg({
          ...detailCtx,
          student,
          width: STUDENT_COMPACT_CHART_WIDTH,
          height: STUDENT_COMPACT_CHART_HEIGHT,
          compact: true,
        });
        const pngDataUrl = await rasterizeSvgStringToPngDataUrl(
          svgString,
          STUDENT_COMPACT_CHART_WIDTH,
          STUDENT_COMPACT_CHART_HEIGHT
        );
        return pngDataUrlToBase64(pngDataUrl);
      } catch (err) {
        console.error(`Fehler bei Chart-Rasterisierung für Schüler ${student.id}:`, err);
        return null;
      }
    })
  );

  const wb = await createWorkbook();
  const ws = wb.addWorksheet('Kompakte Übersicht');

  // Druckeinrichtung für DIN-A4 Hochformat
  ws.pageSetup = {
    paperSize: 9, // A4
    orientation: 'portrait',
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    margins: {
      left: 0.35,
      right: 0.35,
      top: 0.45,
      bottom: 0.45,
      header: 0.25,
      footer: 0.25,
    },
  };

  // Spaltenbreiten einrichten
  // Spalten A..D: Karte links (11, 14, 14, 15)
  // Spalte E: Abstandhalter (3)
  // Spalten F..I: Karte rechts (11, 14, 14, 15)
  ws.columns = [
    { width: 11 },
    { width: 14 },
    { width: 14 },
    { width: 15 },
    { width: 3.5 }, // Trenner
    { width: 11 },
    { width: 14 },
    { width: 14 },
    { width: 15 },
  ];

  // 2. Kopfbereich
  const titleRow = ws.addRow(['ÜBERSICHT MIT KOMPAKTEN DETAILS — NOTENVERLAUF']);
  titleRow.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FF1E293B' } };
  ws.mergeCells('A1:I1');

  const metaParts = [];
  if (config?.className) metaParts.push(`Klasse: ${config.className}`);
  if (config?.subject) metaParts.push(`Fach: ${config.subject}`);
  if (config?.year) metaParts.push(`Schuljahr: ${config.year}`);
  metaParts.push(`Stand: ${new Date().toLocaleDateString('de-DE')}`);

  const metaRow = ws.addRow([metaParts.join('   |   ')]);
  metaRow.font = { name: 'Calibri', size: 9.5, color: { argb: 'FF64748B' } };
  ws.mergeCells('A2:I2');

  const legendRow = ws.addRow(['■ Klausuren (KA)     ■ Mündliche Noten     ■ Tests     ■ GFS & Referate     ■ Projekte']);
  legendRow.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FF475569' } };
  ws.mergeCells('A3:I3');

  const spacerHeader = ws.addRow([]);
  spacerHeader.height = 6;

  const borderStyle = {
    top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  };

  const headerFill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFF1F5F9' },
  };

  // 3. Schülerkarten paarweise anordnen (2 nebeneinander)
  let studentPairsOnPage = 0;

  for (let i = 0; i < sortedStudents.length; i += 2) {
    const s1 = sortedStudents[i];
    const s2 = sortedStudents[i + 1] ?? null;
    const base64_1 = chartBase64List[i];
    const base64_2 = s2 ? chartBase64List[i + 1] : null;

    const gStr1 = getStudentOverallGradeString(s1, detailCtx);
    const gStr2 = s2 ? getStudentOverallGradeString(s2, detailCtx) : '';

    const headerRowNum = ws.rowCount + 1;
    const cardHeaderRow = ws.addRow([]);
    cardHeaderRow.height = 22;

    // Linke Schülerkarte Header
    const name1 = `${i + 1}. ${s1.lastName || ''}, ${s1.firstName || ''}`.trim();
    ws.getCell(`A${headerRowNum}`).value = name1;
    ws.getCell(`C${headerRowNum}`).value = `Gesamt: ${gStr1}`;
    ws.mergeCells(`A${headerRowNum}:B${headerRowNum}`);
    ws.mergeCells(`C${headerRowNum}:D${headerRowNum}`);

    ['A', 'B', 'C', 'D'].forEach((col) => {
      const cell = ws.getCell(`${col}${headerRowNum}`);
      cell.fill = headerFill;
      cell.border = borderStyle;
    });
    ws.getCell(`A${headerRowNum}`).font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF1E293B' } };
    ws.getCell(`A${headerRowNum}`).alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    ws.getCell(`C${headerRowNum}`).font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF2563EB' } };
    ws.getCell(`C${headerRowNum}`).alignment = { vertical: 'middle', horizontal: 'right' };

    // Rechte Schülerkarte Header (falls vorhanden)
    if (s2) {
      const name2 = `${i + 2}. ${s2.lastName || ''}, ${s2.firstName || ''}`.trim();
      ws.getCell(`F${headerRowNum}`).value = name2;
      ws.getCell(`H${headerRowNum}`).value = `Gesamt: ${gStr2}`;
      ws.mergeCells(`F${headerRowNum}:G${headerRowNum}`);
      ws.mergeCells(`H${headerRowNum}:I${headerRowNum}`);

      ['F', 'G', 'H', 'I'].forEach((col) => {
        const cell = ws.getCell(`${col}${headerRowNum}`);
        cell.fill = headerFill;
        cell.border = borderStyle;
      });
      ws.getCell(`F${headerRowNum}`).font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF1E293B' } };
      ws.getCell(`F${headerRowNum}`).alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
      ws.getCell(`H${headerRowNum}`).font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF2563EB' } };
      ws.getCell(`H${headerRowNum}`).alignment = { vertical: 'middle', horizontal: 'right' };
    }

    // Schülerkarten Legende-Zeile
    const legendRowNum = ws.rowCount + 1;
    const cardLegendRow = ws.addRow([]);
    cardLegendRow.height = 16;

    const legendFill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFF8FAFC' },
    };

    ws.getCell(`A${legendRowNum}`).value = getStudentLegendString(s1, detailCtx);
    ws.mergeCells(`A${legendRowNum}:D${legendRowNum}`);
    ['A', 'B', 'C', 'D'].forEach((col) => {
      const cell = ws.getCell(`${col}${legendRowNum}`);
      cell.fill = legendFill;
      cell.border = borderStyle;
    });
    ws.getCell(`A${legendRowNum}`).font = { name: 'Calibri', size: 8.5, color: { argb: 'FF475569' } };
    ws.getCell(`A${legendRowNum}`).alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

    if (s2) {
      ws.getCell(`F${legendRowNum}`).value = getStudentLegendString(s2, detailCtx);
      ws.mergeCells(`F${legendRowNum}:I${legendRowNum}`);
      ['F', 'G', 'H', 'I'].forEach((col) => {
        const cell = ws.getCell(`${col}${legendRowNum}`);
        cell.fill = legendFill;
        cell.border = borderStyle;
      });
      ws.getCell(`F${legendRowNum}`).font = { name: 'Calibri', size: 8.5, color: { argb: 'FF475569' } };
      ws.getCell(`F${legendRowNum}`).alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    }

    const chartStartRow = ws.rowCount; // 0-basierter Zeilenindex für ExcelJS addImage

    // Diagramm 1 einbetten
    if (base64_1) {
      const imageId1 = wb.addImage({
        base64: base64_1,
        extension: 'png',
      });
      ws.addImage(imageId1, {
        tl: { col: 0, row: chartStartRow },
        ext: { width: 382, height: 185 },
      });
    }

    // Diagramm 2 einbetten
    if (base64_2) {
      const imageId2 = wb.addImage({
        base64: base64_2,
        extension: 'png',
      });
      ws.addImage(imageId2, {
        tl: { col: 5, row: chartStartRow },
        ext: { width: 382, height: 185 },
      });
    }

    // 11 Leerzeilen für die Diagrammhöhe reservieren (~185px)
    for (let r = 0; r < 11; r++) {
      const row = ws.addRow([]);
      row.height = 16.5;
    }

    // Zeilen-Abstandhalter
    const sepRow = ws.addRow([]);
    sepRow.height = 8;

    studentPairsOnPage++;
    // Nach 4 Schüler-Paaren (8 Schülern) Seitenumbruch einfügen
    if (studentPairsOnPage === 4 && i + 2 < sortedStudents.length) {
      try {
        sepRow.addPageBreak();
      } catch {
        // Fallback wenn addPageBreak nicht unterstützt wird
      }
      studentPairsOnPage = 0;
    }
  }

  const outFilename = filename || summaryOverviewCompactDetailsExportFilename(config, 'xlsx');
  const buffer = await wb.xlsx.writeBuffer();
  triggerBlobDownload(buffer, outFilename);
}
