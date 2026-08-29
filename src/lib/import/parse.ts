/**
 * Turning a file into rows of strings. Everything downstream is format-agnostic.
 *
 * CSV is handled by PapaParse -- quoted commas, embedded newlines and BOMs are
 * exactly the cases a hand-rolled split() gets wrong, and this is the user's
 * real historical data.
 *
 * XLSX is deliberately NOT supported. The only build of SheetJS published to
 * npm is pinned at a version carrying a known prototype-pollution advisory
 * (patched only on the vendor's own CDN), which is not a dependency worth
 * adding to an app that holds a business's books. Excel and Google Sheets both
 * export CSV in two clicks, and the screen says so.
 */
import Papa from 'papaparse'
import type { FieldKey, FieldSpec, RawRow } from './types'

export interface ParsedFile {
  headers: string[]
  rows: RawRow[]
  sheetName?: string
}

export class UnsupportedFileError extends Error {
  constructor() {
    super(
      'Only .csv files can be imported. In Excel or Google Sheets choose ' +
        'File → Save as / Download → CSV, then pick that file.',
    )
  }
}

export async function parseFile(file: File): Promise<ParsedFile> {
  if (!/\.csv$/i.test(file.name)) throw new UnsupportedFileError()
  return parseCsv(file)
}

function parseCsv(file: File): Promise<ParsedFile> {
  return new Promise((resolve, reject) => {
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: 'greedy',
      transformHeader: (h) => h.trim(),
      complete: (res) => {
        const headers = (res.meta.fields ?? []).filter(Boolean)
        const first = headers[0]
        resolve({
          headers,
          rows: res.data
            .map((cells, i) => ({
              // +2: one for the header row, one because spreadsheets are 1-based.
              rowNumber: i + 2,
              cells: normalizeCells(cells),
            }))
            // The downloadable template carries "# ..." guidance lines. Skipping
            // them here means a user can fill the template in place and import
            // it without first deleting the notes.
            .filter((r) => !String(r.cells[first] ?? '').startsWith('#')),
        })
      },
      error: (err: Error) => reject(err),
    })
  })
}

function normalizeCells(cells: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(cells)) {
    out[k.trim()] = String(v ?? '').trim()
  }
  return out
}

/**
 * Guesses a mapping from the sheet's headers. Case, spaces, underscores and
 * hyphens are all ignored, so "PURCH RATE" and "purch_rate" both land on cost.
 */
export function autoMap(
  headers: string[],
  fields: FieldSpec[],
): Record<string, FieldKey> {
  const mapping: Record<string, FieldKey> = {}
  const taken = new Set<FieldKey>()

  for (const header of headers) {
    const norm = header.toLowerCase().replace(/[\s_-]+/g, ' ').trim()
    const match = fields.find(
      (f) =>
        f.key !== 'skip' &&
        !taken.has(f.key) &&
        (f.aliases.includes(norm) || f.aliases.some((a) => norm === a.replace(/[\s_-]+/g, ' '))),
    )
    if (match) {
      mapping[header] = match.key
      taken.add(match.key)
    } else {
      mapping[header] = 'skip'
    }
  }
  return mapping
}

export function matchedCount(mapping: Record<string, FieldKey>): number {
  return Object.values(mapping).filter((v) => v !== 'skip').length
}

/** Reads one logical field from a row, given the header→field mapping. */
export function cell(
  row: RawRow,
  mapping: Record<string, FieldKey>,
  field: FieldKey,
): string {
  for (const [header, key] of Object.entries(mapping)) {
    if (key === field) return row.cells[header] ?? ''
  }
  return ''
}
