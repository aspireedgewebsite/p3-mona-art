import bcrypt from "bcryptjs";
import { z } from "zod";
import { db } from "./core.js";
try {
  const email = z.email().parse(process.env.ADMIN_EMAIL).toLowerCase();
  const password = z
    .string()
    .min(16)
    .refine((s) => Buffer.byteLength(s) <= 72)
    .parse(process.env.ADMIN_INITIAL_PASSWORD);
  await db.user.create({
    data: {
      name: "Mona Art Studio",
      email,
      phone: "",
      password: await bcrypt.hash(password, 12),
      verified: true,
      admin: true,
    },
  });
  console.info("Studio administrator created");
} finally {
  await db.$disconnect();
}
