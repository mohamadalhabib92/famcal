import { DAYS_FR, fmtDate } from '../kit/format';

export type DateRange = { from: string; to: string };

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y, (m ?? 1) - 1, d ?? 1);
  date.setDate(date.getDate() + n);
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${mm}-${dd}`;
}

/** Période inclusive, au plus un an. Rien n’est gardé dans le document local. */
export function parseRange(from: string, to: string): DateRange | null {
  if (!DAY.test(from) || !DAY.test(to) || from > to) return null;
  let cursor = from;
  let count = 0;
  while (cursor <= to) {
    count += 1;
    if (count > 366) return null;
    cursor = addDays(cursor, 1);
  }
  return { from, to };
}

export type SourceEvent = {
  id: string;
  title: string;
  date: string;
  start: string | null;
  durationMin: number;
  repeat: 'none' | 'daily' | 'weekly';
  until?: string;
  who: string;
  place: string;
  updatedAt: number;
  include: boolean;
};

export type RangeRow = SourceEvent & { day: string };

function occursOn(event: SourceEvent, day: string): boolean {
  if (!event.include) return false;
  if (event.date === day) return true;
  if (event.repeat === 'none' || day < event.date || (event.until && day > event.until)) return false;
  if (event.repeat === 'daily') return true;
  const weekday = (iso: string) => {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, (m ?? 1) - 1, d ?? 1).getDay();
  };
  return weekday(day) === weekday(event.date);
}

export function rowsInRange(events: SourceEvent[], range: DateRange): RangeRow[] {
  const rows: RangeRow[] = [];
  let day = range.from;
  while (day <= range.to) {
    const today = events.filter((event) => occursOn(event, day));
    today.sort((a, b) => (a.start ?? '').localeCompare(b.start ?? '') || a.title.localeCompare(b.title));
    for (const event of today) rows.push({ ...event, day });
    day = addDays(day, 1);
  }
  return rows;
}

function icsEscape(value: string): string {
  return value.replace(/[\\,;]/g, (char) => '\\' + char).replace(/\n/g, '\\n');
}

function stamp(day: string, hhmm: string): string {
  return day.replace(/-/g, '') + 'T' + hhmm.replace(':', '') + '00';
}

function fromMin(n: number): string {
  return `${String(Math.floor(n / 60) % 24).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
}

function toMin(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

export function timeLabel(start: string | null, durationMin: number): string {
  if (!start) return 'Journée';
  return `${start}–${fromMin(Math.min(toMin(start) + durationMin, 24 * 60 - 1))}`;
}

/** Un VEVENT par occurrence de la période. */
export function toRangeICS(rows: RangeRow[]): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Familycal//FR', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Organisation de la garde'];
  for (const row of rows) {
    lines.push('BEGIN:VEVENT', `UID:${row.id}-${row.day}@famcal.local`, `DTSTAMP:${new Date(row.updatedAt).toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`);
    if (row.start) {
      lines.push(`DTSTART:${stamp(row.day, row.start)}`, `DTEND:${stamp(row.day, fromMin(Math.min(toMin(row.start) + row.durationMin, 23 * 60 + 59)))}`);
    } else {
      lines.push(`DTSTART;VALUE=DATE:${row.day.replace(/-/g, '')}`, `DTEND;VALUE=DATE:${addDays(row.day, 1).replace(/-/g, '')}`);
    }
    lines.push(`SUMMARY:${icsEscape(row.title)}`);
    const description = [row.who ? `Avec : ${row.who}` : '', row.place ? `Lieu : ${row.place}` : ''].filter(Boolean).join('\n');
    if (description) lines.push(`DESCRIPTION:${icsEscape(description)}`);
    if (row.place) lines.push(`LOCATION:${icsEscape(row.place)}`);
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

const WIN: Record<string, string> = {
  'é': '\\351',
  'è': '\\350',
  'ê': '\\352',
  'ë': '\\353',
  'à': '\\340',
  'â': '\\342',
  'ù': '\\371',
  'û': '\\373',
  'ô': '\\364',
  'î': '\\356',
  'ï': '\\357',
  'ç': '\\347',
  É: '\\311',
  È: '\\310',
  À: '\\300',
  Ç: '\\307',
  '’': "'",
  '–': '-',
  '—': '-',
};

function pdfEscape(value: string): string {
  let out = '';
  for (const char of value) {
    if (char === '(' || char === ')' || char === '\\') out += '\\' + char;
    else if (WIN[char]) out += WIN[char];
    else if (char.charCodeAt(0) < 128) out += char;
    else out += '?';
  }
  return out;
}

function pageStream(lines: string[]): string {
  const commands = ['BT', '/F1 11 Tf', '14 TL', '48 800 Td'];
  lines.forEach((line, index) => {
    const text = `(${pdfEscape(line.slice(0, 95))}) Tj`;
    commands.push(index === 0 ? text : `T*\n${text}`);
  });
  commands.push('ET');
  return commands.join('\n');
}

export function buildPdf(pages: string[][]): string {
  const fontId = 3;
  let next = 4;
  const pageObjs = pages.map((lines) => {
    const pageId = next++;
    const contentId = next++;
    return { pageId, contentId, stream: pageStream(lines.length ? lines : [' ']) };
  });
  const kids = pageObjs.map((page) => `${page.pageId} 0 R`).join(' ');
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    `2 0 obj\n<< /Type /Pages /Count ${pageObjs.length} /Kids [${kids}] >>\nendobj\n`,
    `3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n`,
  ];
  for (const page of pageObjs) {
    objects.push(`${page.pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${page.contentId} 0 R /Resources << /Font << /F1 ${fontId} 0 R >> >> >>\nendobj\n`);
    objects.push(`${page.contentId} 0 obj\n<< /Length ${page.stream.length} >>\nstream\n${page.stream}\nendstream\nendobj\n`);
  }
  let file = '%PDF-1.4\n';
  const offsets = [0];
  for (const object of objects) {
    offsets.push(file.length);
    file += object;
  }
  const startxref = file.length;
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let index = 1; index <= objects.length; index += 1) xref += `${String(offsets[index]).padStart(10, '0')} 00000 n \n`;
  file += xref;
  file += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${startxref}\n%%EOF\n`;
  return file;
}

function dayHeading(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const date = new Date(y, (m ?? 1) - 1, d ?? 1);
  return `${DAYS_FR[date.getDay()]} ${fmtDate(day)}`;
}

export function toRangePdf(familyName: string, range: DateRange, rows: RangeRow[]): string {
  const lines = ['Organisation de la garde', familyName, `Du ${fmtDate(range.from)} au ${fmtDate(range.to)}`, 'Un événement privé reste indiqué Occupé.', ''];
  let day = range.from;
  while (day <= range.to) {
    lines.push(dayHeading(day));
    const today = rows.filter((row) => row.day === day);
    if (today.length === 0) lines.push('Rien ce jour-là.');
    for (const row of today) {
      lines.push(`${timeLabel(row.start, row.durationMin)}  ${row.title}`);
      if (row.who) lines.push(`  ${row.who}`);
      if (row.place) lines.push(`  ${row.place}`);
    }
    lines.push('');
    day = addDays(day, 1);
  }
  const pages: string[][] = [];
  for (let index = 0; index < lines.length; index += 46) pages.push(lines.slice(index, index + 46));
  return buildPdf(pages);
}
