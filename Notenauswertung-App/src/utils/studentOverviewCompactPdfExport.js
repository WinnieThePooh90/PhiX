import { jsPDF } from 'jspdf';
import { triggerPdfDownload } from './phixPdfExport';
import { summaryOverviewCompactDetailsExportFilename } from './exportFilenames';
import {
  calculateStudentGrades,
  formatGrade,
  formatOverviewCalculatedGrade,
  getExamGradeForStudent,
  getTestGradeForStudent,
  getNormalizedExamScore,
  getStudentEffectiveExamFieldCount,
  getNormalizedOralGrade,
  getNormalizedTestScore,
  getProjectGradeForStudent,
  isProjectScoreCountedForStudent,
  storedGradeStringToClassic,
  storedGradeStringToNotenpunkte,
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

const COLORS = {
  bgLight: [248, 250, 252],
  bgMuted: [241, 245, 249],
  border: [203, 213, 225],
  borderLight: [226, 232, 240],
  textDark: [30, 41, 59],
  textMuted: [100, 116, 139],
  primary: [59, 130, 246],
  exam: [249, 115, 22],
  oral: [59, 130, 246],
  test: [34, 197, 94],
  gfs_referat: [234, 179, 8],
  project: [168, 85, 247],
  headerBg: [241, 245, 249],
  white: [255, 255, 255],
};

const LEGEND_ITEMS = [
  { label: 'Klausuren', color: COLORS.exam },
  { label: 'Mündlich', color: COLORS.oral },
  { label: 'Tests', color: COLORS.test },
  { label: 'GFS / Ref.', color: COLORS.gfs_referat },
  { label: 'Projekte', color: COLORS.project },
];

/**
 * Zeichnet eine kompakte Schülerkarte (92 mm x 63.5 mm) mit Name, Gesamtnote und Notenverlauf.
 */
function renderCompactStudentCard(doc, {
  student,
  studentIndex,
  x,
  y,
  width,
  height,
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
  showGfs,
  showReferate,
  weighting,
  customGradingKeys,
  gradeSys,
  testsWritten,
  testsAsHalfExam,
  testsAsOral,
}) {
  const isPoints = isPointsBasedGradeSystem(gradeSys);

  // 1. Kasten-Hintergrund & Rahmen
  doc.setFillColor(...COLORS.white);
  doc.setDrawColor(...COLORS.border);
  doc.setLineWidth(0.25);
  doc.roundedRect(x, y, width, height, 1.5, 1.5, 'FD');

  // 2. Kasten-Kopfzeile
  const headerH = 7.5;
  doc.setFillColor(...COLORS.headerBg);
  doc.roundedRect(x, y, width, headerH, 1.5, 1.5, 'F');
  doc.rect(x, y + headerH - 2, width, 2, 'F');
  doc.setDrawColor(...COLORS.borderLight);
  doc.setLineWidth(0.2);
  doc.line(x, y + headerH, x + width, y + headerH);

  // 3. Gesamtnote berechnen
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
    null, // filter = null für Gesamtnote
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

  let finalGradeStr = '-';
  if (finalGrade !== null && Number.isFinite(finalGrade)) {
    const formatted = formatOverviewCalculatedGrade(finalGrade, gradeSys, valuesAreNotenpunkte);
    if (isPoints) {
      finalGradeStr = `${formatted} NP`;
    } else {
      const rounded = Math.round(finalGrade);
      finalGradeStr = `${formatted} (${rounded})`;
    }
  }

  // 4. Header-Texte: Name links, Gesamtnote rechts
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...COLORS.textDark);

  const fullName = `${studentIndex}. ${student.lastName || ''}, ${student.firstName || ''}`.trim();
  // Name begrenzen, falls zu lang
  const maxNameWidth = width - 36;
  let displayName = fullName;
  if (doc.getTextWidth(displayName) > maxNameWidth) {
    while (displayName.length > 3 && doc.getTextWidth(`${displayName}…`) > maxNameWidth) {
      displayName = displayName.slice(0, -1);
    }
    displayName = `${displayName}…`;
  }
  doc.text(displayName, x + 2.8, y + 5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...COLORS.primary);
  doc.text(`Gesamt: ${finalGradeStr}`, x + width - 2.8, y + 5, { align: 'right' });

  // 5. Datenpunkte sammeln
  const examList = [];
  const testList = [];
  const oralList = [];
  const gfsReferatList = [];
  const projectList = [];

  Object.entries(exams || {})
    .filter(([, e]) => e && e.active)
    .sort(([a], [b]) => Number(a) - Number(b))
    .forEach(([id, e]) => {
      const { counted } = getNormalizedExamScore(e.scores?.[student.id], getStudentEffectiveExamFieldCount(e, student.id));
      const gr = getExamGradeForStudent(e, student.id, customGradingKeys, gradeSys);
      if (counted && gr !== null && Number.isFinite(gr)) {
        examList.push({ id: `exam-${id}`, type: 'exam', xIndex: examList.length + 1, grade: gr, color: COLORS.exam });
      }
    });

  if (testsWritten) {
    Object.entries(tests || {})
      .filter(([, t]) => t && t.active)
      .sort(([a], [b]) => Number(a) - Number(b))
      .forEach(([id, t]) => {
        const sm = t.scores ?? t.errors;
        const { counted } = getNormalizedTestScore(sm?.[student.id]);
        const gr = counted ? getTestGradeForStudent(t, student.id, customGradingKeys, gradeSys) : null;
        if (counted && gr !== null && Number.isFinite(gr)) {
          testList.push({ id: `test-${id}`, type: 'test', xIndex: testList.length + 1, grade: gr, color: COLORS.test });
        }
      });
  }

  Object.entries(orals || {})
    .filter(([, o]) => o && o.active !== false)
    .sort(([a], [b]) => Number(a) - Number(b))
    .forEach(([id, o]) => {
      const { value, counted } = getNormalizedOralGrade(o.grades?.[student.id]);
      const oralG =
        counted && value !== undefined && value !== null && value !== ''
          ? isPoints
            ? storedGradeStringToNotenpunkte(String(value), gradeSys)
            : storedGradeStringToClassic(String(value), gradeSys)
          : null;
      if (counted && oralG !== null && Number.isFinite(oralG)) {
        oralList.push({ id: `oral-${id}`, type: 'oral', xIndex: oralList.length + 1, grade: oralG, color: COLORS.oral });
      }
    });

  if (showGfs && Array.isArray(gfsEntries)) {
    gfsEntries
      .filter((e) => e && e.studentId === student.id)
      .forEach((e) => {
        const gNum = isPoints ? storedGradeStringToNotenpunkte(e.note, gradeSys) : storedGradeStringToClassic(e.note, gradeSys);
        if (e.gehalten === true && gNum !== null && Number.isFinite(gNum)) {
          gfsReferatList.push({ id: `gfs-${e.id}`, type: 'gfs_referat', xIndex: gfsReferatList.length + 1, grade: gNum, color: COLORS.gfs_referat });
        }
      });
  }

  if (showReferate && Array.isArray(referatEntries)) {
    referatEntries
      .filter((e) => e && e.studentId === student.id)
      .forEach((e) => {
        const gNum = isPoints ? storedGradeStringToNotenpunkte(e.note, gradeSys) : storedGradeStringToClassic(e.note, gradeSys);
        if (e.gehalten === true && gNum !== null && Number.isFinite(gNum)) {
          gfsReferatList.push({ id: `ref-${e.id}`, type: 'gfs_referat', xIndex: gfsReferatList.length + 1, grade: gNum, color: COLORS.gfs_referat });
        }
      });
  }

  Object.entries(projects || {})
    .filter(([, p]) => p && p.active)
    .sort(([a], [b]) => Number(a) - Number(b))
    .forEach(([id, p]) => {
      const counted = isProjectScoreCountedForStudent(p, student.id);
      const gr = getProjectGradeForStudent(p, student.id, customGradingKeys, gradeSys);
      if (counted && gr !== null && Number.isFinite(gr)) {
        projectList.push({ id: `proj-${id}`, type: 'project', xIndex: projectList.length + 1, grade: gr, color: COLORS.project });
      }
    });

  const totalPointsCount = examList.length + testList.length + oralList.length + gfsReferatList.length + projectList.length;
  const maxX = Math.max(1, examList.length, testList.length, oralList.length, gfsReferatList.length, projectList.length);

  // 6. Kurze Legende direkt unter der Kopfzeile
  const legendH = 4.4;
  const legendY = y + headerH;
  doc.setFillColor(...COLORS.bgLight);
  doc.rect(x, legendY, width, legendH, 'F');
  doc.setDrawColor(...COLORS.borderLight);
  doc.setLineWidth(0.18);
  doc.line(x, legendY + legendH, x + width, legendY + legendH);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5.5);
  doc.setTextColor(...COLORS.textMuted);
  let curLegX = x + 2.8;
  doc.text('Legende:', curLegX, legendY + 3.1);
  curLegX += doc.getTextWidth('Legende:') + 2.5;

  const studentLegend = [
    { label: 'KA', count: examList.length, color: COLORS.exam },
    { label: 'Mdl.', count: oralList.length, color: COLORS.oral },
    { label: 'Test', count: testList.length, color: COLORS.test },
    { label: 'GFS/Ref.', count: gfsReferatList.length, color: COLORS.gfs_referat },
    { label: 'Proj.', count: projectList.length, color: COLORS.project },
  ];

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(5.5);

  studentLegend.forEach((item) => {
    doc.setFillColor(...item.color);
    doc.circle(curLegX + 1.1, legendY + 2.3, 0.85, 'F');

    const text = item.count > 0 ? `${item.label} (${item.count})` : item.label;
    doc.setTextColor(...COLORS.textDark);
    doc.text(text, curLegX + 2.6, legendY + 3.1);
    curLegX += doc.getTextWidth(text) + 3.8;
  });

  // 7. Diagramm-Koordinaten
  const plotPadL = 6.5;
  const plotPadR = 4;
  const plotPadT = headerH + legendH + 2.2;
  const plotPadB = 4.5;

  const plotX = x + plotPadL;
  const plotY = y + plotPadT;
  const plotW = width - plotPadL - plotPadR;
  const plotH = height - plotPadT - plotPadB;

  // Plot-Hintergrund
  doc.setFillColor(...COLORS.bgLight);
  doc.setDrawColor(...COLORS.borderLight);
  doc.setLineWidth(0.2);
  doc.roundedRect(plotX, plotY, plotW, plotH, 1, 1, 'FD');

  const getPdfY = (val) => {
    if (isPoints) {
      const clamped = Math.max(0, Math.min(15, val));
      return plotY + plotH - (clamped / 15) * plotH;
    }
    const clamped = Math.max(1, Math.min(6, val));
    return plotY + plotH - ((clamped - 1) / 5) * plotH;
  };

  const getPdfX = (xIdx) => {
    const step = plotW / (maxX + 1);
    return plotX + xIdx * step;
  };

  // Horizontale Grid-Linien
  const yTicks = isPoints ? [0, 3, 6, 9, 12, 15] : [1, 2, 3, 4, 5, 6];
  doc.setFontSize(5);
  doc.setTextColor(...COLORS.textMuted);
  doc.setLineWidth(0.12);

  yTicks.forEach((tickVal) => {
    const py = getPdfY(tickVal);
    doc.setDrawColor(241, 245, 249);
    doc.line(plotX, py, plotX + plotW, py);
    doc.text(String(tickVal), plotX - 1.2, py + 0.6, { align: 'right' });
  });

  // Vertikale Grid-Linien & X-Ticks
  const xStep = maxX > 18 ? 3 : maxX > 10 ? 2 : 1;
  for (let i = 1; i <= maxX; i++) {
    const px = getPdfX(i);
    doc.setDrawColor(241, 245, 249);
    doc.line(px, plotY, px, plotY + plotH);
    if (i % xStep === 0 || i === 1 || i === maxX) {
      doc.text(String(i), px, plotY + plotH + 2.8, { align: 'center' });
    }
  }

  // Leerzustand
  if (totalPointsCount === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7);
    doc.setTextColor(...COLORS.textMuted);
    doc.text('Keine Noten vorhanden', plotX + plotW / 2, plotY + plotH / 2 + 1, { align: 'center' });
    return;
  }

  // Kollisionsauflösung für Punkte am selben X-Index
  const allPdfPoints = [...examList, ...testList, ...oralList, ...gfsReferatList, ...projectList];
  const byX = new Map();
  allPdfPoints.forEach((p) => {
    if (!byX.has(p.xIndex)) byX.set(p.xIndex, []);
    byX.get(p.xIndex).push(p);
  });

  const pdfPointsWithCoords = [];
  const Y_COLLISION_THRESHOLD_MM = 2.8;

  byX.forEach((itemsAtX) => {
    const sorted = [...itemsAtX].sort((a, b) => getPdfY(a.grade) - getPdfY(b.grade));
    const clusters = [];
    let curCluster = [];
    sorted.forEach((item) => {
      if (curCluster.length === 0) {
        curCluster.push(item);
      } else {
        const last = curCluster[curCluster.length - 1];
        if (Math.abs(getPdfY(item.grade) - getPdfY(last.grade)) < Y_COLLISION_THRESHOLD_MM) {
          curCluster.push(item);
        } else {
          clusters.push(curCluster);
          curCluster = [item];
        }
      }
    });
    if (curCluster.length > 0) clusters.push(curCluster);

    clusters.forEach((cluster) => {
      const m = cluster.length;
      cluster.forEach((item, idx) => {
        let xOffset = 0;
        if (m === 2) xOffset = idx === 0 ? -1.3 : 1.3;
        else if (m === 3) xOffset = (idx - 1) * 1.4;
        else if (m >= 4) xOffset = (idx - (m - 1) / 2) * 1.4;

        pdfPointsWithCoords.push({
          ...item,
          x: getPdfX(item.xIndex) + xOffset,
          y: getPdfY(item.grade),
          formattedGrade: formatGrade(item.grade, gradeSys, isPoints ? { inputScale: 'notenpunkte' } : undefined),
        });
      });
    });
  });

  // Verbindungslinien pro Notenserie
  const seriesGroups = [
    { items: examList, color: COLORS.exam },
    { items: oralList, color: COLORS.oral },
    { items: testList, color: COLORS.test },
    { items: gfsReferatList, color: COLORS.gfs_referat },
    { items: projectList, color: COLORS.project },
  ];

  doc.setLineWidth(0.28);
  seriesGroups.forEach((sg) => {
    if (sg.items.length > 1) {
      doc.setDrawColor(...sg.color);
      for (let i = 0; i < sg.items.length - 1; i++) {
        const p1 = pdfPointsWithCoords.find((p) => p.id === sg.items[i].id);
        const p2 = pdfPointsWithCoords.find((p) => p.id === sg.items[i + 1].id);
        if (p1 && p2) {
          doc.line(p1.x, p1.y, p2.x, p2.y);
        }
      }
    }
  });

  // Datenpunkte zeichnen
  pdfPointsWithCoords.forEach((p) => {
    doc.setFillColor(...p.color);
    doc.setDrawColor(255, 255, 255);
    doc.setLineWidth(0.22);
    doc.circle(p.x, p.y, 1.05, 'FD');

    // Notentext über dem Punkt
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(4.5);
    doc.setTextColor(...p.color);
    doc.text(p.formattedGrade, p.x, p.y - 1.4, { align: 'center' });
  });
}

