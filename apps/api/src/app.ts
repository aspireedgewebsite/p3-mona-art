import express, { type ErrorRequestHandler } from "express";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { ZodError } from "zod";
import { Prisma } from "@prisma/client";
import { auth } from "./auth.js";
import { catalog } from "./catalog.js";
import { orders } from "./orders.js";
import { commissions } from "./commissions.js";
import { apiDocs } from "./openapi.js";
import { digital } from "./digital.js";
import { documents } from "./documents.js";
import { notifications } from "./notifications.js";
import { studio } from "./studio.js";
import { media } from "./media.js";
import { payments, webhook } from "./payments.js";
import { db, env, HttpError, production } from "./core.js";

export const app = express();
if (production) app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use(helmet(), cookieParser());
app.use(
  "/api/v1",
  rateLimit({
    windowMs: 60000,
    limit: 200,
    standardHeaders: "draft-8",
    legacyHeaders: false,
  }),
);
app.post(
  "/api/v1/webhooks/razorpay",
  express.raw({ type: "application/json", limit: "256kb" }),
  webhook,
);
app.use("/api/v1", (req, res, next) => {
  if (
    !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
    req.get("origin") !== new URL(env.APP_URL).origin
  ) {
    res.status(403).json({ error: "Request origin is not allowed" });
    return;
  }
  if (
    req.path.startsWith("/auth") ||
    req.path.startsWith("/admin") ||
    req.cookies.mona_access
  )
    res.set("Cache-Control", "private, no-store");
  next();
});
app.use(express.json({ limit: "12mb" }));
app.get("/api/v1/health", async (_req, res) => {
  await db.$queryRaw`SELECT 1`;
  res.json({ status: "ok" });
});
app.use(
  "/api/v1/auth",
  rateLimit({
    windowMs: 600000,
    limit: 35,
    standardHeaders: "draft-8",
    legacyHeaders: false,
  }),
  auth,
);
app.use("/api/v1/contact", rateLimit({ windowMs: 600000, limit: 5 }));
app.use(
  "/api/v1",
  catalog,
  orders,
  commissions,
  payments,
  media,
  studio,
  documents,
  notifications,
  digital,
  apiDocs,
);
app.use((_req, res) => res.status(404).json({ error: "Not found" }));
const handleError: ErrorRequestHandler = (err, _req, res, _next) => {
  if (res.headersSent) {
    _next(err);
    return;
  }
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  if (err instanceof ZodError) {
    res.status(400).json({
      error: err.issues
        .map((i) => i.path.join(".") + " " + i.message)
        .join("; "),
    });
    return;
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") {
      res.status(409).json({ error: "This record already exists" });
      return;
    }
    if (err.code === "P2025") {
      res.status(404).json({ error: "Record unavailable" });
      return;
    }
  }
  if (err.status === 400 || err.status === 413) {
    res.status(err.status).json({
      error: err.status === 413 ? "Request is too large" : "Malformed request",
    });
    return;
  }
  console.error(
    JSON.stringify({ event: "request_error", type: err.constructor?.name }),
  );
  res.status(500).json({ error: "The studio could not complete this request" });
};
app.use(handleError);
