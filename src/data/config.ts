/**
 * Runtime org config.
 *
 * brand.json holds build-time defaults; this document holds whatever an admin
 * can change without a redeploy (logo, GSTIN, invoice title). Reading it
 * costs one document, cached offline like everything else.
 */
import { doc, onSnapshot, setDoc } from 'firebase/firestore'
import { db } from '../lib/firebase'
import { brand } from '../lib/brand'
import { COL } from './schema'
import type { OrgConfig } from './schema'

export const ORG_DOC = 'org'

export function defaultOrgConfig(): OrgConfig {
  return {
    name: brand.name,
    legalName: brand.legalName || brand.name,
    address: '',
    phone: '',
    email: '',
    logoUrl: brand.logo,
    gstEnabled: brand.gst.enabled,
    gstin: brand.gst.gstin,
    stateCode: brand.gst.stateCode,
    defaultGstRatePct: brand.gst.defaultRatePct,
    currency: brand.currency,
    currencySymbol: brand.currencySymbol,
    locale: brand.locale,
    invoiceTitle: brand.invoice.title,
    invoiceTerms: brand.invoice.termsNote,
    roundOff: brand.invoice.roundOff,
    pricesIncludeTax: brand.gst.pricesIncludeTax,
    lang: 'en',
    lineEntryMode: 'pad',
    oversellPolicy: 'warn',
    padAutoAdvance: false,
    managerHistoryDays: 60,
    purchaseExpenseTreatment: 'period',
    pinLength: 6,
    adminUsesPassword: true,
    adminPasswordMinLength: 10,
    managerCanReadCosts: true,
    invoiceTemplate: 'auto',
    pendingSortBy: 'age',
    dashboardCards: {
      receivablePayable: true,
      cashAndProfit: true,
      lowStock: true,
      stockValue: true,
      deadStock: true,
      monthTable: true,
      collectionSpeed: true,
      concentrationRisk: true,
      cashNeededThisWeek: true,
    },
    sizePresets: brand.sizePresets,
    colorPresets: brand.colorPresets,
    minAppVersion: '0.0.0',
  }
}

export function watchOrgConfig(cb: (cfg: OrgConfig) => void) {
  return onSnapshot(doc(db, COL.config, ORG_DOC), (snap) => {
    // Fall back to brand defaults so a fresh project renders before setup.
    cb(snap.exists() ? { ...defaultOrgConfig(), ...snap.data() } as OrgConfig : defaultOrgConfig())
  })
}

export function saveOrgConfig(patch: Partial<OrgConfig>) {
  return setDoc(doc(db, COL.config, ORG_DOC), patch, { merge: true })
}