/**
 * Zeichnet den Kopfbereich der DIN-A4-Seite inkl. Titel, Kursmetadaten und globaler Notenlegende.
 */
function renderPageHeader(doc, { config }) {
  const pw = 210;
  const marginLeft = 10;
  const marginRight = 10;
  const marginTop = 8;

  // 1. Titel & Metadaten
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...COLORS.textDark);
  doc.text('Übersicht mit kompakten Details — Notenverlauf', marginLeft, marginTop + 4);

  const metaParts = [];
  if (config?.className) metaParts.push(`Klasse: ${config.className}`);
  if (config?.subject) metaParts.push(`Fach: ${config.subject}`);
  if (config?.year) metaParts.push(`Schuljahr: ${config.year}`);
  const metaStr = metaParts.join('   |   ');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...COLORS.textMuted);
  doc.text(metaStr, pw - marginRight, marginTop + 4, { align: 'right' });

  // 2. Legende in der Kopfzeile
  let curLegX = marginLeft;
  const legY = marginTop + 9.5;
  doc.setFontSize(6.8);

  LEGEND_ITEMS.forEach((item) => {
    doc.setFillColor(...item.color);
    doc.circle(curLegX + 1.2, legY - 0.7, 1.1, 'F');
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...COLORS.textDark);
    doc.text(item.label, curLegX + 3.2, legY);
    curLegX += doc.getTextWidth(item.label) + 7;
  });

  const dateStr = `Stand: ${new Date().toLocaleDateString('de-DE')}`;
  doc.setTextColor(...COLORS.textMuted);
  doc.text(dateStr, pw - marginRight, legY, { align: 'right' });

  // Trennlinie
  doc.setDrawColor(...COLORS.border);
  doc.setLineWidth(0.25);
  doc.line(marginLeft, marginTop + 12, pw - marginRight, marginTop + 12);
}

