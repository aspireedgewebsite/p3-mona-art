# Development progress

## Implemented

- Foundation. pnpm workspace, Next.js App Router, Express API, Prisma PostgreSQL schema and migrations, local Compose and sample art seed.
- Public site. Responsive homepage with generated sample art, searchable gallery and shop, artwork detail pages, commission form, CMS-backed information pages, contact enquiry, metadata, robots and sitemap routes.
- Identity and studio. Email verification and reset, password sign-in, rotating cookie sessions, studio email challenge, backend authorization, customer and studio dashboards, artwork publishing and basic CMS.
- Commerce. Local cart, authenticated wishlist, server-priced checkout, transactional stock reservation, Razorpay order creation and webhook capture, development-only payment simulation, automatic expiry for reservations that have no gateway session, manual shipment states and tracking, and receipt downloads.
- Commissions. Six-step request, private photos, quotation records and change decisions, advance, preview and revision states, final approval, balance, private messaging, and ownership-checked digital file delivery.
- Business operations. In-app inbox, customer listing, expenses and CSV export, database-derived totals, snapshot-backed quotation and payment PDFs, audit records for selected studio operations.
- Delivery assets. Local and production Compose definitions, Dockerfiles, Nginx, CI, schema notes, API operation catalogue, and deployment and recovery documentation.

## Pending scope

- Customer account settings, stored addresses, customer deletion requests, Google OAuth, restricted staff roles, complete audit coverage and distributed rate limits.
- Structured category and collection management, full artwork editor features, variants, merchandising workflows, independent availability states, scheduled publishing, full CMS controls and homepage reordering.
- Tax and coupon rules, configurable shipping and pickup, provider-side cancellation and refunds, stale gateway reconciliation and expiry for orders with an opened gateway session, reviews and order-confirmation email.
- Detailed quotation line items and draft tools, production scheduling, live chat, notification email jobs/retries, production reporting by time period and artwork, certificates, and statutory invoice fields.
- Standalone digital products and licences, gifts and gift cards, offers, virtual wall preview, inspiration boards, restock alerts, loyalty and referrals.
- Full Swagger schema/UI, object storage, Redis jobs, scalable media processing, broader accessibility/security/load testing and Linux VPS rehearsal.

## Verification and limits

The Windows Docker daemon was unavailable. PostgreSQL integration verification used an isolated loopback PostgreSQL 17 instance. The local and production container definitions still need a Linux runtime rehearsal. Real Resend and Razorpay account calls require configured credentials. Payment integration tests exercise simulation and signed synthetic gateway captures.

The currently documented test run exercises auth boundaries, registration and verification, publishing and search, checkout idempotency and stock, private ownership, quote decisions, advance and balance, revisions and approval, downloads, webhook signature and replay, and browser desktop/mobile navigation and commission steps.


## Last verification

- PostgreSQL 17 applied all three migrations.
- API suite with PostgreSQL passed six tests. Coverage includes publishing uploaded media, verified purchase and commission flows, receipt and file ownership, signed webhook replay handling, and abandoned reservation cleanup.
- Browser suite passed four checks using Chromium with desktop and mobile viewports.
- Lint, TypeScript and both production builds passed. Both Compose files passed configuration validation.
- The working copy includes a gitignored local environment with generated database and signing secrets. Studio credentials and live provider secrets have to be supplied separately.
