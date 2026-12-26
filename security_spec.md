# SHIRINIYAR Firestore Security Spec (Phase 0)

## 1. Data Invariants
1. **Default Deny:** Every path not explicitly matched is denied (`read, write: if false`).
2. **Verified Identity:** Every read/write requires `request.auth != null` and `request.auth.token.email_verified == true`.
3. **Owner-Only User Profiles (PII Isolation):** `/users/{userId}` can only be read/written by `request.auth.uid == userId`. Blanket `list` is forbidden.
4. **Master Gate Membership:** Every subcollection inside `/workshops/{workshopId}/...` derives authority from the parent workshop owner (`ownerId == request.auth.uid`), the bootstrapped admin email (`forog1980@gmail.com` with `email_verified == true`), or an `ACTIVE` membership document at `/workshops/{workshopId}/members/{request.auth.uid}`.
5. **No Self-Privilege Escalation:** Users requesting membership in `/workshops/{workshopId}/members/{uid}` may ONLY create a record for their own `uid` with `role == 'STAFF'` and `status == 'PENDING'`. Only the workshop owner or bootstrapped admin can set `status == 'ACTIVE'` or `role == 'ADMIN'`.
6. **Strict RBAC on Writes:**
   - `ADMIN` (owner/admin): full read/write on workshop settings and all workshop collections.
   - `CASHIER`: read workshop data needed for sales/reporting; write `customers`, `orders`, `payments`, `auditLogs`.
   - `STAFF`: read workshop operational data; write `materials`, `stockAdjustments`, `products`, `recipes`, `orders`, `auditLogs`.
   - `PENDING` / `REVOKED` / non-member: zero read or write access to any subcollection data.
7. **Zero Unbounded / Shadow Fields & Strict Server Timestamps:** All writes validate `keys().hasAll(...) && keys().hasOnly(...)`, `isValidId(...)`, string `.size()` limits, `syncedByUid == request.auth.uid`, and `updatedAt == request.time`.
8. **No Secret Leakage:** `settings` in Firestore strictly omits `adminPasswordHash`, `adminPasswordSalt`, `staffAccounts`, and base64 `logoDataUrl`.
9. **Append-Only Audit Logs:** `auditLogs` can only be created by active members; updates and deletes are forbidden except by admin/owner cleanup.

## 2. The "Dirty Dozen" Attack Payloads
1. Unauthenticated read on `/workshops/ws_1/orders/ord_1` -> **DENIED**.
2. Spoofed email (`forog1980@gmail.com` with `email_verified: false`) attempting admin read/write -> **DENIED**.
3. User A attempting `get` or `update` on `/users/userB` -> **DENIED**.
4. Non-owner executing `list` on `/workshops` without matching `ownerId` -> **DENIED**.
5. Staff member self-creating `/workshops/ws_1/members/uid_staff` with `role: "ADMIN", status: "ACTIVE"` -> **DENIED**.
6. `PENDING` or `REVOKED` member attempting `get` or `list` on `/workshops/ws_1/customers` -> **DENIED**.
7. Shadow field injection on `/workshops/ws_1/orders/ord_1` (extra key `isAdmin: true`) -> **DENIED**.
8. Spoofed `syncedByUid` (different from `request.auth.uid`) on `materials` write -> **DENIED**.
9. Client-supplied `updatedAt` timestamp not equal to `request.time` -> **DENIED**.
10. Overlong document ID (`"a".repeat(200)`) or invalid characters (`"../bad"`) -> **DENIED**.
11. `CASHIER` attempting to overwrite `/workshops/ws_1/settings/workshop_settings` -> **DENIED**.
12. `STAFF` attempting to write `/workshops/ws_1/payments/pay_1` or `settings` containing `adminPasswordHash` -> **DENIED**.
