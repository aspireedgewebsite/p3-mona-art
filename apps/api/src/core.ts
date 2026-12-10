import dotenv from "dotenv";
import { PrismaClient } from "@prisma/client";
import { createHash, randomBytes } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import type { Request, Response } from "express";
import { z } from "zod";

dotenv.config({ path: "../../.env", quiet: true });
dotenv.config({ quiet: true });
export const env = z
  .object({
    NODE_ENV: z.string().default("development"),
    DATABASE_URL: z.string().min(1),
    APP_URL: z.url().default("http://localhost:3000"),
    PORT: z.coerce.number().default(4000),
    JWT_ACCESS_SECRET: z.string().min(32),
    JWT_REFRESH_SECRET: z.string().min(32),
    OTP_SECRET: z.string().min(32),
    ENABLE_DEV_PAYMENT_SIMULATOR: z.enum(["true", "false"]).default("false"),
    RESEND_API_KEY: z.string().optional(),
    EMAIL_FROM: z.string().optional(),
    PAYMENT_ENVIRONMENT: z.enum(["sandbox", "live"]).default("sandbox"),
    RAZORPAY_KEY_ID: z.string().optional(),
    RAZORPAY_KEY_SECRET: z.string().optional(),
    RAZORPAY_WEBHOOK_SECRET: z.string().optional(),
  })
  .parse(process.env);
if (
  env.RAZORPAY_KEY_ID &&
  !env.RAZORPAY_KEY_ID.startsWith(
    env.PAYMENT_ENVIRONMENT === "sandbox" ? "rzp_test_" : "rzp_live_",
  )
) {
  throw new Error("The Razorpay key does not match PAYMENT_ENVIRONMENT");
}
export const production = env.NODE_ENV === "production";
if (
  production &&
  (env.ENABLE_DEV_PAYMENT_SIMULATOR === "true" ||
    !env.RESEND_API_KEY ||
    !env.EMAIL_FROM ||
    !env.APP_URL.startsWith("https://"))
)
  throw new Error(
    "Production requires HTTPS and transactional email, with simulation disabled",
  );
export const db = new PrismaClient();
export const digest = (s: string) =>
  createHash("sha256").update(s).digest("hex");
export const token = () => randomBytes(32).toString("base64url");
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export function requireValue<T>(
  value: T | null | undefined,
  message = "Record unavailable",
): T {
  if (value == null) throw new HttpError(404, message);
  return value;
}
const secret = new TextEncoder().encode(env.JWT_ACCESS_SECRET);
const cookies = {
  httpOnly: true,
  secure: production,
  sameSite: "lax" as const,
  path: "/",
};
export const refreshDigest = (value: string) =>
  digest(env.JWT_REFRESH_SECRET + value);
export async function setSession(
  res: Response,
  userId: string,
  id: string,
  value: string,
) {
  const access = await new SignJWT({ sid: id })
    .setSubject(userId)
    .setProtectedHeader({ alg: "HS256" })
    .setAudience("mona-api")
    .setExpirationTime("15m")
    .sign(secret);
  res.cookie("mona_access", access, { ...cookies, maxAge: 900000 });
  res.cookie("mona_refresh", value, { ...cookies, maxAge: 604800000 });
}
export function clearSession(res: Response) {
  for (const name of ["mona_access", "mona_refresh"])
    res.clearCookie(name, cookies);
}
export async function actor(req: Request, admin = false) {
  const claims = await jwtVerify(req.cookies.mona_access ?? "", secret, {
    algorithms: ["HS256"],
    audience: "mona-api",
  }).catch(() => null);
  if (!claims?.payload.sub || typeof claims.payload.sid !== "string")
    throw new HttpError(401, "Please sign in");
  const session = await db.session.findFirst({
    where: {
      id: claims.payload.sid,
      userId: claims.payload.sub,
      expiresAt: { gt: new Date() },
    },
    include: { user: true },
  });
  if (!session?.user.verified) throw new HttpError(401, "Please sign in");
  if (admin && !session.user.admin)
    throw new HttpError(403, "Studio access required");
  return session.user;
}
export async function email(to: string, subject: string, message: string) {
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) {
    if (!production) console.info("[development mail]", to, subject, message);
    return;
  }
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + env.RESEND_API_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ from: env.EMAIL_FROM, to, subject, text: message }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok)
    throw new HttpError(502, "Email delivery is temporarily unavailable");
}
