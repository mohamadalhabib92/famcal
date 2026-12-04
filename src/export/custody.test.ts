import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseRange, rowsInRange, toRangeICS, toRangePdf, type SourceEvent } from './custody.ts';

function event(partial: Partial<SourceEvent> & Pick<SourceEvent, 'id' | 'title' | 'date'>): SourceEvent {
  return {
    start: '09:00',
    durationMin: 60,
    repeat: 'none',
    who: 'Léa, Camille',
    place: '',
    updatedAt: 10,
    include: true,
    ...partial,
  };
}

describe('export de garde', () => {
  const range = { from: '2026-12-01', to: '2026-12-07' };
  const events = [
    event({ id: 'in', title: 'Semaine chez Camille', date: '2026-12-05', durationMin: 600 }),
    event({ id: 'out', title: 'Hors période', date: '2026-11-01' }),
    event({ id: 'week', title: 'Piano', date: '2026-12-02', start: '17:00', repeat: 'weekly', until: '2026-12-31', who: 'Léa' }),
    event({ id: 'secret', title: 'Secret de Karim', date: '2026-12-06', include: false }),
  ];

  it('refuse une période inversée ou trop longue', () => {
    assert.equal(parseRange('2026-12-08', '2026-12-01'), null);
    assert.equal(parseRange('pas-une-date', '2026-12-01'), null);
    assert.equal(parseRange('2020-01-01', '2026-01-01'), null);
    assert.deepEqual(parseRange('2026-12-01', '2026-12-07'), range);
  });

  it('garde les occurrences de la période et laisse dehors le privé', () => {
    const titles = rowsInRange(events, range).map((row) => row.title);
    assert.equal(titles.includes('Semaine chez Camille'), true);
    assert.equal(titles.includes('Piano'), true);
    assert.equal(titles.includes('Hors période'), false);
    assert.equal(titles.includes('Secret de Karim'), false);
    assert.equal(titles.filter((title) => title === 'Piano').length, 1);
  });

  it('écrit un ICS et un PDF limités à la période', () => {
    const rows = rowsInRange(events, range);
    const ics = toRangeICS(rows);
    assert.match(ics, /BEGIN:VCALENDAR/);
    assert.match(ics, /Semaine chez Camille/);
    assert.match(ics, /Piano/);
    assert.equal(ics.includes('Hors période'), false);
    assert.equal(ics.includes('Secret de Karim'), false);
    assert.match(ics, /DTSTART:20261205T090000/);
    const pdf = toRangePdf('Famille Martin', range, rows);
    assert.match(pdf, /^%PDF-1\.4/);
    assert.match(pdf, /%%EOF/);
    assert.match(pdf, /Organisation de la garde/);
    assert.match(pdf, /Famille Martin/);
    assert.match(pdf, /Semaine chez Camille/);
    assert.equal(pdf.includes('Hors période'), false);
    const start = Number(pdf.split('startxref\n')[1]?.split('\n')[0]);
    assert.equal(Number.isFinite(start) && start > 0, true);
  });
});