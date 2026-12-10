# Deployment on an Ubuntu VPS

The repository includes Dockerfiles and a Compose configuration. The production stack binds its internal Nginx proxy to server loopback on port 8080. Configure a TLS-enabled host proxy to reach that port. Point the chosen domain's DNS at the VPS before requesting its TLS certificate.

1. Install Docker Engine and the Compose plugin on the VPS. Clone the repository.
2. Copy the environment template to .env and set NODE_ENV=production. Use the public HTTPS origin for APP_URL, set DATABASE_URL to a PostgreSQL URL using host db, and use unique long signing secrets. Configure verified Resend sender credentials. Leave the payment simulator disabled.
3. Run `docker compose --env-file .env -f docker/production.yml up -d --build`. The API applies migrations at container startup. Check the service logs and `docker compose --env-file .env -f docker/production.yml ps`.
4. Configure the host HTTPS vhost to proxy requests to http://127.0.0.1:8080. Set the proxied Host to the incoming host and overwrite X-Real-IP with the client address. Enable HTTPS before using authentication.
5. To create the administrator, pass ADMIN_EMAIL and ADMIN_INITIAL_PASSWORD from a trusted shell to a one-off container using Compose run with `-e ADMIN_EMAIL -e ADMIN_INITIAL_PASSWORD`. The container command is `pnpm --filter @mona/api admin`. Clear the initial password variable afterward.
6. Supply Razorpay test credentials and configure the public `/api/v1/webhooks/razorpay` URL for the payment.captured event. Verify the exact webhook secret and confirm a test transaction before authorizing live payments. [Razorpay webhook validation](https://razorpay.com/docs/webhooks/validate-test/)

## Backups and restore

Run `sh scripts/backup.sh` with a scheduler on the VPS. Restrict access to the resulting backups, encrypt them before copying them off-host, and periodically restore into a separate test database.

To restore into an empty recovery database, run `pg_restore --exit-on-error --no-owner -d <recovery-database> <backup-file>` from a PostgreSQL client with access to the recovery server. Test customer, inventory, payment, and private media records before changing application connectivity. The archive holds customer photos and should be treated as private data.
