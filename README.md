# StockBook

An offline-first stock, billing and collections app for wholesalers. Ships as a
PWA and as a sideloaded Android APK; upgrades are pushed from the backend, so
nobody ever reinstalls.

Built to run at **zero cost** for a shop of 3–4 users.

---

## Running it

```bash
npm install
npm run dev          # needs the emulator below for anything past the login screen
```

The Firestore emulator needs **Java 17+**. This Mac has it but does not default
to it, so point `JAVA_HOME` at it:

```bash
JAVA_HOME=$(/usr/libexec/java_home -v 17) npx firebase emulators:start --project stockbook-local --only auth,firestore
```

`.env.local` already points the app at the emulator (`VITE_USE_EMULATOR=1`).

```bash
npm test             # 45 unit tests: GST maths, money, variant engine
npm run typecheck
npm run build
```

## Going live

1. Create a Firebase project (free **Spark** plan — no card needed).
2. Enable **Authentication → Email/Password**. Phone sign-in is *not* used; see
   "Auth" below.
3. Put the web config into `brands/default/brand.json` under `firebase`, or set
   the `VITE_FB_*` env vars.
4. `npx firebase deploy --only firestore:rules,firestore:indexes,hosting`
5. Open the app, create the owner account — the first account to exist becomes
   the owner, and only an owner can create users after that.

The APK is a thin TWA wrapper built with Bubblewrap; it holds no app code, so
shipping an update is just re-running step 4.

---

## How it is put together

```
src/
  lib/        gst.ts money.ts variants.ts ids.ts firebase.ts brand.ts sync.ts prefs.ts
  lib/import/ parse.ts validate.ts commit.ts     the sheet-import pipeline
  data/       one module per collection; all Firestore access lives here
  features/   one folder per screen area
  components/ shared primitives, all built on design tokens
brands/       one folder per brand: colours, GST defaults, Firebase project
firestore.rules   the actual permission boundary
```

### The three rules that hold the data design together

1. **Ids are client-generated ULIDs.** Two phones billing offline can never
   collide, and no server round-trip is needed to start a bill.
2. **Counters move by `increment()`, never assignment.** Increments are
   commutative, so two offline devices selling the same shirt both apply their
   change on replay. An assignment would silently erase the other one.
3. **Append-only ledgers are the truth.** `stockMovements`, `ledgerEntries` and
   `accountTxns` are never edited. The fast counters on items, parties and
   accounts are caches, rebuildable from the ledgers at any time
   (Settings → Recount).

### Variants

A product holds its whole colour × size matrix in one map field
(`stock.navy_blue__xl`), addressed with `FieldPath` segments so no colour name
can produce a path that needs escaping. ~200 product documents instead of
~9,600 variant documents, and the catalog fits in memory — which is what makes
the billing screen fast and fully offline.

One typed line = one printed row = one stock movement carrying per-size
quantities. All three are the same record.

---

## What is deliberately configurable

Where the design offered more than one reasonable behaviour, all of them are
built and the choice sits in Settings:

| Setting | Options | Default |
|---|---|---|
| Line entry | Size pad · Grid · Typing | Size pad (also per-device) |
| Theme | Light · Dark · Auto | Auto |
| Selling below stock | Block · Warn · Allow | Warn |
| GST | On/off, inclusive/exclusive | On, inclusive |
| Printed bill | Auto · Tax invoice · Plain bill | Auto |
| Manager bill history | Own only · 60 days · All | 60 days |
| Manager sees cost | On/off | On |
| Round off totals | On/off | On |
| Dashboard cards | Each toggleable | All on |

---

## Roles

The manager's app is **smaller**, not locked — the owner's screens are not
built into it. Enforcement is in `firestore.rules`, not the UI.

A manager can bill, record purchases, check stock, see what each customer owes,
and take payments. They cannot open the dashboard, profit, margins, stock value,
shop-wide pending, expenses, accounts or settings.

**Two honest limits.** A manager who can see each customer's pending can add
them up — rules cannot stop client-side arithmetic, and per-customer pending was
a requirement. And rules cannot enforce "increment-only" on a counter; a
determined manager with API access could assign one. The ledger plus Recount
makes any such damage repairable and attributable.

---

## Backups

Everything syncs to Firestore, but **a free tier is not a backup**. Settings →
Backup exports the whole dataset as JSON plus CSVs that open in any spreadsheet
without this app existing. The only real data-loss window is a write queued
locally that has not uploaded yet; the app shows a persistent banner when that
queue is more than an hour old.
