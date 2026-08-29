/**
 * Canonical entity types. Everything else depends on this file.
 *
 * Four rules hold the sync and permission design together:
 *
 *  1. Ids are client-generated ULIDs, so two offline devices never collide.
 *  2. Counter fields are written ONLY via increment() transforms. Increments are
 *     commutative, so concurrent offline writes both apply on replay; an
 *     assignment would silently erase the other device's change.
 *  3. Append-only ledgers -- stockMovements, ledgerEntries, accountTxns -- are
 *     the source of truth. Counters are caches, rebuildable from the ledgers.
 *  4. Anything a manager must not see lives in its OWN collection, because
 *     Firestore rules gate whole documents, not fields.
 */

import type { Timestamp } from 'firebase/firestore'

export const SCHEMA_VERSION = 2

export const COL = {
  config: 'config',
  users: 'users',
  items: 'items',
  /** Purchase cost, split out so a manager can write but never read margins. */
  itemCosts: 'itemCosts',
  parties: 'parties',
  /** Split from parties so rules can expose customer dues but hide supplier dues. */
  partyBalances: 'partyBalances',
  saleInvoices: 'saleInvoices',
  /** Cost of goods snapshot per invoice. Manager creates, only admin reads. */
  saleCogs: 'saleCogs',
  purchaseBills: 'purchaseBills',
  stockMovements: 'stockMovements',
  ledgerEntries: 'ledgerEntries',
  accounts: 'accounts',
  accountBalances: 'accountBalances',
  accountTxns: 'accountTxns',
  expenses: 'expenses',
  rollups: 'rollups',
} as const

/** Written only through increment(). Never assigned outside a recount. */
export const COUNTER_FIELDS = [
  'stock.*',
  'stockOnHand',
  'balance',
  'salesTotal',
  'salesTaxable',
  'cogsTotal',
  'purchaseTotal',
  'expensesTotal',
  'invoiceCount',
  'paymentsIn',
  'paymentsOut',
] as const

/** Money is an integer count of minor units (paise) -- never a float. */
export type Paise = number

export type Role = 'admin' | 'manager'
export type DocStatus = 'open' | 'settled' | 'void'
export type TaxMode = 'cgst_sgst' | 'igst' | 'none'
export type PartyType = 'customer' | 'supplier' | 'both'
export type AccountKind = 'cash' | 'bank' | 'upi' | 'other'

/**
 * The three line-entry designs, all built.
 *  pad       -- size row lives inside the keypad, digits auto-advance (shipped default)
 *  grid      -- tap a size cell, then type the quantity
 *  shorthand -- type "s2 m2 l2 xl2 @450" as one string
 */
export type LineEntryMode = 'pad' | 'grid' | 'shorthand'

/** block refuses the line, warn allows it with a confirmation, allow is silent. */
export type OversellPolicy = 'block' | 'warn' | 'allow'

export type ThemeChoice = 'light' | 'dark' | 'auto'

export interface BaseDoc {
  id: string
  schemaVersion: number
  createdAt: number
  createdBy: string
  updatedAt: number
  /** Server clock, authoritative for audit. Null in cache until the write syncs. */
  serverAt: Timestamp | null
  deleted: boolean
}

export interface OrgConfig {
  name: string
  legalName: string
  address: string
  phone: string
  email: string
  logoUrl: string
  gstEnabled: boolean
  gstin: string
  stateCode: string
  /**
   * The rate a NEW product starts at. Each product keeps its own rate, and each
   * saved bill keeps the rate and tax split it was created with -- so changing
   * this, or switching GST on or off, never rewrites a bill already issued.
   */
  defaultGstRatePct: number
  currency: string
  currencySymbol: string
  locale: string
  invoiceTitle: string
  invoiceTerms: string
  roundOff: boolean
  pricesIncludeTax: boolean

