# Mona Art

**Where Emotions Become Art.**

A pnpm workspace with a Next.js storefront, a TypeScript Express API and a PostgreSQL database accessed through Prisma. Mona Art Studio provides the artist interface at `/admin`.

## Local development

Use Node.js 24, pnpm 10 and a running Docker Engine. Copy `.env.example` to `.env`. Generate three independent secrets using `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` three times. Set a local PostgreSQL password and a matching URL such as `postgresql://mona:<encoded-password>@localhost:5432/mona`.

```sh
pnpm install
docker compose up -d
pnpm --filter @mona/api exec prisma generate
pnpm --filter @mona/api migrate
pnpm --filter @mona/api seed
pnpm dev
```

Open http://localhost:3000. The optional seed creates sample listings with sample prices and stock. Registration codes are printed to the development API console when Resend credentials are absent. Set `ENABLE_DEV_PAYMENT_SIMULATOR=true` to exercise the development checkout, then open the reserved order or accepted commission in the account and confirm the simulated payment.

For the initial artist account, set `ADMIN_EMAIL` and a unique `ADMIN_INITIAL_PASSWORD` of at least 16 characters in your local environment and run `pnpm --filter @mona/api admin`. Remove the initial password from the environment after creation. Studio email verification is required on production sign-in and development sign-in with Resend enabled.

## Configuration

| Variables | Use |
| --- | --- |
| NODE_ENV, APP_NAME | Runtime mode and descriptive brand name |
| APP_URL | Browser origin accepted by the API and HTTPS origin in production |
| API_URL, PORT | Internal API address for Next.js and API listener port |
| POSTGRES_USER, POSTGRES_DB, POSTGRES_PASSWORD | Docker PostgreSQL initialization |
| DATABASE_URL | Prisma PostgreSQL connection string |
| REDIS_URL | Local Compose Redis endpoint reserved for future jobs and shared rate limits |
| JWT_ACCESS_SECRET, JWT_REFRESH_SECRET, OTP_SECRET | Independent secrets for access tokens, refresh credentials and verification challenges |
| RESEND_API_KEY, EMAIL_FROM, STUDIO_CONTACT_EMAIL | Transactional email, verified sender and contact form recipient |
| PAYMENT_ENVIRONMENT, RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET | Gateway order creation and capture verification. Use sandbox for test keys |
| ENABLE_DEV_PAYMENT_SIMULATOR | Explicit local-only capture simulation |
| ADMIN_EMAIL, ADMIN_INITIAL_PASSWORD | One-time administrator creation |

## Checks

Run `pnpm lint`, `pnpm typecheck`, `pnpm test`, and `pnpm build`. The test suite includes an optional database integration suite. Set `MONA_TEST_DATABASE_URL` to a disposable database with the migration already applied to exercise the suite. Fixtures are retained in that database. After the web build, run `pnpm --filter @mona/web exec playwright install chromium` and `pnpm test:e2e` for desktop and mobile browser coverage.

See [development progress](docs/DEVELOPMENT_PROGRESS.md), [database relationships](docs/DATABASE.md), [API operations](docs/API.md), and [VPS deployment and backups](docs/DEPLOYMENT.md).


