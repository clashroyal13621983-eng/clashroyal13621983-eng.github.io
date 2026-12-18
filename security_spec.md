# Security Specification — mrfifa GameNet Manager

## 1. Data Invariants
1. Every document lives under `/workspaces/{userId}/...` and can only be read, listed, created, updated, or deleted when `request.auth != null && request.auth.token.email_verified == true && request.auth.uid == userId`.
2. Every document's `ownerId` field must match both `userId` and `request.auth.uid`, and `ownerId` is immutable after creation.
3. Debtor PII (`firstName`, `lastName`, `phone`) is stored exclusively under `/workspaces/{userId}/debtors/{debtorId}` and never exposed to non-owners or unauthenticated clients.
4. `TransactionRecord` documents are append-only (`allow update: if false;`) once settled, protecting financial history from tampering, and `createdAt` must equal `request.time`.
5. `ActiveStation` only accepts `stationId` in `['1', '2', '3', '4']` and `controllers` in `[2, 3, 4]`.
6. Every string field enforces strict `.size()` bounds and IDs match `^[a-zA-Z0-9_\-]+$`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated Read**: `get(/workspaces/uid1/debtors/d1)` with `auth = null`.
2. **Cross-Tenant PII Leak**: `get(/workspaces/uid1/debtors/d1)` as `uid2` (`email_verified: true`).
3. **Unverified Email Bypass**: `create` on `/workspaces/uid1/config/settings` with `email_verified: false`.
4. **Shadow Field Injection (Settings)**: `create` on `config/settings` adding `"isAdmin": true`.
5. **OwnerId Spoofing**: `create` on `debtors/d1` with `ownerId: "uid2"` inside `/workspaces/uid1/debtors/d1`.
6. **Immutable Owner Mutation**: `update` on `debtors/d1` attempting to change `ownerId`.
7. **Transaction Tampering**: `update` on `/workspaces/uid1/transactions/tx1` attempting to alter `amount`.
8. **Invalid Station ID Poisoning**: `create` on `/workspaces/uid1/stations/999` (outside `1..4`).
9. **Negative Debt / Rate Poisoning**: `create` on `debtors/d2` with `amount: -50000`.
10. **1MB String Resource Exhaustion**: `create` on `debtors/d3` with `note` of length 2000.
11. **Timestamp Forgery**: `create` on `transactions/tx2` with `createdAt` set to a client-chosen past timestamp instead of `request.time`.
12. **Blanket List Query**: `list` on `/workspaces/uid1/transactions` by `uid2`.


## Extension: Waitlist, Customers, Expenses, Shift Closings, and Tournaments

### Data Invariants
- All 5 new collections live under `/workspaces/{userId}/...` and inherit strict `isWorkspaceMember(userId)` access (verified owner or verified `coOwnerEmail`).
- `customers` and `waitlist` contain optional `phone` PII and cannot be listed without `existing().ownerId == userId`.
- `expenses` and `shiftClosings` are immutable ledgers (`allow update: if false`).
- `customers` updates are split into explicit action branches (profile edit vs. checkout/loyalty accrual); `ownerId`, `createdAt`, and `createdAtMs` are immutable.
- `tournaments` strictly enforce bounded array sizes (`size` in `[4, 8]`, `players.size() == size`, `matches.size()` is `3` or `7`) and validate every player string and match map element explicitly.
- Finished tournaments (`status == 'finished'`) are locked against non-owner updates.

### Red Team Audit Matrix (New Collections)
- Identity Spoofing (`ownerId != userId` or unverified email): Rejected by `isValid*` and `isSignedIn()` (`email_verified == true`).
- Shadow / Ghost Fields: Rejected by strict `keys().hasOnly(...)` on create and `diff(existing()).affectedKeys().hasOnly(...)` on update.
- Value / Array Poisoning (oversized strings, `players.size() == 99`, malformed match maps): Rejected by `.size()` checks and full element validation.
- Query Trust: Every `allow list` enforces `existing().ownerId == userId` and client queries supply `where('ownerId', '==', activeWorkspaceId)` with `limit(...)`.

## Extension: Customer Credit Accounts & Parent Deposit Ledger (`creditLedger`)