  /*
   * Options, not decisions. Where the design offered more than one reasonable
   * behaviour, all of them are built and the choice lives here.
   */
  /** The shop's default language. Each device may override it. */
  lang: 'en' | 'ta' | 'ta-latn'
  /** Which of the three line-entry designs the billing screen opens in. */
  lineEntryMode: LineEntryMode
  /** What happens when a line exceeds available stock. */
  oversellPolicy: OversellPolicy
  /**
   * Whether a digit jumps to the next size on the pad.
   * Off by default: it makes two-digit quantities impossible to type.
   */
  padAutoAdvance: boolean
  /** How far back a manager may read sale bills. 0 = only their own, -1 = all. */
  managerHistoryDays: number
  /** Whether a purchase-attached expense is a period cost or loaded into item cost. */
  purchaseExpenseTreatment: 'period' | 'landed'
  /** 4 is faster at the counter, 6 is meaningfully harder to shoulder-surf. */
  pinLength: 4 | 6
  /**
   * Owners sign in with a full password rather than a numeric PIN.
   *
   * An owner account can read every number in the business and create other
   * users, so a 6-digit PIN -- 10^6 guesses, shoulder-surfable at a counter --
   * is the wrong control for it. Managers keep the PIN, because they type it
   * dozens of times a day in front of customers and hold far less.
   */
  adminUsesPassword: boolean
  /** Minimum length for an owner password. */
  adminPasswordMinLength: number
  /**
   * Whether a manager may READ item costs.
   *
   * A real trade-off, so it is a setting rather than a guess. Managers enter
   * purchase bills, and typing a cost means knowing it -- so sealing reads buys
   * little. It costs something real: the COGS snapshot is computed client-side
   * at billing time, so a manager who cannot read cost records a sale with no
   * margin, and month profit under-reports until an admin runs Rebuild rollups.
   * Default true: accurate profit beats a seal the workflow already leaks.
   */
  managerCanReadCosts: boolean
  /** Forces the printed layout; 'auto' follows gstEnabled. */
  invoiceTemplate: 'auto' | 'gst' | 'plain'
  /** The pending lists' default order. */
  pendingSortBy: 'age' | 'amount'
  /** Optional dashboard cards the owner can switch off. */
  dashboardCards: Record<string, boolean>
  /** Reusable axis presets, e.g. { "Letter": ["S","M","L"], "Waist": ["28","30"] } */
  sizePresets: Record<string, string[]>
  colorPresets: string[]
  minAppVersion: string
}

export interface User extends BaseDoc {
  uid: string
  displayName: string
  email: string
  role: Role
  active: boolean
  /** Per-user series prefix -- makes offline invoice numbering collision-free. */
  invoiceSeriesPrefix: string
  nextInvoiceNo: number
  nextBillNo: number
}

/**
 * A product, holding its entire colour x size stock matrix in one map field.
 *
 * `stock` is keyed by variant slug ("navy_blue__xl") and is increment()-only.
 * The append-only stockMovements ledger remains the truth; this map is the
 * O(1)-read cache that makes the catalog usable offline and instantly filterable.
 */
export interface Item extends BaseDoc {
  sku: string
  name: string
  unit: string
  barcode: string
  hsnSac: string
  gstRatePct: number
  priceInclusive: boolean
  /** Display labels, in the order the user wants them shown. */
  colors: string[]
  sizes: string[]
  /** Which preset the sizes came from, so "add another like this" can autofill. */
  sizePresetName: string
  salePrice: Paise
  /** Sparse overrides: "black__xl" | "black" | "__xl". Most specific wins. */
  priceOverrides: Record<string, Paise>
  /** variantKey -> quantity on hand. increment() only. */
  stock: Record<string, number>
  /** Sum of the stock map, maintained alongside it for cheap list rendering. */
  stockOnHand: number
  reorderLevel: number
}

/** Purchase cost, in its own collection so managers can write but not read it. */
export interface ItemCost extends BaseDoc {
  itemId: string
  purchasePrice: Paise
  priceOverrides: Record<string, Paise>
  lastPurchasePrice: Paise
}

/** Master data only. The balance lives in PartyBalance so rules can split it. */
export interface Party extends BaseDoc {
  type: PartyType
  name: string
  phone: string
  email: string
  gstin: string
  stateCode: string
  billingAddress: string
  notes: string
}

/**
 * Split from the party document purely for access control: a manager may read
 * what a CUSTOMER owes (they collect it) but not what we owe a SUPPLIER.
 * `partyType` is denormalized here so the rule -- and the query -- can filter on it.
 */
export interface PartyBalance {
  id: string
  partyId: string
  partyType: PartyType
  /** Positive means the party owes us. increment() only. */
  balance: Paise
  updatedAt: number
}

/** One size within a billed line group. Ordered, so it prints as typed. */
export interface LineSize {
  slug: string
  label: string
  qty: number
}

/**
 * One typed line: a product in ONE colour, carrying quantities across several
 * sizes at a shared rate.
 *
 * This is the shape the user asked for -- "black s-2 m-2 l-2 xl-2 as a single
 * item" -- and it is what prints on the invoice. Stock still moves per
 * combination, because `sizes` fans out into the movement's variantQtys.
 * Identity fields are denormalized so a historical invoice never changes when
 * the product is later renamed or repriced.
 */
export interface LineGroup {
  itemId: string
  itemName: string
  sku: string
  unit: string
  hsnSac: string
  colorSlug: string
  colorLabel: string
  sizes: LineSize[]
  totalQty: number
  rate: Paise
  gstRatePct: number
  priceInclusive: boolean
  taxableAmount: Paise
  taxAmount: Paise
  lineTotal: Paise
}

interface TradeDoc extends BaseDoc {
  partyId: string
  partyName: string
  partyGstin: string
  date: number
  lines: LineGroup[]
  taxMode: TaxMode
  subTotal: Paise
  cgst: Paise
  sgst: Paise
  igst: Paise
  roundOff: Paise
  grandTotal: Paise
  amountPaid: Paise
  status: DocStatus
  notes: string
  /** "2026-08" -- lets a month rollup be rebuilt without date arithmetic. */
  monthKey: string
}

