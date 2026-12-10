import { Router } from "express";
import { randomInt } from "node:crypto";
import bcrypt from "bcryptjs";
import { z } from "zod";
import {
  actor,
  clearSession,
  db,
  digest,
  email,
  env,
  HttpError,
  refreshDigest,
  setSession,
  token,
} from "./core.js";

export const auth = Router();
const address = z.email().trim().toLowerCase();
const password = z
  .string()
  .min(12)
  .max(72)
  .refine((value) => Buffer.byteLength(value) <= 72);
const codeDigest = (id: string, purpose: string, code: string) =>
  digest(env.OTP_SECRET + id + purpose + code);
async function sendCode(user: { id: string; email: string }, purpose: string) {
  const code = String(randomInt(100000, 1000000));
  const data = {
    digest: codeDigest(user.id, purpose, code),
    expiresAt: new Date(Date.now() + 600000),
  };
  await db.emailVerification.upsert({
    where: { userId_purpose: { userId: user.id, purpose } },
    create: { userId: user.id, purpose, ...data },
    update: data,
  });
  await email(
    user.email,
    "Mona Art verification code",
    "Your code is " + code + ". It expires in 10 minutes.",
  );
}
auth.post("/register", async (req, res) => {
  const input = z
    .object({
      email: address,
      name: z.string().trim().min(2).max(100),
      phone: z.string().regex(/^\+?[\d -]{8,18}$/),
      password,
      confirm: z.string(),
      terms: z.literal(true),
    })
    .refine((data) => data.password === data.confirm, {
      message: "Passwords must match",
    })
    .parse(req.body);
  const user = await db.user.create({
    data: {
      email: input.email,
      name: input.name,
      phone: input.phone,
      password: await bcrypt.hash(input.password, 12),
    },
  });
  await sendCode(user, "verify");
  res.status(201).json({ ok: true });
});
for (const [route, purpose] of [
  ["resend", "verify"],
  ["forgot", "reset"],
]) {
  auth.post("/" + route, async (req, res) => {
    const user = await db.user.findUnique({
      where: { email: address.parse(req.body.email) },
    });
    if (user && (purpose === "reset" || !user.verified))
      await sendCode(user, purpose);
    res.json({ ok: true });
  });
}
for (const [route, purpose] of [
  ["verify", "verify"],
  ["reset", "reset"],
]) {
  auth.post("/" + route, async (req, res) => {
    const input = z
      .object({
        email: address,
        code: z.string().regex(/^\d{6}$/),
        password: purpose === "reset" ? password : z.undefined().optional(),
      })
      .parse(req.body);
    const user = await db.user.findUnique({ where: { email: input.email } });
    if (!user) throw new HttpError(400, "Invalid or expired code");
    const nextPassword = input.password
      ? await bcrypt.hash(input.password, 12)
      : undefined;
    await db.$transaction(async (tx) => {
      const used = await tx.emailVerification.deleteMany({
        where: {
          userId: user.id,
          purpose,
          digest: codeDigest(user.id, purpose, input.code),
          expiresAt: { gt: new Date() },
        },
      });
      if (!used.count) throw new HttpError(400, "Invalid or expired code");
      await tx.user.update({
        where: { id: user.id },
        data: nextPassword ? { password: nextPassword } : { verified: true },
      });
      if (nextPassword)
        await tx.session.deleteMany({ where: { userId: user.id } });
    });
    res.json({ ok: true });
  });
}
auth.post("/login", async (req, res) => {
  const input = z
    .object({ email: address, password: z.string().max(72) })
    .parse(req.body);
  const user = await db.user.findUnique({ where: { email: input.email } });
  if (!user || !(await bcrypt.compare(input.password, user.password)))
    throw new HttpError(401, "Invalid email or password");
  if (!user.verified) throw new HttpError(403, "Verify your email to continue");
  if (
    user.admin &&
    (process.env.NODE_ENV === "production" || env.RESEND_API_KEY)
  ) {
    await sendCode(user, "studio");
    res.json({ challenge: true });
    return;
  }
  await login(res, user.id);
});
auth.post("/studio-verify", async (req, res) => {
  const input = z
    .object({ email: address, code: z.string().regex(/^\d{6}$/) })
    .parse(req.body);
  const user = await db.user.findUnique({
    where: { email: input.email, admin: true, verified: true },
  });
  if (!user) throw new HttpError(400, "Invalid or expired code");
  const used = await db.emailVerification.deleteMany({
    where: {
      userId: user.id,
      purpose: "studio",
      digest: codeDigest(user.id, "studio", input.code),
      expiresAt: { gt: new Date() },
    },
  });
  if (!used.count) throw new HttpError(400, "Invalid or expired code");
  await login(res, user.id);
});
async function login(res: import("express").Response, userId: string) {
  const value = token();
  const session = await db.session.create({
    data: {
      userId,
      digest: refreshDigest(value),
      expiresAt: new Date(Date.now() + 604800000),
    },
  });
  await setSession(res, userId, session.id, value);
  res.json({ ok: true });
}
auth.post("/refresh", async (req, res) => {
  const old = refreshDigest(req.cookies.mona_refresh ?? "");
  const value = token();
  const session = await db.$transaction(async (tx) => {
    const found = await tx.session.findUnique({
      where: { digest: old, expiresAt: { gt: new Date() } },
    });
    if (!found) throw new HttpError(401, "Session expired");
    const changed = await tx.session.updateMany({
      where: { id: found.id, digest: old },
      data: { digest: refreshDigest(value) },
    });
    if (!changed.count) throw new HttpError(401, "Session expired");
    return found;
  });
  await setSession(res, session.userId, session.id, value);
  res.json({ ok: true });
});
auth.post("/logout", async (req, res) => {
  if (req.cookies.mona_refresh)
    await db.session.deleteMany({
      where: { digest: refreshDigest(req.cookies.mona_refresh) },
    });
  clearSession(res);
  res.json({ ok: true });
});
auth.get("/me", async (req, res) => {
  const { id, name, email, admin, phone } = await actor(req);
  res.json({ id, name, email, admin, phone });
});