### Data Invariants
- `CustomerRecord` adds two optional backward-compatible fields: `accountBalance` (signed integer Toman in `-500000000..500000000`; negative = customer owes shop / بدهکار, `0` = settled, positive = credit / طلبکار) and `parentPhone` (optional parent/guardian contact phone, string `<= 20` chars). Existing customer docs without these fields remain valid on update.
- `ActivityAlert.category` adds `'credit'` for deposit confirmation notifications.
- `CreditLedgerEntry` documents live under `/workspaces/{userId}/creditLedger/{entryId}`, scoped strictly to `isWorkspaceMember(userId)` with `ownerId == userId`.
- `creditLedger` is strictly append-only (`allow update: if false;`) so confirmed parent deposits cannot be modified or re-applied to double-deduct.
- Creating a `creditLedger` entry requires the referenced `customerId` document to exist (via `existsAfter(...)` so atomic `writeBatch` creation of a brand-new customer plus their opening charge/credit succeeds, while dangling/orphan ledger entries are rejected).
- `customers` update rules add `parentPhone` to the profile-edit branch and a dedicated atomic credit-adjustment branch (`['accountBalance', 'parentPhone', 'updatedAt']`) so credit changes cannot silently alter loyalty counters, discounts, or identity fields.
- Caller phone PII (`parentPhone`, `callerPhone`) is strictly isolated inside `/workspaces/{userId}/...` and never readable by unauthenticated or cross-tenant clients.

### Red Team Audit Matrix (`creditLedger` & `CustomerRecord` credit fields)
- **Cross-Tenant / Unauthenticated Read**: `get`/`list` on `/workspaces/uid1/creditLedger` by `uid2` or `auth == null` -> Rejected by `isWorkspaceMember(userId)` and `existing().ownerId == userId`.
- **Duplicate Deduction / Deposit Tampering**: `update` on `/workspaces/uid1/creditLedger/{entryId}` attempting to edit `amount` or `status` -> Rejected by `allow update: if false;`.
- **Orphan Ledger Injection**: `create` on `creditLedger/{id}` pointing to a non-existent `customerId` -> Rejected by `existsAfter(...)`.
- **Balance / Amount Overflow**: `create` with `amount <= 0` or `amount > 500000000`, or `accountBalance` outside `-500000000..500000000` -> Rejected by numeric range bounds.
- **Shadow Field Injection**: Extra keys like `isAdmin` or `approvedBy` on `creditLedger` or `customers` -> Rejected by `keys().hasOnly(...)`.
- **Cross-Branch Mutation**: Updating `accountBalance` alongside `loyaltyMinutes` or `defaultDiscountPercent` in a single request -> Rejected by strict `diff(existing()).affectedKeys().hasOnly(...)` branch separation.
- **Timestamp Forgery**: `create` on `creditLedger` with past `createdAt` -> Rejected by `data.createdAt == request.time`.

## Extension: Synced Buffet & Cafe Price Overrides (`buffetPrices`)

### Data Invariants
- `BuffetPriceOverride` documents live under `/workspaces/{userId}/buffetPrices/{itemId}`, keyed by valid catalog item IDs (`^[a-zA-Z0-9_\-]+$`), so editing a buffet or cafe price on PC or phone syncs immediately to the other device.
- Access (`get`, `list`, `create`, `update`, `delete`) is restricted strictly to `isWorkspaceMember(userId)` (verified owner or verified `coOwnerEmail`).
- `ownerId` must equal `userId` and is immutable after creation; `allow list` requires `existing().ownerId == userId`.
- `price` must be a non-negative number in `0..500000000`, and `updatedAt` must equal `request.time`.
- Strict `keys().hasAll` / `keys().hasOnly` (`['ownerId', 'price', 'updatedAt']`) on create/update and `diff(existing()).affectedKeys().hasOnly(['price', 'updatedAt'])` on update.

### Red Team Audit Matrix (`buffetPrices`)
- **Cross-Tenant / Unauthenticated Read or Write**: Rejected by `isWorkspaceMember(userId)` and `existing().ownerId == userId`.
- **Negative or Overflow Price Poisoning**: `price: -1000` or `price: 9999999999` -> Rejected by `0..500000000` numeric bounds.
- **Shadow Field Injection / Owner Spoofing**: Extra keys or `ownerId != userId` -> Rejected by `keys().hasOnly` and `ownerId == userId`.
- **Timestamp Forgery**: Client-supplied `updatedAt != request.time` -> Rejected by `data.updatedAt == request.time`.


