# Security Specification — Aeri.Store Production E-Commerce

## 1. Data Invariants
1. **Owner-Only Catalog & Configuration Control**: Only verified administrators (`shakiraliaeri94@gmail.com` or UID present in `/admins/{uid}`) may create, delete, or modify product metadata (name, price, descriptions, images, variants), categories, brands, or store payment/shipping/promo settings.
2. **Stock Integrity on Purchase & Cancellation**:
   - Customer checkout (`Tier 2`) atomically decrements `products/{productId}.stock` (`stock >= 0`) strictly in the same transaction as creating `/orders/{orderId}` (`!exists(order)` -> `existsAfter(order)`).
   - Customer cancellation (`Tier 3`) atomically restores `products/{productId}.stock` (`stock <= existing + 999`) strictly in the same transaction as transitioning an existing `pending`/`confirmed` order belonging to that user/guest to `cancelled`.
3. **Order Ownership & State Integrity**: Orders in `/orders/{orderId}` can only be created with initial `orderStatus == 'pending'`, initial `paymentStatus in ['pending', 'verification_pending']`, and server-enforced `createdAt`/`updatedAt == request.time`. Authenticated users must bind `userId == request.auth.uid`; guest checkouts use unguessable random document IDs (`userId == 'guest'`).
4. **PII Isolation**: Customer shipping addresses, phone numbers, and emails inside `/orders/{orderId}` and `/users/{userId}` are readable only by the owning user (`userId == request.auth.uid`), the specific unguessable guest order lookup, or the store owner. Blanket `list` on `/orders` and `/users` is restricted to owner/user-filtered queries.
5. **PII-Free Public Tracking Index (`/orderStatusIndex/{lookupId}`)**: Keyed by a 64-char SHA-256 hex hash of `${normalizedOrderNumber}::${last7PhoneDigits}` (`allow list: if isAdmin()`). Stores only non-PII status, payment method/status, total, item count, items summary, courier, and tracking number — zero customer names, phone numbers, emails, or street addresses.
6. **Media Storage Isolation (`/media/{mediaId}`)**: Only verified administrators can create, update, or delete compressed image assets (`<=500KB`) in `/media/{mediaId}`. Public reads require exact document `get` (or Express `/api/media/:id` proxy); `list` is restricted to admins.
7. **No Secret Storage in Public Settings**: `/settings/store` stores only public storefront parameters (shipping fees, delivery timelines, public receiving wallet/bank account details, promo discount rules) and never stores gateway passwords or API secrets.
8. **Immutable Customer Reviews**: Customer reviews in `/reviews/{reviewId}` require valid `productId`, `reviewerName` (1-80 chars), integer `rating` (1-5), `comment` (1-1000 chars), and server `createdAt == request.time`. Public users cannot edit or delete reviews; only verified admins may delete spam reviews.
9. **Newsletter Subscriber PII Isolation**: Email signups in `/newsletterSubscribers/{subscriberId}` accept valid email addresses (`5-150` chars matching email format) with `source == 'footer'` and server `createdAt == request.time`. Public clients cannot read, list, or update subscriber records; only verified administrators may inspect or delete subscribers.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Product Creation**: Anonymous client attempts `POST /products/hack-prod` -> `PERMISSION_DENIED`.
2. **Customer Price Tampering**: Non-admin customer attempts `PATCH /products/prod-1` changing `price: 1` alongside `stock: 5` -> `PERMISSION_DENIED` (`hasOnly(['stock', 'lastOrderId', 'updatedAt'])`).
3. **Unbacked Stock Inflation Attack**: Non-admin customer attempts `PATCH /products/prod-1` setting `stock: 9999` without an atomic `pending`/`confirmed` -> `cancelled` transition on an existing order -> `PERMISSION_DENIED`.
4. **Forged Paid Order on Create**: Customer creates `/orders/ord-fake` with `paymentStatus: 'paid'` and `orderStatus: 'delivered'` -> `PERMISSION_DENIED`.
5. **Order Identity Spoofing**: Customer A (`uid-A`) creates `/orders/ord-spoof` with `userId: 'uid-B'` -> `PERMISSION_DENIED`.
6. **Cross-Customer PII Read**: Customer A attempts `GET /orders/ord-belonging-to-B` -> `PERMISSION_DENIED`.
7. **Blanket Order List Scraping**: Customer A attempts `LIST /orders` without `where('userId', '==', uidA)` -> `PERMISSION_DENIED`.
8. **Shadow Field Injection**: Attacker creates `/orders/ord-shadow` with all valid fields plus `"adminOverride": true` -> `PERMISSION_DENIED` (`hasOnly()` blocks ghost fields).
9. **ID Poisoning**: Attacker creates `/orders/invalid$id..1500chars` -> `PERMISSION_DENIED` (`isValidId` regex & length limit).
10. **Client Timestamp Backdating**: Attacker creates order with `createdAt: '2020-01-01T00:00:00Z'` instead of `serverTimestamp()` -> `PERMISSION_DENIED` (`createdAt == request.time`).
11. **Self-Role Escalation in Admins**: Customer creates `/admins/{myUid}` with `role: 'owner'` -> `PERMISSION_DENIED`.
12. **Unverified Email Spoofing**: User with `token.email == 'shakiraliaeri94@gmail.com'` and `token.email_verified == false` attempts to update `/settings/store` -> `PERMISSION_DENIED`.
13. **Public Tracking Index Scraping / Tampering**: Anonymous client attempts `LIST /orderStatusIndex` or modifies `total`/`orderNumber` -> `PERMISSION_DENIED`.
14. **Arbitrary Media Upload**: Non-admin customer attempts `POST /media/evil` -> `PERMISSION_DENIED`.
