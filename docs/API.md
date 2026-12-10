# Mona Art API

The OpenAPI operation catalogue is available at `/api/v1/openapi.json`. Domain validation lives in the corresponding Express module, using Zod. Browser clients use same-origin access and refresh cookies. Unsafe browser operations require the configured Origin header. Razorpay capture events use a separate signed webhook.

| Module | Implementation |
| --- | --- |
| Identity | `auth.ts`, `core.ts` |
| Catalogue, wishlist, content | `catalog.ts`, `media.ts` |
| Stock reservation and order fulfilment | `orders.ts` |
| Commission requests, quotations, previews, revisions and messages | `commissions.ts` |
| Payments and webhook handling | `payments.ts` |
| Documents and digital delivery | `documents.ts`, `digital.ts` |
| Inbox, business reports, expenses and enquiries | `notifications.ts`, `studio.ts` |

Errors are JSON objects with an `error` string and a matching HTTP status. Resource ownership is checked in the API before returning private records or media.

