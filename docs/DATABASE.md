# Database relationships

- A user owns sessions, verification challenges, orders, commissions and wishlist entries.
- Orders contain immutable artwork price and quantity snapshots. Reserving an order decrements available stock while holding PostgreSQL row locks.
- Commission requests own private media, progress, messages, a transition history and quotation versions. Each accepted quotation owns a uniquely scoped advance and balance payment.
- An order owns one payment. Provider order and capture references are unique. Confirmed capture and status changes commit in a single transaction.
- CMS content is keyed by public route. Studio changes record an actor and target in the audit table.
- Uploaded public gallery images and private commission references use separate tables and access paths.

- Payment receipts and quotation documents retain snapshots keyed by their source and have database-issued document numbers.
- Notifications belong to one user. Private digital commission files have single-use, expiring download records that track the file and account.
