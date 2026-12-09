import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import {
  buildBandsFromAnchorThresholds,
  normalizeGradeKeyThresholds,
  displayPointIntervalsHalfSteps,
  normalizeQuarterGrade,
} from '../utils/calculator';
import GradingKeyChart from './GradingKeyChart';
import { isAbiBaWue2026KeyFamilyId } from '../data/kmBwAbiPhysik2026GradingKey';
import { isAbiBaWue2026Mathematik100BeFamilyId } from '../data/abiBaWu2026Mathematik100BeGradingKey';
import { FORMULA_QUARTER_GRADES } from '../data/formulaGradingKey';

function parseLocalizedNumber(raw) {
  if (raw === '' || raw == null) return null;
  const n = parseFloat(String(raw).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

function formatPercentDisplay(val) {
  if (val === '' || val == null) return '';
  const n = parseLocalizedNumber(val);
  if (n === null) return '';
  const rounded = Math.round(n * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded).replace('.', ',');
}

function getDisplayPktBounds(row, part, ref, pktIntegerDisplay) {
  const loN = parseLocalizedNumber(row.lo);
  const hiN = parseLocalizedNumber(row.hi);
  if (!(ref > 0) || (loN === null && hiN === null)) {
    return { minPkt: '', maxPkt: '' };
  }
  let minPkt = '';
  let maxPkt = '';
  if (loN !== null) {
    if (pktIntegerDisplay) {
      minPkt = String(Math.max(0, Math.min(ref, Math.ceil((ref * loN) / 100 - 1e-9))));
    } else if (part) {
      minPkt = formatPointsHalfStepDisplay(part.pktLo);
    } else {
      const loPkt = Math.round(((ref * loN) / 100) * 2) / 2;
      minPkt = formatPointsHalfStepDisplay(loPkt);
    }
  }
  if (hiN !== null) {
    if (pktIntegerDisplay) {
      maxPkt = String(Math.max(0, Math.min(ref, Math.floor((ref * hiN) / 100 + 1e-9))));
    } else if (part) {
      maxPkt = formatPointsHalfStepDisplay(part.pktHi);
    } else {
      const hiPkt = Math.round(((ref * hiN) / 100) * 2) / 2;
      maxPkt = formatPointsHalfStepDisplay(hiPkt);
    }
  }
  return { minPkt, maxPkt };
}

function populateBandsWithPoints(bandList, ref, pktIntegerDisplay) {
  const clean = (bandList || []).map((row) => ({
    g: Number(row.g),
    lo: parseLocalizedNumber(row.lo),
    hi: parseLocalizedNumber(row.hi),
  }));
  const pktMap = new Map();
  if (!pktIntegerDisplay && ref > 0 && clean.every((b) => b.lo !== null && b.hi !== null)) {
    for (const r of displayPointIntervalsHalfSteps(ref, clean)) {
      pktMap.set(normalizeQuarterGrade(r.g), r);
    }
  }
  return (bandList || []).map((row) => {
    const g = Number(row.g);
    const part = pktMap.get(normalizeQuarterGrade(g));
    const { minPkt, maxPkt } = getDisplayPktBounds(row, part, ref, pktIntegerDisplay);
    return {
      g,
      lo: formatPercentDisplay(row.lo),
      hi: formatPercentDisplay(row.hi),
      pktLo: minPkt,
      pktHi: maxPkt,
    };
  });
}

function cellDraftKey(gradeVal, field) {
  return `${gradeVal}:${field}`;
}

function formatPointsHalfStepDisplay(n) {
  const x = Number(n);
  if (!Number.isFinite(x)) return '–';
  const s = Math.abs(x % 1) < 1e-9 ? String(Math.round(x)) : x.toFixed(1);
  return s.replace('.', ',');
}

function cloneBands(bands) {
  return (bands || []).map((row) => {
    const loN = parseLocalizedNumber(row.lo);
    const hiN = parseLocalizedNumber(row.hi);
    return {
      g: Number(row.g),
      lo: loN !== null ? Math.round(loN * 100) / 100 : null,
      hi: hiN !== null ? Math.round(hiN * 100) / 100 : null,
    };
  });
}

function validateBands(bands) {
  if (!bands?.length) return 'Mindestens ein Intervall erforderlich.';
  const rows = cloneBands(bands);
  for (const r of rows) {
    if (r.lo === null || r.hi === null || !Number.isFinite(r.g) || !Number.isFinite(r.lo) || !Number.isFinite(r.hi)) {
      return 'Alle Prozentfelder müssen ausgefüllt sein und gültige Zahlen sein.';
    }
    if (r.lo > r.hi) return 'Bei jeder Note muss die untere Prozentgrenze ≤ der oberen sein.';
  }
  const sorted = [...rows].sort((a, b) => a.lo - b.lo);
  if (sorted[0].lo > 0.15) return 'Die Intervalle sollten bei 0 % beginnen (erste Note ab 0 %).';
  if (sorted[sorted.length - 1].hi < 99.85) return 'Die Intervalle sollten bis 100 % reichen.';
  for (let i = 1; i < sorted.length; i += 1) {
    const gap = sorted[i].lo - sorted[i - 1].hi;
    if (gap < -0.05) return 'Intervalle dürfen sich nicht widersprüchlich überlappen.';
  }
  return null;
}

export default function CustomGradingKeyModal({ open, onClose, initialKey, onSave }) {
  const [name, setName] = useState('');
  const [refMax, setRefMax] = useState(50);
  const [bands, setBands] = useState([]);
  const [anchorP1, setAnchorP1] = useState('95');
  const [anchorP2, setAnchorP2] = useState('75');
  const [anchorP4, setAnchorP4] = useState('45');
  const [anchorGood, setAnchorGood] = useState('');
  const [anchorBad, setAnchorBad] = useState('');
  const [error, setError] = useState(null);
  const [pktIntegerDisplay, setPktIntegerDisplay] = useState(false);
  const [cellDraft, setCellDraft] = useState({});

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setCellDraft({});
    if (initialKey?.bands?.length) {
      const initRef = Number(initialKey.referenceMaxPoints) > 0 ? Number(initialKey.referenceMaxPoints) : 50;
      const initPktInt =
        !!initialKey.pktIntegerDisplay ||
        isAbiBaWue2026KeyFamilyId(initialKey.id) ||
        isAbiBaWue2026Mathematik100BeFamilyId(initialKey.id);
      setName(initialKey.name || '');
      setRefMax(String(initRef));
      setPktIntegerDisplay(initPktInt);
      setBands(populateBandsWithPoints(cloneBands(initialKey.bands), initRef, initPktInt));
      setAnchorP1('95');
      setAnchorP2('75');
      setAnchorP4('45');
      setAnchorGood('');
      setAnchorBad('');
    } else {
      setName('');
      setRefMax('50');
      setPktIntegerDisplay(false);
      const built = buildBandsFromAnchorThresholds(
        { percent1: '95', percent2: '75', percent4: '45' },
        50,
        8000,
      );
      setBands(populateBandsWithPoints(built || [], 50, false));
      setAnchorP1('95');
      setAnchorP2('75');
      setAnchorP4('45');
      setAnchorGood('');
      setAnchorBad('');
    }
  }, [open, initialKey?.id]);

  const handleClearAll = () => {
    setName('');
    setRefMax('');
    setAnchorP1('');
    setAnchorP2('');
    setAnchorP4('');
    setAnchorGood('');
    setAnchorBad('');
    setCellDraft({});
    setError(null);
    setBands((prev) => {
      const grades = (prev?.length ? prev : FORMULA_QUARTER_GRADES.map((g) => ({ g }))).map((b) => Number(b.g));
      return grades.map((g) => ({ g, lo: '', hi: '', pktLo: '', pktHi: '' }));
    });
  };

  const applyAnchors = () => {
    setError(null);
    const raw = {
      percent1: anchorP1,
      percent2: anchorP2,
      percent4: anchorP4,
      goodPlateauMin: anchorGood.trim() === '' ? undefined : anchorGood,
      badPlateauMax: anchorBad.trim() === '' ? undefined : anchorBad,
    };
    const norm = normalizeGradeKeyThresholds(raw);
    if (!norm) {
      setError('Anker: bitte drei gültige Prozentwerte eingeben.');
      return;
    }
    const refVal = Math.max(1, parseLocalizedNumber(refMax) || 50);
    const built = buildBandsFromAnchorThresholds(raw, refVal, 8000);
    if (!built?.length) {
      setError('Intervalle konnten nicht berechnet werden.');
      return;
    }
    const sorted = [...built].sort((a, b) => Number(a.g) - Number(b.g));
    setBands(populateBandsWithPoints(sorted, refVal, pktIntegerDisplay));
  };

  const updateBandField = (gradeVal, key, raw) => {
    setBands((prev) => prev.map((b) => (Number(b.g) === Number(gradeVal) ? { ...b, [key]: raw } : b)));
  };

  const commitBandNumber = (gradeVal, key, raw) => {
    const pktField = key === 'lo' ? 'pktLo' : 'pktHi';
    const trimmed = String(raw ?? '').trim();
    if (trimmed === '') {
      setBands((prev) =>
        prev.map((b) => (Number(b.g) === Number(gradeVal) ? { ...b, [key]: '', [pktField]: '' } : b)),
      );
      return;
    }
    const n = parseLocalizedNumber(trimmed);
    if (n === null) return;
    const refVal = parseLocalizedNumber(refMax);
    const pktDisplay = refVal > 0 ? formatPercentDisplay((n / 100) * refVal) : '';
    setBands((prev) =>
      prev.map((b) => {
        if (Number(b.g) !== Number(gradeVal)) return b;
        return { ...b, [key]: trimmed, [pktField]: pktDisplay };
      }),
    );
  };

  const commitBandPoints = (gradeVal, bound, raw) => {
    const pktField = bound === 'lo' ? 'pktLo' : 'pktHi';
    const trimmed = String(raw ?? '').trim();
    if (trimmed === '') {
      setBands((prev) =>
        prev.map((b) => (Number(b.g) === Number(gradeVal) ? { ...b, [pktField]: '', [bound]: '' } : b)),
      );
      return;
    }
    const pkt = parseLocalizedNumber(trimmed);
    if (pkt === null) return;
    const refVal = parseLocalizedNumber(refMax);
    if (!(refVal > 0)) return;
    const pct = Math.round(((pkt / refVal) * 100) * 100) / 100;
    const pctFormatted = formatPercentDisplay(pct);
    setBands((prev) =>
      prev.map((b) =>
        Number(b.g) === Number(gradeVal)
          ? { ...b, [pktField]: trimmed, [bound]: pctFormatted }
          : b,
      ),
    );
  };

  const clearCellDraft = (gradeVal, field) => {
    const key = cellDraftKey(gradeVal, field);
    setCellDraft((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Bitte einen Namen für den Notenschlüssel eingeben.');
      return;
    }
    const msg = validateBands(bands);
    if (msg) {
      setError(msg);
      return;
    }
    const sorted = cloneBands(bands).sort((a, b) => a.lo - b.lo);
    const parsedRef = parseLocalizedNumber(refMax);
    onSave({
      id: initialKey?.id || `ck_${Date.now()}`,
      name: trimmed,
      referenceMaxPoints: parsedRef > 0 ? parsedRef : 50,
      bands: sorted,
      ...(pktIntegerDisplay ? { pktIntegerDisplay: true } : {}),
    });
    onClose();
  };

  const parsedRefMax = parseLocalizedNumber(refMax);
  const hasRefMax = parsedRefMax !== null && parsedRefMax > 0;
  const ref = hasRefMax ? parsedRefMax : 0;

  if (!open) return null;

  const rowsByGrade = [...bands].sort((a, b) => Number(a.g) - Number(b.g));

  return createPortal(
    <div
      className="modal-overlay"
      role="presentation"
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(15, 23, 42, 0.45)',
        zIndex: 10000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
      }}
      onMouseDown={(ev) => {
        if (ev.target === ev.currentTarget) onClose();
      }}
    >
      <div
        className="glass-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="custom-key-modal-title"
        style={{
          maxWidth: 'min(52rem, 100%)',
          maxHeight: 'min(90vh, 100%)',
          overflow: 'auto',
          padding: '1.25rem',
          width: '100%',
        }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div style={{ position: 'relative', marginBottom: '1rem' }}>
          <h2 id="custom-key-modal-title" style={{ marginTop: 0, marginBottom: 0, paddingRight: '8.5rem' }}>
            {initialKey ? 'Notenschlüssel bearbeiten' : 'Neuen Notenschlüssel erstellen'}
          </h2>
          <div
            style={{
              position: 'absolute',
              top: 0,
              right: 0,
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            <button
              type="button"
              className="tab secondary"
              onClick={handleClearAll}
              title="Alle Eingabefelder leeren"
              style={{
                height: '2rem',
                padding: '0 0.75rem',
                fontSize: '0.85rem',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              Leeren
            </button>
            <button
              type="button"
              className="tab secondary"
              onClick={onClose}
              aria-label="Schließen ohne Speichern"
              title="Schließen"
              style={{
                width: '2rem',
                height: '2rem',
                minWidth: '2rem',
                padding: 0,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <X size={18} strokeWidth={2.25} aria-hidden />
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="mb-4">
            <label className="text-muted" style={{ display: 'block', marginBottom: '0.25rem' }}>
              Name
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              style={{ width: '100%', maxWidth: '28rem', padding: '0.4rem' }}
              placeholder="z. B. Klassenarbeit Maßstab"
            />
          </div>

          <div className="flex flex-wrap gap-4 mb-4" style={{ alignItems: 'flex-end' }}>
            <div>
              <label className="text-muted" style={{ display: 'block', marginBottom: '0.25rem' }}>
                Referenz-Maximalpunkte (für Punkt-Spalte)
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={refMax}
                onChange={(e) => setRefMax(e.target.value)}
                onBlur={(e) => {
                  const n = parseLocalizedNumber(e.target.value);
                  if (n === null || !(n > 0)) {
                    setRefMax('');
                  }
                }}
                style={{ width: '5rem', padding: '0.35rem' }}
                aria-label="Referenz-Maximalpunkte"
              />
            </div>
          </div>

          <fieldset className="mb-4" style={{ border: '1px solid var(--border)', borderRadius: '8px', padding: '0.75rem' }}>
            <legend className="text-muted" style={{ fontSize: '0.85rem' }}>
              Schnellerzeugen aus Ankern
            </legend>
            <div className="flex flex-wrap gap-3 mb-2" style={{ alignItems: 'flex-end' }}>
              <div>
                <label className="text-muted" style={{ display: 'block', fontSize: '0.75rem' }}>1,0 ab %</label>
                <input value={anchorP1} onChange={(e) => setAnchorP1(e.target.value)} style={{ width: '4.5rem', padding: '0.3rem' }} />
              </div>
              <div>
                <label className="text-muted" style={{ display: 'block', fontSize: '0.75rem' }}>2,0 ab %</label>
                <input value={anchorP2} onChange={(e) => setAnchorP2(e.target.value)} style={{ width: '4.5rem', padding: '0.3rem' }} />
              </div>
              <div>
                <label className="text-muted" style={{ display: 'block', fontSize: '0.75rem' }}>4,0 ab %</label>
                <input value={anchorP4} onChange={(e) => setAnchorP4(e.target.value)} style={{ width: '4.5rem', padding: '0.3rem' }} />
              </div>
              <div>
                <label className="text-muted" style={{ display: 'block', fontSize: '0.75rem' }}>Plateau 1,0 ab %</label>
                <input value={anchorGood} onChange={(e) => setAnchorGood(e.target.value)} placeholder="opt." style={{ width: '4.5rem', padding: '0.3rem' }} />
              </div>
              <div>
                <label className="text-muted" style={{ display: 'block', fontSize: '0.75rem' }}>Plateau 6,0 bis %</label>
                <input value={anchorBad} onChange={(e) => setAnchorBad(e.target.value)} placeholder="opt." style={{ width: '4.5rem', padding: '0.3rem' }} />
              </div>
              <button type="button" className="tab secondary" onClick={applyAnchors}>
                Intervalle aus Ankern berechnen
              </button>
            </div>
          </fieldset>

          <div style={{ overflowX: 'auto', marginBottom: '1rem' }}>
            <table style={{ width: '100%', fontSize: '0.82rem', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: 'var(--surface)' }}>
                  <th style={{ padding: '0.4rem' }}>Min Pkt</th>
                  <th style={{ padding: '0.4rem' }}>Max Pkt</th>
                  <th style={{ padding: '0.4rem', textAlign: 'left' }}>Note</th>
                  <th style={{ padding: '0.4rem' }}>Min %</th>
                  <th style={{ padding: '0.4rem' }}>Max %</th>
                </tr>
              </thead>
              <tbody>
                {rowsByGrade.map((b) => {
                  const row = bands.find((x) => Number(x.g) === Number(b.g)) || b;
                  const gLabel = Number.isInteger(b.g) ? `${b.g},0` : String(b.g).replace('.', ',');
                  const minPkt = row.pktLo ?? '';
                  const maxPkt = row.pktHi ?? '';
                  const minPktDraftKey = cellDraftKey(b.g, 'pktLo');
                  const maxPktDraftKey = cellDraftKey(b.g, 'pktHi');
                  const minPktValue = cellDraft[minPktDraftKey] ?? minPkt;
                  const maxPktValue = cellDraft[maxPktDraftKey] ?? maxPkt;
                  const cellDisabledStyle = !hasRefMax
                    ? { opacity: 0.45, cursor: 'not-allowed', backgroundColor: 'var(--surface)' }
                    : undefined;
                  return (
                    <tr key={`g-${b.g}`} style={{ borderTop: '1px solid var(--border)' }}>
                      <td style={{ padding: '0.35rem' }}>
                        <input
                          type="text"
                          inputMode="decimal"
                          disabled={!hasRefMax}
                          value={minPktValue}
                          onChange={(e) =>
                            setCellDraft((prev) => ({ ...prev, [minPktDraftKey]: e.target.value }))
                          }
                          onBlur={(e) => {
                            commitBandPoints(b.g, 'lo', e.target.value);
                            clearCellDraft(b.g, 'pktLo');
                          }}
                          style={{ width: '4.5rem', padding: '0.25rem', textAlign: 'center', ...cellDisabledStyle }}
                          aria-label={`Minimale Punkte für Note ${gLabel}`}
                        />
                      </td>
                      <td style={{ padding: '0.35rem' }}>
                        <input
                          type="text"
                          inputMode="decimal"
                          disabled={!hasRefMax}
                          value={maxPktValue}
                          onChange={(e) =>
                            setCellDraft((prev) => ({ ...prev, [maxPktDraftKey]: e.target.value }))
                          }
                          onBlur={(e) => {
                            commitBandPoints(b.g, 'hi', e.target.value);
                            clearCellDraft(b.g, 'pktHi');
                          }}
                          style={{ width: '4.5rem', padding: '0.25rem', textAlign: 'center', ...cellDisabledStyle }}
                          aria-label={`Maximale Punkte für Note ${gLabel}`}
                        />
                      </td>
                      <td style={{ padding: '0.35rem' }}>{gLabel}</td>
                      <td style={{ padding: '0.35rem' }}>
                        <input
                          type="text"
                          inputMode="decimal"
                          disabled={!hasRefMax}
                          value={row.lo ?? ''}
                          onChange={(e) => updateBandField(b.g, 'lo', e.target.value)}
                          onBlur={(e) => commitBandNumber(b.g, 'lo', e.target.value)}
                          style={{ width: '4.5rem', padding: '0.25rem', ...cellDisabledStyle }}
                          aria-label={`Minimale Prozent für Note ${gLabel}`}
                        />
                      </td>
                      <td style={{ padding: '0.35rem' }}>
                        <input
                          type="text"
                          inputMode="decimal"
                          disabled={!hasRefMax}
                          value={row.hi ?? ''}
                          onChange={(e) => updateBandField(b.g, 'hi', e.target.value)}
                          onBlur={(e) => commitBandNumber(b.g, 'hi', e.target.value)}
                          style={{ width: '4.5rem', padding: '0.25rem', ...cellDisabledStyle }}
                          aria-label={`Maximale Prozent für Note ${gLabel}`}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div
            style={{
              marginBottom: '1rem',
              padding: '0.75rem 1rem',
              border: '1px solid var(--border)',
              borderRadius: '8px',
              background: 'hsl(var(--muted) / 0.2)',
            }}
          >
            <p className="text-muted" style={{ margin: '0 0 0.5rem', fontSize: '0.85rem' }}>
              Diagramm des eingestellten Schlüssels (Referenz: {hasRefMax ? ref : '–'} Maximalpunkte)
            </p>
            {bands?.length > 0 &&
            ref > 0 &&
            bands.every(
              (b) => parseLocalizedNumber(b.lo) !== null && parseLocalizedNumber(b.hi) !== null,
            ) ? (
              <GradingKeyChart
                type="1"
                maxPoints={ref}
                customBands={bands.map((b) => ({
                  g: Number(b.g),
                  lo: parseLocalizedNumber(b.lo),
                  hi: parseLocalizedNumber(b.hi),
                }))}
              />
            ) : (
              <p className="text-muted" style={{ margin: 0, fontSize: '0.82rem' }}>
                Sobald Intervalle vorhanden sind, erscheint hier der Verlauf Punkte → Note.
              </p>
            )}
          </div>

          {error && (
            <p style={{ color: 'var(--danger)', fontSize: '0.88rem', marginBottom: '0.75rem' }} role="alert">
              {error}
            </p>
          )}

          <div className="flex gap-2 flex-wrap" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="tab secondary" onClick={onClose}>
              Abbrechen
            </button>
            <button type="submit" className="tab">
              Speichern
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
