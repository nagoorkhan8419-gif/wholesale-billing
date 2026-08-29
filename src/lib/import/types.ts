/**
 * One import pipeline, reused by every entity.
 *
 * file → parse → map columns → validate every row → dry-run preview → commit.
 * Nothing is written until the last tap, and every stage is re-runnable: a
 * second import of the same sheet UPDATES rather than duplicating, because each
 * entity declares a natural key.
 */
import type { Paise } from '../../data/schema'

export type EntityKind = 'products' | 'parties' | 'bills'

export interface RawRow {
  /** 1-based, matching what the user sees in their spreadsheet. */
  rowNumber: number
  cells: Record<string, string>
}

export type FieldKey =
  | 'skip'
  | 'product'
  | 'sku'
  | 'color'
  | 'size'
  | 'qty'
  | 'cost'
  | 'rate'
  | 'hsn'
  | 'gstPct'
  | 'name'
  | 'phone'
  | 'address'
  | 'gstin'
  | 'openingBalance'
  | 'partyType'

export interface FieldSpec {
  key: FieldKey
  label: string
  /** Header names that should auto-match this field, lowercased. */
  aliases: string[]
  required?: boolean
}

export type IssueLevel = 'error' | 'warn'

export interface RowIssue {
  rowNumber: number
  level: IssueLevel
  /** Groups identical problems so 62 bad rows read as one line, not 62. */
  kind: string
  message: string
  field?: FieldKey
  value?: string
}

export interface ParsedProductRow {
  rowNumber: number
  product: string
  sku: string
  color: string
  size: string
  qty: number
  cost: Paise
  rate: Paise
  hsn: string
  gstPct: number
}

export interface ParsedPartyRow {
  rowNumber: number
  name: string
  phone: string
  address: string
  gstin: string
  openingBalance: Paise
  partyType: 'customer' | 'supplier' | 'both'
}

export interface ValidationResult<T> {
  rows: T[]
  issues: RowIssue[]
  /** Rows that will be skipped entirely. */
  skipped: number[]
}

export interface ImportPlan {
  newProducts: string[]
  newColors: number
  newSizes: number
  stockRows: number
  openingPieces: number
  openingValue: Paise
  newParties: string[]
  updatedParties: string[]
  sample: { label: string; qty?: number; amount?: Paise }[]
}

export const PRODUCT_FIELDS: FieldSpec[] = [
  { key: 'product', label: 'Product', aliases: ['product', 'item name', 'item', 'name', 'style', 'description'], required: true },
  { key: 'sku', label: 'SKU', aliases: ['sku', 'code', 'item code', 'style code'] },
  { key: 'color', label: 'Colour', aliases: ['colour', 'color', 'clr', 'shade'], required: true },
  { key: 'size', label: 'Size', aliases: ['size', 'sz', 'sizes'], required: true },
  { key: 'qty', label: 'Quantity', aliases: ['qty', 'quantity', 'pcs', 'pieces', 'stock', 'qty-pcs'], required: true },
  { key: 'cost', label: 'Cost', aliases: ['cost', 'purchase rate', 'purch rate', 'buy', 'purchase price'] },
  { key: 'rate', label: 'Rate', aliases: ['rate', 'sale rate', 'mrp', 'price', 'selling price'] },
  { key: 'hsn', label: 'HSN', aliases: ['hsn', 'hsn code', 'sac'] },
  { key: 'gstPct', label: 'GST %', aliases: ['gst', 'gst%', 'gst pct', 'tax'] },
  { key: 'skip', label: 'Skip', aliases: [] },
]

export const PARTY_FIELDS: FieldSpec[] = [
  { key: 'name', label: 'Name', aliases: ['name', 'party', 'customer', 'supplier', 'party name'], required: true },
  { key: 'phone', label: 'Phone', aliases: ['phone', 'mobile', 'contact', 'phone no'] },
  { key: 'address', label: 'Address', aliases: ['address', 'city', 'place', 'location'] },
  { key: 'gstin', label: 'GSTIN', aliases: ['gstin', 'gst no', 'gst number'] },
  { key: 'openingBalance', label: 'Opening balance', aliases: ['balance', 'opening', 'outstanding', 'due', 'pending'] },
  { key: 'partyType', label: 'Type', aliases: ['type', 'party type', 'category'] },
  { key: 'skip', label: 'Skip', aliases: [] },
]
