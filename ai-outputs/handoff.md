# StockBook — handoff, 29 Aug 2026

## State: working app, verified end-to-end against the Firestore emulator.

Gates green: `npm test` 53/53 · `npm run typecheck` clean · `npm run build` clean.

## What was verified by actually clicking it

Owner created → product (2 colours × 5 sizes) → supplier + customer → purchase
bill 30 pcs @ ₹310 → sale bill 10 pcs @ ₹450 → checked every downstream number.

- Stock matrix moved 6 → 4 in every size of Black. Navy Blue untouched.
- Stock value ₹6,200 = 20 pcs × ₹310 cost.
- Receivable ₹4,500, aged into 0–30. Payable ₹9,300.
- Month profit ₹1,400 = ₹4,500 − ₹3,100 COGS, margin 31.1%.
- GST inclusive backed out exactly: ₹4,285.71 + ₹107.15 CGST + ₹107.14 SGST
  = ₹4,500. The odd paise split landed correctly.

## NOT yet verified — do these before trusting it with real data

1. **The import pipeline has never been run.** Code is written and typechecks;
   no CSV has been through it. Test with a real sheet before importing history.
2. **The manager role has never been exercised live.** Only one user exists.
   Create a manager, sign in as them, confirm the four-tab app and that the
   sealed screens are genuinely unreachable.
3. **No emulator tests for firestore.rules.** The rules were reasoned about and
   hardened twice, but there is no automated proof of each permission cell.
   This is the highest-value next piece of work.
4. **Accounts, expenses, backup and the printed invoice** render but were not
   clicked through end-to-end.
5. **No APK yet.** Bubblewrap needs a real hosted HTTPS URL, so it comes after
   the first deploy.

## Bugs found and fixed during the build (all by testing, not review)

- `toPaise('12 pcs approx')` returned ₹12 — `parseFloat` ate the leading digits.
  Would have silently imported wrong quantities. Now strict.
- Shorthand parser could not handle numeric sizes; `302` is ambiguous between
  size 30 qty 2 and size 3 qty 02. Now requires `30-2` and flags ambiguity.
- Offline with a cold cache, the app offered to create a *second* owner —
  Firestore served an empty result from cache and that read as "new shop".
  Bootstrap now reads from the server and uses a sentinel document.
- **Security hole:** Email/Password sign-up is open, and the original rule let
  any new account self-assign admin. Closed with `config/bootstrap`, written in
  the same batch as the first owner.
- Manager invoice queries did not carry the constraint the rules check, so
  Firestore would have denied them and the manager's app would show nothing.
- Purchase lines defaulted to the *sale* price, inflating stock value and
  erasing margin on everything bought.
- Size pad wrapped focus past the last size, so the next digit silently
  overwrote the first size's quantity.

## Round 2 — 29 Aug, later

Added: Tamil + Tanglish, "same for all sizes" entry box, party-first bill flow,
five-tab manager app, users screen, worked-example import template.

**Three more bugs, all found by driving the UI rather than reading the code:**

- The staff-creation rule required `request.auth.uid == uid`, but an owner
  creating staff is by definition NOT the new user. The auth account was created
  and the profile write was then denied — a half-made user. Fixed by splitting
  the self-bootstrap path from the owner-adds-staff path.
- The secondary Firebase app used to add staff without disturbing the owner's
  session was never pointed at the Auth emulator, so it tried to reach the real
  backend in local development.
- `firestore.rules` read `request.auth.uid` without a null guard, which throws
  for signed-out callers instead of simply denying.

**Verified live:** owner and manager side by side; every owner-only route
(`/dashboard`, `/settings`, `/accounts`, `/expenses`, `/users`) redirects a
manager to `/today`; Tamil and Tanglish both render across nav and screens.

**Still not verified:** the import pipeline (never run), emulator tests for the
rules, accounts/expenses/backup/print screens, and the APK.

## Round 3 — 29 Aug, afternoon

**The important finding: a rolling date window CANNOT be a security rule.**
Firestore validates a list query by proving the rule from the query's own
constraints, and a cutoff computed on the client is not comparable to
`request.time`. The "manager sees last 60 days" option looked enforced and did
nothing except deny the whole listing. Replaced with a provable choice —
own bills, or all bills — defaulting to own.

**Other bugs fixed:**

- Manager could not take a payment: accounts were admin-read-only, so the picker
  was empty. Balance split into `accountBalances` (admin-only) so a manager can
  read account NAMES and choose where cash lands, exactly as party balances work.
- `config/org` holds only fields the owner has actually changed, so rules reading
  settings had to tolerate missing fields — an untouched switch was denying access.
- The sync badge listener queried all sale invoices, which a manager cannot read,
  so their offline indicator was silently dead. Now watches `items`, which every
  role can read and which every bill writes to.
- Purchase bills could not be opened — no detail route existed. The bill detail
  screen now serves both directions.
- Signing in left you on whatever page the previous user was on.
- Owner had no one-tap "take payment"; quick actions added to the dashboard.

**Migration note:** accounts created before the balance split keep their old
`balance` field. Settings → Recount account balances rebuilds them from the cash
book — verified live, fixed two accounts.

## Next step

Create the Firebase project, put its web config into `brands/default/brand.json`,
`npx firebase deploy`. Then the manager-role and rules testing above.
