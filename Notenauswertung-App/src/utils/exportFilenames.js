/** Dateiname für Export (ohne Pfad). @param {string} [ext] z. B. xlsx oder pdf */
export function buildExportFilename(segments, ext = 'xlsx') {
  const safeExt = String(ext || 'xlsx').replace(/^\./, '');
  const parts = (segments ?? [])
    .filter((p) => p != null && String(p).trim() !== '')
    .map((p) =>
      String(p)
        .trim()
        .replace(/[^\wäöüÄÖÜß.-]+/gi, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, ''),
    )
    .filter(Boolean);
  const base = parts.length ? parts.join('-') : 'Export';
  return `${base}.${safeExt}`;
}

export function summaryOverviewExportFilename(course, ext = 'xlsx') {
  return buildExportFilename(['Uebersicht', course?.subject, course?.className, course?.year], ext);
}

export function summaryOverviewDetailsExportFilename(course, ext = 'xlsx') {
  return buildExportFilename(['Uebersicht-Details', course?.subject, course?.className, course?.year], ext);
}

export function summaryOverviewCompactDetailsExportFilename(course, ext = 'xlsx') {
  return buildExportFilename(['Uebersicht-Kompakte-Details', course?.subject, course?.className, course?.year], ext);
}

export function examExportFilename(course, examId, ext = 'xlsx') {
  return buildExportFilename(['Klausur', `KA-${examId}`, course?.subject, course?.className, course?.year], ext);
}

export function testExportFilename(course, testId, testName, ext = 'xlsx') {
  const label = testName?.trim() ? testName.trim() : `Test-${testId}`;
  return buildExportFilename(['Test', label, course?.subject, course?.className, course?.year], ext);
}

export function oralExportFilename(course, oralId, oralName, ext = 'xlsx') {
  const label = oralName?.trim() ? oralName.trim() : `Muendlich-${oralId}`;
  return buildExportFilename(['Muendlich', label, course?.subject, course?.className, course?.year], ext);
}

export function oralExtendedExportFilename(course, oralId, oralName, ext = 'xlsx') {
  const label = oralName?.trim() ? oralName.trim() : `Muendlich-${oralId}`;
  return buildExportFilename(
    ['Muendlich-erweitert', label, course?.subject, course?.className, course?.year],
    ext,
  );
}

/** Gesamtexport des aktuellen Kurses (alle Blätter in einer Datei). */
export function courseFullExportFilename(course, ext = 'xlsx') {
  return buildExportFilename(['Klasse', course?.subject, course?.className, course?.year], ext);
}

export function gradingKeyExportFilename(course, keyName, ext = 'xlsx') {
  return buildExportFilename(['Notenschluessel', keyName, course?.subject, course?.className, course?.year], ext);
}

export function gradingKeysAllExportFilename(course, ext = 'xlsx') {
  return buildExportFilename(['Notenschluessel-alle', course?.subject, course?.className, course?.year], ext);
}

export function gfsExportFilename(course, ext = 'xlsx') {
  return buildExportFilename(['GFS', course?.subject, course?.className, course?.year], ext);
}

export function referatExportFilename(course, ext = 'xlsx') {
  return buildExportFilename(['Referate', course?.subject, course?.className, course?.year], ext);
}

export function projectExportFilename(course, projectId, projectName, ext = 'xlsx') {
  const label = projectName?.trim() ? projectName.trim() : `P-${projectId}`;
  return buildExportFilename(['Projekt', label, course?.subject, course?.className, course?.year], ext);
}

const KL_LIST_TYPE_SEGMENTS = {
  money: 'Geldliste',
  attendance: 'Anwesenheit',
  collection: 'Sammelliste',
  notes: 'Notizenliste',
};

export function klassenlehrerListExportFilename(course, type, subject, ext = 'pdf') {
  const typeLabel = KL_LIST_TYPE_SEGMENTS[type] || 'Liste';
  const subjectPart = subject?.trim() || typeLabel;
  return buildExportFilename(['KL', typeLabel, subjectPart, course?.subject, course?.className, course?.year], ext);
}

export function homeworkListExportFilename(course, title, ext = 'pdf') {
  const titlePart = title?.trim() || 'Hausaufgaben';
  return buildExportFilename(['Hausaufgaben', titlePart, course?.subject, course?.className, course?.year], ext);
}

export function studentOverviewExportFilename(course, student, ext = 'pdf') {
  const studentName = `${student?.lastName || ''}-${student?.firstName || ''}`.trim() || 'Schueler';
  return buildExportFilename(['Schueleruebersicht', studentName, course?.subject, course?.className, course?.year], ext);
}

export function nameTagsExportFilename(course, ext = 'pdf') {
  return buildExportFilename(['Namensschilder', course?.subject, course?.className, course?.year], ext);
}

