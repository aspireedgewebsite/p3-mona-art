# Architecture

Next.js serves the public studio and customer and artist interfaces. Express owns database access, identity and transactions. Browser API requests use the same origin. PostgreSQL stores durable business records. Prices and payments use INR minor units. Private attachments are accessed through authenticated routes.

The local implementation keeps private reference photos and final digital commission files in PostgreSQL. All fulfilment access checks run in the API. The same-origin reverse proxy lets the browser use HTTP-only cookies without permissive CORS. Media storage and background jobs should move to dedicated adapters as workload grows.
