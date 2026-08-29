# StockBook — project context

Offline-first stock, billing and collections app for an Indian apparel
wholesaler. Ships as a PWA and a sideloaded Android APK. Must run at **zero
cost** for 3–4 users. White-label: one codebase, many brands.

Read this before changing anything. It records decisions that are expensive to
rediscover and constraints that are not obvious from the code.

---

## Hard constraints

- **Zero cost is a requirement, not a preference.** Firebase **Spark** plan.
- **No Cloud Functions** — unavailable on Spark. Anything server-shaped must be
  done client-side, in security rules, or not at all.
- **No SMS/OTP.** Firebase Phone Auth requires the paid Blaze plan and bills per
  message with no free quota. Sign-in is phone + PIN mapped to a synthetic email
  address (`<digits>@<projectId>.stockbook`).
- **No data loss.** Synced data lives in Firestore; the only real loss window is
  a write queued locally that has not uploaded.
- 3–4 users. Do not build for scale that does not exist.

## The four rules the data design rests on

1. **Client-generated ULID ids.** Two phones billing offline never collide.
2. **Counters move by `increment()`, never assignment.** Increments are
   commutative, so concurrent offline writes both apply. An assignment silently
   erases the other device's change. The only exception is a recount, which
   assigns *from the ledger*.
3. **Append-only ledgers are the truth**: `stockMovements`, `ledgerEntries`,
   `accountTxns`. Counters on items, parties and accounts are caches,
   rebuildable via Settings → Recount.
4. **Anything a role must not see lives in its own collection.** Firestore rules
   gate whole documents, never fields. This is why `itemCosts`, `saleCogs`,
   `partyBalances`, `accountBalances` and `rollups` are separate collections.

## Variants

A product holds its entire colour × size matrix in one map field on its own
document: `stock.navy_blue__xl`. Addressed with `FieldPath('stock', key)`, never
a string dot-path — an unquoted Firestore field name allows only letters, digits
and underscore, so "Navy Blue" would break a hand-built path.

~200 product docs instead of ~9,600 variant docs, and the catalog fits in memory,
which is what makes the billing screen fast and fully offline.

**One typed line = one printed row = one stock movement carrying per-size
quantities.** All three are the same record. `src/data/invoices.test.ts` asserts
that what prints and what moves never diverge.

## Things that bit us — do not undo these

- **A rolling date window CANNOT be a security rule.** Firestore validates a
  list query by proving the rule from the query's own constraints; a cutoff
  computed on the client is not comparable to `request.time`, so the whole
  listing is denied. Manager bill access is therefore *own bills* or *all bills*
  — both provable. See `managerSeesAllBills()` in `firestore.rules`.
- **Every client query must carry the same constraint its rule checks.**
  Querying broadly and filtering client-side is not a leak; it is an empty
  screen, because Firestore rejects what it cannot prove.
- **`config/org` holds only fields the owner has actually changed.** The app
  merges patches and fills the rest with client-side defaults the rules never
  see. Any rule reading a setting must tolerate it being absent —
  `hasOrgSetting()`.
- **Profit is computed from `salesTaxable`, never `salesTotal`.** The grand
  total includes GST collected for the government; counting it as earnings
  overstates profit by the entire tax amount. Item costs are stored **ex-GST**
  for the same reason, so both sides of the margin match.
- **`batch.commit()` never resolves while offline.** That is documented
  Firestore behaviour, not a hang. Never await it to drive the UI — the local
  cache already reflects the write.
- **`toPaise` is deliberately stricter than `parseFloat`**, which reads
  "12 pcs approx" as 12 and would import wrong quantities in silence.
- **The pad does not auto-advance by default.** Advancing after one digit makes
  a two-digit quantity impossible to type. The "same for all sizes" box covers
  the common run instead.

## Roles

The manager's app is **smaller, not locked** — owner screens are not built into
it. They get: sale bills, purchase bills, stock and products, per-customer
pending, and collecting payments.

They must see **no cumulative figures anywhere**: no shop-wide stock count or
value, no month revenue, no profit, no margins, no accounts, no expenses.
Per-customer pending is explicitly allowed — they collect it.

**Two honest limits.** A manager who can see each customer's pending can add
them up; rules cannot stop client-side arithmetic. And rules cannot enforce
"increment-only" on a counter — the ledger plus Recount makes damage repairable
and attributable.

## Everything either/or is a setting

Where a design offers more than one reasonable behaviour, build them all and put
the choice in Settings. Currently: line entry (pad/grid/typing, plus per-device),
pad auto-advance, theme, language, oversell policy, GST on/off and
inclusive/exclusive, default GST %, print template, round-off, manager bill
scope, manager cost visibility, pending sort, dashboard cards.

This does **not** apply to architecture (database, auth provider, hosting) —
there, choose one and explain why.

## Layout

```
src/lib/        gst money variants ids firebase brand sync prefs i18n backup
src/lib/import/ parse validate commit          the sheet-import pipeline
src/data/       one module per collection; ALL Firestore access lives here
src/features/   one folder per screen area
src/components/ shared primitives, all on design tokens
brands/         per-brand colours, GST defaults, Firebase project
firestore.rules the actual permission boundary
```

Colours come only from CSS custom properties defined in `src/styles/theme.css`.
Nothing hardcodes a hex, so Settings can re-value `--accent` and repaint both
themes. The printed invoice is deliberately black on white and English-only —
it is a statutory document a customer or tax officer may need to read.

## Commands

```bash
npm run dev          # needs the emulator for anything past the login screen
npm run emulators    # Firestore + Auth. Requires JDK 21 on PATH, not just JAVA_HOME
npm test             # pure-module unit tests
npm run typecheck
npm run build
```

**The emulator needs Java 21+.** `firebase-tools` refuses anything older and
checks `java` on the PATH, not `JAVA_HOME`. Installed at
`/opt/homebrew/opt/openjdk@21`; the npm script sets both.

The emulator keeps everything in memory — restarting it wipes all test data.

## Working agreement

- Verify on evidence: run it, screenshot it, read the actual failure. Several
  of the bugs above were invisible to code review and obvious the moment the UI
  was driven.
- Every non-trivial fix gets a test if the logic is pure.
- Report faithfully — say what was not verified.
- Keep `ai-outputs/handoff.md` current for the next session.
