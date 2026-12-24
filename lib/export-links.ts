import writeXlsxFile, { type Row } from 'write-excel-file/browser';
import {
  formatPersianDateTime,
  formatShortUrl,
  type ShortLink,
} from './link-utils';

/**
 * Neutralizes spreadsheet formula injection (CWE-1236) when exporting untrusted text to CSV/Excel.
 */
function sanitizeFormulaCell(value: string): string {
  if (!value) return '';
  const first = value[0];
  if (first === '=' || first === '+' || first === '-' || first === '@' || first === '\t' || first === '\r') {
    return `'${value}`;
  }
  return value;
}

function escapeCsvCell(raw: string): string {
  const safe = sanitizeFormulaCell(raw);
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function buildExportRows(links: ShortLink[]) {
  return links.map((link, index) => ({
    rowNum: index + 1,
    title: link.title || '',
    shortUrl: formatShortUrl(link.slug),
    slug: link.slug,
    originalUrl: link.finalUrl || link.originalUrl,
    protected: link.isPasswordProtected ? 'بله' : 'خیر',
    expiresAt: link.expiresAt ? formatPersianDateTime(link.expiresAt) : 'دائمی',
    utmSource: link.utmSource || '',
    utmMedium: link.utmMedium || '',
    utmCampaign: link.utmCampaign || '',
    utmContent: link.utmContent || '',
  }));
}

function buildFileTimestamp(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}-${pad(now.getMinutes())}`;
}

export function downloadLinksCsv(links: ShortLink[], fileBaseName = 'q4r-links'): void {
  const headers = [
    'ردیف',
    'عنوان',
    'لینک کوتاه',
    'شناسه',
    'لینک مقصد',
    'دارای رمز',
    'تاریخ انقضا',
    'utm_source',
    'utm_medium',
    'utm_campaign',
    'utm_content',
  ];

  const dataRows = buildExportRows(links);
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...dataRows.map((row) =>
      [
        String(row.rowNum),
        row.title,
        row.shortUrl,
        row.slug,
        row.originalUrl,
        row.protected,
        row.expiresAt,
        row.utmSource,
        row.utmMedium,
        row.utmCampaign,
        row.utmContent,
      ]
        .map(escapeCsvCell)
        .join(',')
    ),
  ];

  // UTF-8 BOM ensures Microsoft Excel displays Persian text properly
  const csvContent = `\uFEFF${lines.join('\r\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${fileBaseName}_${buildFileTimestamp()}.csv`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadLinksExcel(
  links: ShortLink[],
  fileBaseName = 'q4r-links'
): Promise<void> {
  const headerStyle = {
    fontWeight: 'bold' as const,
    backgroundColor: '#1e293b',
    color: '#ffffff',
    align: 'center' as const,
    alignVertical: 'center' as const,
  };

  const headerRow: Row = [
    { value: 'ردیف', type: String, ...headerStyle },
    { value: 'عنوان', type: String, ...headerStyle },
    { value: 'لینک کوتاه', type: String, ...headerStyle },
    { value: 'شناسه', type: String, ...headerStyle },
    { value: 'لینک مقصد', type: String, ...headerStyle },
    { value: 'دارای رمز', type: String, ...headerStyle },
    { value: 'تاریخ انقضا', type: String, ...headerStyle },
    { value: 'utm_source', type: String, ...headerStyle },
    { value: 'utm_medium', type: String, ...headerStyle },
    { value: 'utm_campaign', type: String, ...headerStyle },
    { value: 'utm_content', type: String, ...headerStyle },
  ];

  const dataRows: Row[] = buildExportRows(links).map((row) => [
    { value: row.rowNum, type: Number, align: 'center' },
    { value: sanitizeFormulaCell(row.title), type: String },
    { value: row.shortUrl, type: String },
    { value: row.slug, type: String },
    { value: sanitizeFormulaCell(row.originalUrl), type: String },
    { value: row.protected, type: String, align: 'center' },
    { value: row.expiresAt, type: String, align: 'center' },
    { value: sanitizeFormulaCell(row.utmSource), type: String },
    { value: sanitizeFormulaCell(row.utmMedium), type: String },
    { value: sanitizeFormulaCell(row.utmCampaign), type: String },
    { value: sanitizeFormulaCell(row.utmContent), type: String },
  ]);

  await writeXlsxFile([headerRow, ...dataRows], {
    sheet: 'لینک‌های کوتاه',
    rightToLeft: true,
    columns: [
      { width: 8 },
      { width: 24 },
      { width: 28 },
      { width: 16 },
      { width: 42 },
      { width: 12 },
      { width: 22 },
      { width: 16 },
      { width: 16 },
      { width: 18 },
      { width: 16 },
    ],
  }).toFile(`${fileBaseName}_${buildFileTimestamp()}.xlsx`);
}
