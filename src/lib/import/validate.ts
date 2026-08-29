/**
 * Row validation. Every problem is reported with its spreadsheet row number and
 * grouped by kind, so 62 bad rows read as one line the user can act on rather
 * than 62 they will scroll past.
 *
 * Nothing here writes. Validation runs on the whole file before the user is
 * asked to confirm anything.
 */
import { isNumeric, toPaise } from '../money'
import { slugSegment } from '../variants'
import { cell } from './parse'
import type {
  FieldKey,
  ParsedPartyRow,
  ParsedProductRow,
  RawRow,
  RowIssue,
  ValidationResult,
} from './types'

/** Collapses "Ramesh Textile", "RAMESH TEXTILES" and "Ramesh  Textiles". */
export function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/s$/, '')
}

export function normalizePhoneDigits(phone: string): string {
  const digits = phone.replace(/\D/g, '')
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2)
  return digits
}

export function validateProducts(
  rows: RawRow[],
  mapping: Record<string, FieldKey>,
  known: { sizesByProduct: Map<string, string[]> },
): ValidationResult<ParsedProductRow> {
  const issues: RowIssue[] = []
  const skipped: number[] = []
  const parsed: ParsedProductRow[] = []
  const seenCombo = new Map<string, number[]>()

  for (const row of rows) {
    const product = cell(row, mapping, 'product')
    const color = cell(row, mapping, 'color')
    const size = cell(row, mapping, 'size')
    const qtyRaw = cell(row, mapping, 'qty')
    const costRaw = cell(row, mapping, 'cost')
    const rateRaw = cell(row, mapping, 'rate')

    if (!product) {
      issues.push({
        rowNumber: row.rowNumber,
        level: 'error',
        kind: 'product name blank',
        message: 'Product name is blank, row is otherwise filled',
      })
      skipped.push(row.rowNumber)
      continue
    }

    if (!color) {
      issues.push({
        rowNumber: row.rowNumber,
        level: 'error',
        kind: 'colour blank',
        message: `Colour cell empty for ${product}`,
        field: 'color',
      })
      skipped.push(row.rowNumber)
      continue
    }

    if (!size) {
      issues.push({
        rowNumber: row.rowNumber,
        level: 'error',
        kind: 'size blank',
        message: `Size cell empty for ${product}`,
        field: 'size',
      })
      skipped.push(row.rowNumber)
      continue
    }

    // The design's case: a size that is not in this product's list yet.
    const knownSizes = known.sizesByProduct.get(normalizeName(product))
    if (knownSizes && !knownSizes.some((s) => slugSegment(s) === slugSegment(size))) {
      issues.push({
        rowNumber: row.rowNumber,
        level: 'warn',
        kind: 'unknown size',
        message: `Size "${size}" is not in ${product}'s size list`,
        field: 'size',
        value: size,
      })
    }

    if (!isNumeric(qtyRaw)) {
      issues.push({
        rowNumber: row.rowNumber,
        level: 'error',
        kind: 'bad number',
        message: `Qty "${qtyRaw}" is not a number`,
        field: 'qty',
        value: qtyRaw,
      })
      skipped.push(row.rowNumber)
      continue
    }

    const qty = Number(qtyRaw.replace(/[,\s]/g, ''))
    if (qty < 0) {
      issues.push({
        rowNumber: row.rowNumber,
        level: 'warn',
        kind: 'negative stock',
        message: `Opening stock of ${qty} is negative`,
        field: 'qty',
        value: qtyRaw,
      })
    }

    const cost = toPaise(costRaw)
    const rate = toPaise(rateRaw)

    if (!rateRaw) {
      issues.push({
        rowNumber: row.rowNumber,
        level: 'warn',
        kind: 'rate blank',
        message: 'Rate blank — will inherit the product default',
        field: 'rate',
      })
    }

    if (cost > 0 && rate > 0 && cost > rate) {
      issues.push({
        rowNumber: row.rowNumber,
        level: 'warn',
        kind: 'cost above rate',
        message: `Cost ${costRaw} is higher than rate ${rateRaw}`,
        field: 'cost',
      })
    }

    const comboKey = `${normalizeName(product)}|${slugSegment(color)}|${slugSegment(size)}`
    seenCombo.set(comboKey, [...(seenCombo.get(comboKey) ?? []), row.rowNumber])

    parsed.push({
      rowNumber: row.rowNumber,
      product: product.trim(),
      sku: cell(row, mapping, 'sku').trim(),
      color: color.trim(),
      size: size.trim(),
      qty,
      cost,
      rate,
      hsn: cell(row, mapping, 'hsn').trim(),
      gstPct: Number(cell(row, mapping, 'gstPct')) || 0,
    })
  }

  // The same combination more than once: the user has to say which wins.
  for (const [key, rowNumbers] of seenCombo) {
    if (rowNumbers.length > 1) {
      const [, color, size] = key.split('|')
      issues.push({
        rowNumber: rowNumbers[0],
        level: 'warn',
        kind: 'duplicate combination',
        message: `Same product + ${color} + ${size} appears ${rowNumbers.length} times (rows ${rowNumbers.join(', ')}) — quantities will be added together`,
      })
    }
  }

  return { rows: parsed, issues, skipped }
}

