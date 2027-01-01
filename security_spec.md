# Security Specification — دفتر حساب (Shop Debtors Ledger)

## 1. Data Invariants
1. **Strict Ownership Isolation**: Every `/shopSettings/{userId}`, `/customers/{customerId}`, and `/customers/{customerId}/transactions/{transactionId}` document belongs to exactly one verified authenticated user (`ownerId == request.auth.uid` and `request.auth.token.email_verified == true`).
2. **Master Gate**: A transaction cannot exist or be accessed without its parent `/customers/{customerId}` existing and belonging to the same `request.auth.uid`.
3. **Immutable Identity & Creation Timestamps**: `ownerId`, `customerId`, and `createdAt` can never be changed after creation. `createdAt == request.time` on create; `updatedAt == request.time` on create and update.
4. **Atomicity Guarantee**: Creating or updating a transaction requires synchronously updating the parent customer's `updatedAt` in the same Firestore batch (`getAfter(parent).data.updatedAt == request.time`).
5. **PII Protection**: Customer phone numbers and addresses are strictly accessible only to their `ownerId`. No blanket `allow read: if isSignedIn()` or `allow list: if isSignedIn()` rules exist.
6. **Zero Shadow Fields & Strict Bounds**: Every write checks exact required/allowed keys, types, regex patterns, string lengths, and numeric bounds matching `firebase-blueprint.json`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return `PERMISSION_DENIED`)
1. **Cross-Owner Customer Read**: User B attempts `get` or `list` on User A's `/customers/{id}`.
2. **Identity Spoofing on Create**: User A attempts to create a customer with `ownerId: "userB_uid"`.
3. **Unverified Email Write**: Authenticated user with `email_verified: false` attempts to create a customer or transaction.
4. **Shadow Field Injection**: User A creates a customer with extra field `"isAdmin": true` or `"verified": true`.
5. **ID Poisoning**: User A writes to `/customers/<200-char-invalid-chars>`.
6. **Value Poisoning on Update**: User A updates a customer `name` to a 500-character string or `balance` to a string `"1000"`.
7. **Immortal Field Tampering**: User A updates `ownerId` or `createdAt` on an existing customer.
8. **Fake Client Timestamp**: User A creates a transaction with `createdAt` set to a past client timestamp instead of `request.time`.
9. **Orphaned Transaction**: User A creates a transaction referencing a non-existent or User B's `customerId`.
10. **Non-Atomic Transaction Write**: User A creates a transaction without updating the parent customer document in the same batch.
11. **Negative / Zero Transaction Amount**: User A creates a transaction with `amount: -5000` or `amount: 0`.
12. **Blanket List Query**: User A runs an unscoped `list` on `/customers` without filtering `where('ownerId', '==', uid)`.
