import { createHmac } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";

const database = process.env.MONA_TEST_DATABASE_URL;
process.env.NODE_ENV = "test";
process.env.DATABASE_URL =
  database || "postgresql://test:test@localhost:5432/test";
process.env.JWT_ACCESS_SECRET = "test-suite-access-signing-secret-only";
process.env.JWT_REFRESH_SECRET = "test-suite-refresh-signing-secret-only";
process.env.OTP_SECRET = "test-suite-verification-secret-only";
process.env.APP_URL = "http://localhost:3000";
process.env.ENABLE_DEV_PAYMENT_SIMULATOR = "true";
process.env.RESEND_API_KEY = "";
process.env.RAZORPAY_WEBHOOK_SECRET = "test-razorpay-webhook-secret";
const { app } = await import("./app.js");
const { db } = await import("./core.js");
const { validSignature } = await import("./payments.js");
const base = "/api/v1";
const origin = process.env.APP_URL;

describe("HTTP boundaries", () => {
  it("requires a matching origin for state changes", async () => {
    await request(app)
      .post(base + "/auth/register")
      .send({})
      .expect(403);
    await request(app)
      .post(base + "/auth/register")
      .set("Origin", origin)
      .send({})
      .expect(400);
  });
  it("requires authentication on customer and admin data endpoints", async () => {
    for (const route of [
      "/orders",
      "/admin/orders",
      "/custom-requests",
      "/wishlist",
    ]) {
      await request(app)
        .get(base + route)
        .expect(401);
    }
  });
  it("validates webhook signatures against the exact unparsed body", async () => {
    const raw = Buffer.from('{"event":"irrelevant","payload":{}}');
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET!;
    const signature = createHmac("sha256", secret).update(raw).digest("hex");
    expect(validSignature(raw, signature, secret)).toBe(true);
    expect(
      validSignature(Buffer.concat([raw, Buffer.from(" ")]), signature, secret),
    ).toBe(false);
    await request(app)
      .post(base + "/webhooks/razorpay")
      .set("Content-Type", "application/json")
      .set("X-Razorpay-Signature", signature)
      .send(raw.toString())
      .expect(200);
    await request(app)
      .post(base + "/webhooks/razorpay")
      .set("Content-Type", "application/json")
      .set("X-Razorpay-Signature", "invalid")
      .send(raw.toString())
      .expect(401);
  });
});
describe.skipIf(!database)("PostgreSQL business workflows", () => {
  const customer = request.agent(app),
    other = request.agent(app),
    studio = request.agent(app);
  const suffix = crypto.randomUUID().slice(0, 8);
  const password = "local-test-password-123";
  const artSlug = "integration-" + suffix;
  const link = (agent: typeof customer, route: string, data: unknown) =>
    agent
      .post(base + route)
      .set("Origin", origin)
      .send(data as Record<string, unknown>);
  let artwork: string;
  beforeAll(async () => {
    const bcrypt = await import("bcryptjs");
    await db.user.create({
      data: {
        email: "studio-" + suffix + "@example.test",
        name: "Test studio",
        phone: "",
        password: await bcrypt.hash(password, 12),
        admin: true,
        verified: true,
      },
    });
    await link(studio, "/auth/login", {
      email: "studio-" + suffix + "@example.test",
      password,
    }).expect(200);
    for (const [index, agent] of [customer, other].entries()) {
      const email = "customer-" + index + "-" + suffix + "@example.test";
      const log = await import("vitest").then(({ vi }) =>
        vi.spyOn(console, "info").mockImplementation(() => {}),
      );
      try {
        await link(agent, "/auth/register", {
          email,
          name: "Test customer",
          phone: "9999999999",
          password,
          confirm: password,
          terms: true,
        }).expect(201);
        const code = String(log.mock.calls.at(-1)?.[3]).match(/\d{6}/)?.[0];
        const verified = await link(agent, "/auth/verify", { email, code });
        expect(verified.status, JSON.stringify(verified.body)).toBe(200);
        await link(agent, "/auth/login", { email, password }).expect(200);
      } finally {
        log.mockRestore();
      }
    }
  }, 20000);
  afterAll(async () => db.$disconnect());
  it("publishes an artwork, prevents overselling and isolates the paid order", async () => {
    await customer.get(base + "/admin/artworks").expect(403);
    const uploaded = await link(studio, "/admin/media", {
      mime: "image/png",
      data: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+FIioAAAAASUVORK5CYII=",
    }).expect(201);
    await customer.get(uploaded.body.image).expect(404);
    const created = await studio
      .put(base + "/admin/artworks/new")
      .set("Origin", origin)
      .send({
        title: "Test canvas",
        slug: artSlug,
        description: "Test only",
        category: "Oil",
        medium: "Oil",
        dimensions: "20 cm",
        image: uploaded.body.image,
        alt: "Test canvas",
        price: 80000,
        stock: 1,
        published: true,
        portfolio: false,
        featured: false,
      })
      .expect(200);
    artwork = created.body.id;
    await customer
      .get(uploaded.body.image)
      .expect("Content-Type", /image\/png/)
      .expect(200);
    const matches = await customer
      .get(base + "/artworks?q=" + encodeURIComponent("Test canvas"))
      .expect(200);
    expect(
      matches.body.items.some((item: { id: string }) => item.id === artwork),
    ).toBe(true);
    const address = {
      name: "Test customer",
      line: "Sample lane",
      city: "Pune",
      state: "Maharashtra",
      pin: "411001",
    };
    const data = {
      checkoutKey: crypto.randomUUID(),
      items: [{ id: artwork, quantity: 1 }],
      address,
    };
    const order = await link(customer, "/orders", data).expect(201);
    const same = await link(customer, "/orders", data).expect(201);
    expect(order.body.id).toBe(same.body.id);
    await link(other, "/orders", {
      ...data,
      checkoutKey: crypto.randomUUID(),
    }).expect(409);
    await link(
      other,
      "/payments/" + order.body.payment.id + "/simulate",
      {},
    ).expect(404);
    await link(
      customer,
      "/payments/" + order.body.payment.id + "/simulate",
      {},
    ).expect(200);
    await link(
      customer,
      "/payments/" + order.body.payment.id + "/simulate",
      {},
    ).expect(409);
    const own = await customer.get(base + "/orders").expect(200);
    expect(own.body[0].status).toBe("CONFIRMED");
    expect((await other.get(base + "/orders").expect(200)).body).toEqual([]);
    const receipt = base + "/invoices/payment/" + order.body.payment.id;
    await customer
      .get(receipt)
      .expect("Content-Type", /application\/pdf/)
      .expect(200);
    await other.get(receipt).expect(404);
    await link(studio, "/admin/orders/" + order.body.id + "/status", {
      status: "PROCESSING",
    }).expect(200);
  });
  it("takes a private commission through quote, advance, revision and final balance", async () => {
    const request = await link(customer, "/custom-requests", {
      title: "Oil portrait",
      type: "Portrait",
      description: "A portrait for a gift",
      delivery: "DIGITAL",
      images: [
        {
          mime: "image/png",
          data: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+FIioAAAAASUVORK5CYII=",
        },
      ],
    }).expect(201);
    const route = "/custom-requests/" + request.body.id;
    const file = route + "/files/" + request.body.attachments[0].id;
    await customer.get(base + file).expect(200);
    await other.get(base + file).expect(404);
    await link(other, route + "/messages", { body: "Unauthorized" }).expect(
      404,
    );
    await link(studio, route + "/messages", { body: "Studio message" }).expect(
      201,
    );
    const quote = await link(studio, route + "/quotations", {
      description: "Oil portrait on canvas",
      total: 500000,
      advance: 200000,
      revisions: 1,
      expiresAt: new Date(Date.now() + 86400000).toISOString(),
    }).expect(201);
    await link(other, "/quotations/" + quote.body.id + "/decision", {
      decision: "ACCEPTED",
    }).expect(404);
    await customer
      .get(base + "/invoices/quotation/" + quote.body.id)
      .expect("Content-Type", /application\/pdf/)
      .expect(200);
    await other.get(base + "/invoices/quotation/" + quote.body.id).expect(404);
    const accepted = await link(
      customer,
      "/quotations/" + quote.body.id + "/decision",
      { decision: "ACCEPTED" },
    ).expect(200);
    const [advance, balance] = ["ADVANCE", "BALANCE"].map(
      (stage) =>
        accepted.body.payments.find((p: { stage: string }) => p.stage === stage)
          .id,
    );
    await link(customer, "/payments/" + balance + "/simulate", {}).expect(409);
    await link(customer, "/payments/" + advance + "/simulate", {}).expect(200);
    await link(studio, route + "/progress", {
      note: "First preview",
      preview: true,
    }).expect(201);
    await link(customer, route + "/approval", {
      approve: false,
      note: "A slightly warmer palette",
    }).expect(200);
    await link(studio, route + "/progress", {
      note: "Updated preview",
      preview: true,
    }).expect(201);
    await link(customer, route + "/approval", {
      approve: false,
      note: "Another change",
    }).expect(409);
    await link(customer, route + "/approval", { approve: true }).expect(200);
    const gateway = "order_" + suffix;
    await db.payment.update({
      where: { id: balance },
      data: { providerOrder: gateway },
    });
    const hook = (amount: number) => {
      const raw = JSON.stringify({
        event: "payment.captured",
        payload: {
          payment: {
            entity: {
              id: "pay_" + suffix,
              order_id: gateway,
              status: "captured",
              currency: "INR",
              amount,
            },
          },
        },
      });
      const signature = createHmac(
        "sha256",
        process.env.RAZORPAY_WEBHOOK_SECRET!,
      )
        .update(raw)
        .digest("hex");
      return customer
        .post(base + "/webhooks/razorpay")
        .set("Content-Type", "application/json")
        .set("X-Razorpay-Signature", signature)
        .send(raw);
    };
    await hook(1).expect(409);
    await hook(300000).expect(200);
    await hook(300000).expect(200);
    const image = {
      mime: "image/png",
      data: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+FIioAAAAASUVORK5CYII=",
    };
    await link(other, route + "/final-file", { image, limit: 1 }).expect(403);
    const fileProduct = await link(studio, route + "/final-file", {
      image,
      limit: 1,
    }).expect(201);
    await link(other, "/digital-downloads/" + fileProduct.body.id, {}).expect(
      404,
    );
    const download = await link(
      customer,
      "/digital-downloads/" + fileProduct.body.id,
      {},
    ).expect(200);
    await other.get(download.body.url).expect(404);
    await customer
      .get(download.body.url)
      .expect("Content-Type", /image\/png/)
      .expect(200);
    await customer.get(download.body.url).expect(409);

    await link(studio, route + "/delivery", { status: "DELIVERED" }).expect(
      200,
    );
  });

  it("returns stock when an unpaid reservation expires", async () => {
    const art = await db.artwork.findUniqueOrThrow({ where: { id: artwork } });
    const unreserved = await db.artwork.create({
      data: {
        slug: art.slug + "-expiry",
        title: art.title + " expiry",
        description: art.description,
        category: art.category,
        medium: art.medium,
        dimensions: art.dimensions,
        image: art.image,
        alt: art.alt,
        price: art.price,
        published: true,
        stock: 1,
      },
    });
    const result = await link(customer, "/orders", {
      checkoutKey: crypto.randomUUID(),
      items: [{ id: unreserved.id, quantity: 1 }],
      address: {
        name: "Test customer",
        line: "Sample lane",
        city: "Pune",
        state: "Maharashtra",
        pin: "411001",
      },
    }).expect(201);
    const { expireReservations } = await import("./orders.js");
    await expireReservations(new Date(Date.now() + 31 * 60 * 1000));
    await expireReservations(new Date(Date.now() + 31 * 60 * 1000));
    expect(
      (await db.order.findUnique({ where: { id: result.body.id } }))?.status,
    ).toBe("CANCELLED");
    expect(
      (await db.artwork.findUnique({ where: { id: unreserved.id } }))?.stock,
    ).toBe(1);
  });
});