export interface SaleInvoice extends TradeDoc {
  /** e.g. "A-0042" -- the prefix is the creating user's own series. */
  invoiceNo: string
  placeOfSupplyState: string
}

export interface PurchaseBill extends TradeDoc {
  billNo: string
  /** The number printed on the supplier's own bill. */
  supplierBillNo: string
}

/** Cost snapshot written at billing time. Manager creates it, only admin reads it. */
export interface SaleCogs {
  id: string
  invoiceId: string
  monthKey: string
  date: number
  cogsTotal: Paise
  createdBy: string
  /** True when the biller could not read costs; an admin rebuild fills it in. */
  pending: boolean
}

export type MovementType =
  | 'purchase'
  | 'sale'
  | 'adjustment'
  | 'opening'
  | 'import'
  | 'void_reversal'

/**
 * Append-only. The source of truth for stock.
 *
 * One movement per billed LINE GROUP rather than per combination: it keeps the
 * ledger readable, keeps document count down, and keeps index write
 * amplification low. The per-combination detail lives in variantQtys.
 */
export interface StockMovement extends BaseDoc {
  itemId: string
  /** variantKey -> signed qty. Positive is inward, negative is outward. */
  variantQtys: Record<string, number>
  /** Sum of variantQtys, for list rendering without walking the map. */
  totalQty: number
  type: MovementType
  refType: 'saleInvoice' | 'purchaseBill' | 'manual' | 'import'
  refId: string
  note: string
}

export type LedgerType =
  | 'invoice'
  | 'bill'
  | 'payment_in'
  | 'payment_out'
  | 'adjustment'

/** Append-only party ledger. Truth for outstanding balances. */
export interface LedgerEntry extends BaseDoc {
  partyId: string
  /** Denormalized so rules can hide supplier rows from a manager. */
  partyType: PartyType
  type: LedgerType
  /** Signed: positive increases what the party owes us. */
  amount: Paise
  date: number
  refType: 'saleInvoice' | 'purchaseBill' | 'manual' | 'import'
  refId: string
  mode: PaymentMode
  note: string
}

export type PaymentMode = 'cash' | 'upi' | 'bank' | 'cheque' | 'other' | ''

/**
 * A place money sits -- name and kind only.
 *
 * The balance deliberately lives in a separate document, for the same reason
 * party balances do: a manager must be able to PICK where a receipt lands, but
 * must not see how much is in the cash box. Rules gate whole documents, not
 * fields, so the split is the only way to allow one without the other.
 */
export interface Account extends BaseDoc {
  name: string
  kind: AccountKind
  isDefault: boolean
  active: boolean
}

/** Admin-only. increment() only; accountTxns are the truth. */
export interface AccountBalance {
  id: string
  accountId: string
  balance: Paise
  updatedAt: number
}

export type AccountTxnType =
  | 'receipt'
  | 'payment'
  | 'expense'
  | 'transfer'
  | 'opening'
  | 'adjustment'

/**
 * Append-only cash book. One signed row per account touched; a transfer writes
 * two rows sharing a refId. Full double-entry buys nothing at this scale --
 * every row already points at the document that caused it.
 */
export interface AccountTxn extends BaseDoc {
  accountId: string
  /** Signed: positive is money INTO the account. */
  amount: Paise
  type: AccountTxnType
  partyId: string
  refType: 'saleInvoice' | 'purchaseBill' | 'expense' | 'transfer' | 'manual' | 'import'
  refId: string
  date: number
  monthKey: string
  note: string
}

export type ExpenseScope = 'purchase' | 'monthly' | 'misc'

export interface Expense extends BaseDoc {
  scope: ExpenseScope
  category: string
  /** The user explicitly asked that every expense carry a note. */
  note: string
  amount: Paise
  accountId: string
  purchaseBillId: string
  date: number
  monthKey: string
}

/** id is "daily-2026-08-29". All money fields increment() only. */
export interface DailyRollup {
  id: string
  date: string
  salesTotal: Paise
  purchaseTotal: Paise
  paymentsIn: Paise
  paymentsOut: Paise
  invoiceCount: number
}

/**
 * id is "month-2026-08". Admin-only.
 *
 * Gross profit = salesTotal - cogsTotal. Net profit subtracts expensesTotal.
 * Both are shown, because purchase-level expenses are treated as period costs
 * rather than loaded into item cost -- so gross profit alone would flatter.
 */
export interface MonthlyRollup {
  id: string
  monthKey: string
  /** What customers were billed, including GST. Cash-flow figure. */
  salesTotal: Paise
  /**
   * Revenue EXCLUDING GST -- the taxable value of everything sold.
   *
   * Profit must be computed from this, never from salesTotal. GST is collected
   * on the government's behalf and remitted; counting it as earnings overstates
   * profit by the whole tax amount.
   */
  salesTaxable: Paise
  cogsTotal: Paise
  purchaseTotal: Paise
  expensesTotal: Paise
  paymentsIn: Paise
  paymentsOut: Paise
  invoiceCount: number
}