export function validateParties(
  rows: RawRow[],
  mapping: Record<string, FieldKey>,
  defaultType: 'customer' | 'supplier',
): ValidationResult<ParsedPartyRow> {
  const issues: RowIssue[] = []
  const skipped: number[] = []
  const parsed: ParsedPartyRow[] = []
  const byNormalized = new Map<string, { rowNumber: number; name: string }[]>()

  for (const row of rows) {
    const name = cell(row, mapping, 'name')
    if (!name) {
      issues.push({
        rowNumber: row.rowNumber,
        level: 'error',
        kind: 'name blank',
        message: 'Party name is blank',
      })
      skipped.push(row.rowNumber)
      continue
    }

    const phoneRaw = cell(row, mapping, 'phone')
    const phone = normalizePhoneDigits(phoneRaw)
    if (phoneRaw && phone.length !== 10) {
      issues.push({
        rowNumber: row.rowNumber,
        level: 'warn',
        kind: 'odd phone number',
        message: `"${phoneRaw}" is not a 10-digit number`,
        field: 'phone',
        value: phoneRaw,
      })
    }

    const balanceRaw = cell(row, mapping, 'openingBalance')
    if (balanceRaw && !isNumeric(balanceRaw)) {
      issues.push({
        rowNumber: row.rowNumber,
        level: 'error',
        kind: 'bad number',
        message: `Balance "${balanceRaw}" is not a number`,
        field: 'openingBalance',
        value: balanceRaw,
      })
      skipped.push(row.rowNumber)
      continue
    }

    const typeRaw = cell(row, mapping, 'partyType').toLowerCase()
    const partyType: ParsedPartyRow['partyType'] = typeRaw.startsWith('sup')
      ? 'supplier'
      : typeRaw.startsWith('cus')
        ? 'customer'
        : typeRaw.startsWith('both')
          ? 'both'
          : defaultType

    const norm = normalizeName(name)
    byNormalized.set(norm, [...(byNormalized.get(norm) ?? []), { rowNumber: row.rowNumber, name }])

    parsed.push({
      rowNumber: row.rowNumber,
      name: name.trim(),
      phone,
      address: cell(row, mapping, 'address').trim(),
      gstin: cell(row, mapping, 'gstin').trim().toUpperCase(),
      openingBalance: toPaise(balanceRaw),
      partyType,
    })
  }

  for (const [, entries] of byNormalized) {
    if (entries.length > 1) {
      const spellings = [...new Set(entries.map((e) => e.name))]
      if (spellings.length > 1) {
        issues.push({
          rowNumber: entries[0].rowNumber,
          level: 'warn',
          kind: 'possible duplicate name',
          message: `${spellings.map((s) => `"${s}"`).join(', ')} look like the same party (rows ${entries.map((e) => e.rowNumber).join(', ')})`,
        })
      }
    }
  }

  return { rows: parsed, issues, skipped }
}

export interface IssueGroup {
  kind: string
  level: 'error' | 'warn'
  count: number
  rowNumbers: number[]
  sample: RowIssue
}

/** Groups issues so the report is readable at a glance. */
export function groupIssues(issues: RowIssue[]): IssueGroup[] {
  const groups = new Map<string, IssueGroup>()
  for (const issue of issues) {
    const g = groups.get(issue.kind)
    if (g) {
      g.count++
      g.rowNumbers.push(issue.rowNumber)
    } else {
      groups.set(issue.kind, {
        kind: issue.kind,
        level: issue.level,
        count: 1,
        rowNumbers: [issue.rowNumber],
        sample: issue,
      })
    }
  }
  return [...groups.values()].sort(
    (a, b) => (a.level === b.level ? b.count - a.count : a.level === 'error' ? -1 : 1),
  )
}

/** The downloadable error sheet -- the rows that need a human. */
export function issuesToCsv(issues: RowIssue[]): string {
  const rows = [['row', 'level', 'problem', 'field', 'value']]
  for (const i of issues) {
    rows.push([String(i.rowNumber), i.level, i.message, i.field ?? '', i.value ?? ''])
  }
  return rows
    .map((r) => r.map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(','))
    .join('\n')
}
