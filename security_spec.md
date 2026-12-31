# DukaanAI Security Specification (Payload-First TDD)

## 1. Data Invariants
1. Every document lives under `/users/{userId}` and requires `request.auth.uid == userId` and `request.auth.token.email_verified == true`.
2. Every document stores `ownerId` equal to `request.auth.uid`; `ownerId` and `createdAt` are strictly immutable on update.
3. No user can read, list, create, update, or delete another user's shop profile, PII (`phone`, `email`), AI history, sales/expenses, or invoices.
4. All timestamps (`createdAt`, `updatedAt`) must equal `request.time`.
5. No unknown/shadow fields are allowed on create (`hasOnly`) or update (`affectedKeys().hasOnly(...)`).
6. All ID path variables (`userId`, `recordId`, `transactionId`, `invoiceId`) match `^[a-zA-Z0-9_\-]+$` and are bounded to 128 characters.
7. Every `allow list` query enforces `resource.data.ownerId == request.auth.uid` AND `isOwner(userId)`.
8. Invoice `items` array is strictly bounded (`size() >= 1 && size() <= 30`) and validated for map shape on the first element.
9. Cancelled invoices are terminally locked against subsequent updates.
10. All financial amounts are numeric and bounded (`<= 100000000`), with `amountPkr > 0` for transactions.

## 2. Dirty Dozen Attack Payloads (All Expected: `PERMISSION_DENIED`)
1. **Cross-user profile read**: User B attempts `GET /users/{userA_uid}` (PII leak attempt).
2. **Cross-user list scrape**: User B attempts `LIST /users/{userA_uid}/transactions`.
3. **Unverified email write**: Auth token with `email_verified: false` attempts `CREATE /users/{uid}/transactions/tx1`.
4. **Owner ID spoofing**: User A attempts `CREATE /users/{userA_uid}/transactions/tx1` with `{ ownerId: userB_uid }`.
5. **Shadow field injection**: User A attempts `CREATE /users/{userA_uid}` with extra field `{ isAdmin: true }`.
6. **Client timestamp forgery**: User A creates a transaction with `createdAt: "2020-01-01T00:00:00Z"` instead of `serverTimestamp()`.
7. **Immutable field tampering**: User A updates `ownerId` or `createdAt` on an existing invoice.
8. **ID poisoning**: User A creates a record with document ID containing spaces or > 128 chars.
9. **Terminal state bypass**: User A updates an invoice whose `status` is already `'cancelled'`.
10. **Negative sale/expense amount**: User A creates a transaction with `amountPkr: -5000`.
11. **Oversized invoice items array**: User A creates an invoice with 31 items (exceeds max 30).
12. **Value poisoning on update**: User A updates `status` on an invoice to `true` (boolean instead of enum string).