/**
 * Zeichnet die Fußzeile der Seite.
 */
function renderPageFooter(doc, { pageIndex, totalPages }) {
  const pw = 210;
  const ph = 297;
  const marginLeft = 10;
  const marginRight = 10;
  const y = ph - 6;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...COLORS.textMuted);
  doc.text('PhiX Notenauswertung', marginLeft, y);
  doc.text(`Seite ${pageIndex + 1} von ${totalPages}`, pw - marginRight, y, { align: 'right' });
}

/**
 * Exportiert die kompakte Detail-Übersicht für alle Schüler als DIN-A4 PDF (maximal 8 Schüler pro Seite, je 2 nebeneinander).
 */
export function exportAllStudentsOverviewCompactPdf({
  students = [],
  config,
  exams = {},
  orals = {},
  tests = {},
  projects = {},
  gfsEntries = [],
  referatEntries = [],
  referatCountsAsExam,
  referatCountsAsOral,
  referatCountsAsPartialWritten,
  referatWrittenPercent,
  referatCountsAsPartialOral,
  referatOralPercent,
  referatCountsAsFinalPercent,
  referatFinalPercent,
  showGfs,
  showReferate,
  weighting,
  customGradingKeys,
  gradeSys,
  testsWritten,
  testsAsHalfExam,
  testsAsOral,
  filename,
}) {
  const sortedStudents = [...students].sort((a, b) =>
    (a.lastName || '').localeCompare(b.lastName || '', 'de') ||
    (a.firstName || '').localeCompare(b.firstName || '', 'de')
  );

  if (sortedStudents.length === 0) return;

  const resolvedGradeSys = gradeSys || normalizeCourseGradeSystem(config?.gradeSystem);
  const resolvedCustomKeys = customGradingKeys || getCourseGradingKeysLookup(config?.customGradingKeys);
  const resolvedWeighting = weighting || resolveCourseWeighting(config?.weighting, config, exams, tests);
  const resolvedTestsWritten = testsWritten !== undefined ? testsWritten : config?.testsWritten !== false;
  const resolvedTestsAsHalfExam = testsAsHalfExam !== undefined ? testsAsHalfExam : usesTestsAsHalfExam(config);
  const resolvedTestsAsOral = testsAsOral !== undefined ? testsAsOral : usesTestsAsOral(config);
  const resolvedShowGfs = showGfs !== undefined ? showGfs : config?.gfsAccepted !== false;
  const resolvedShowReferate = showReferate !== undefined ? showReferate : config?.referateAccepted === true;
  const resolvedReferatCountsAsExam = referatCountsAsExam !== undefined ? referatCountsAsExam : usesReferatAsExam(config);
  const resolvedReferatCountsAsOral = referatCountsAsOral !== undefined ? referatCountsAsOral : usesReferatAsOral(config);
  const resolvedReferatCountsAsPartialWritten = referatCountsAsPartialWritten !== undefined ? referatCountsAsPartialWritten : usesReferatWrittenPercent(config);
  const resolvedReferatWrittenPercent = referatWrittenPercent ?? config?.referatWrittenPercent ?? 100;
  const resolvedReferatCountsAsPartialOral = referatCountsAsPartialOral !== undefined ? referatCountsAsPartialOral : usesReferatOralPercent(config);
  const resolvedReferatOralPercent = referatOralPercent ?? config?.referatOralPercent ?? 100;
  const resolvedReferatCountsAsFinalPercent = referatCountsAsFinalPercent !== undefined ? referatCountsAsFinalPercent : usesReferatFinalPercent(config);
  const resolvedReferatFinalPercent = referatFinalPercent ?? config?.referatFinalPercent ?? 100;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const STUDENTS_PER_PAGE = 8;
  const totalPages = Math.ceil(sortedStudents.length / STUDENTS_PER_PAGE);

  // Raster-Layout: 2 Spalten x 4 Zeilen
  const marginLeft = 10;
  const colGap = 6;
  const cardW = 92;
  const cardH = 63.5;
  const rowGap = 3.5;
  const gridStartY = 22;

  for (let pageIdx = 0; pageIdx < totalPages; pageIdx++) {
    if (pageIdx > 0) {
      doc.addPage('a4', 'portrait');
    }

    renderPageHeader(doc, { config, pageIndex: pageIdx, totalPages });
    renderPageFooter(doc, { pageIndex: pageIdx, totalPages });

    const pageStudents = sortedStudents.slice(
      pageIdx * STUDENTS_PER_PAGE,
      (pageIdx + 1) * STUDENTS_PER_PAGE
    );

    pageStudents.forEach((student, sIdx) => {
      const overallIndex = pageIdx * STUDENTS_PER_PAGE + sIdx + 1;
      const col = sIdx % 2;
      const row = Math.floor(sIdx / 2);

      const cardX = marginLeft + col * (cardW + colGap);
      const cardY = gridStartY + row * (cardH + rowGap);

      renderCompactStudentCard(doc, {
        student,
        studentIndex: overallIndex,
        x: cardX,
        y: cardY,
        width: cardW,
        height: cardH,
        config,
        exams,
        orals,
        tests,
        projects,
        gfsEntries,
        referatEntries,
        referatCountsAsExam: resolvedReferatCountsAsExam,
        referatCountsAsOral: resolvedReferatCountsAsOral,
        referatCountsAsPartialWritten: resolvedReferatCountsAsPartialWritten,
        referatWrittenPercent: resolvedReferatWrittenPercent,
        referatCountsAsPartialOral: resolvedReferatCountsAsPartialOral,
        referatOralPercent: resolvedReferatOralPercent,
        referatCountsAsFinalPercent: resolvedReferatCountsAsFinalPercent,
        referatFinalPercent: resolvedReferatFinalPercent,
        showGfs: resolvedShowGfs,
        showReferate: resolvedShowReferate,
        weighting: resolvedWeighting,
        customGradingKeys: resolvedCustomKeys,
        gradeSys: resolvedGradeSys,
        testsWritten: resolvedTestsWritten,
        testsAsHalfExam: resolvedTestsAsHalfExam,
        testsAsOral: resolvedTestsAsOral,
      });
    });
  }

  const outFilename = filename || summaryOverviewCompactDetailsExportFilename(config, 'pdf');
  triggerPdfDownload(doc, outFilename);
}
