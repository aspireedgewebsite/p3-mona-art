import { Router } from "express";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { z } from "zod";
import { actor, db, requireValue } from "./core.js";

export const documents = Router();
const uuid = z.uuid();
const safe = (value: string) => value.replace(/[^\x20-\x7E]/g, " ").trim();
const amount = (minor: number) => "INR " + (minor / 100).toFixed(2);
async function documentPdf(title: string, number: string, lines: string[]) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(title + " " + number);
  pdf.setAuthor("Mona Art Studio");
  const serif = await pdf.embedFont(StandardFonts.TimesRoman);
  const sans = await pdf.embedFont(StandardFonts.Helvetica);
  const brown = rgb(0.28, 0.22, 0.18);
  let page = pdf.addPage([595, 842]);
  let y = 725;
  function header() {
    page.drawText("Mona Art", {
      x: 52,
      y: 781,
      size: 30,
      font: serif,
      color: brown,
    });
    page.drawText(safe(title + "  /  " + number), {
      x: 53,
      y: 751,
      size: 12,
      font: sans,
      color: brown,
    });
    page.drawLine({
      start: { x: 52, y: 738 },
      end: { x: 543, y: 738 },
      color: rgb(0.69, 0.57, 0.39),
      thickness: 0.7,
    });
  }
  header();
  for (const line of lines) {
    const chunks = safe(line).match(/.{1,78}(?:\s|$)|.{1,78}/g) || [""];
    for (const chunk of chunks) {
      if (y < 55) {
        page = pdf.addPage([595, 842]);
        header();
        y = 725;
      }
      page.drawText(chunk.trim(), {
        x: 53,
        y,
        size: 11,
        font: sans,
        color: brown,
      });
      y -= 17;
    }
  }
  return Buffer.from(await pdf.save());
}
const snapshot = z.object({ title: z.string(), lines: z.array(z.string()) });
async function sendDocument(
  res: import("express").Response,
  source: string,
  title: string,
  lines: string[],
) {
  const record = await db.invoice.upsert({
    where: { source },
    create: { source, snapshot: { title, lines } },
    update: {},
  });
  const saved = snapshot.parse(record.snapshot);
  const number = "MA-DOC-" + String(record.number).padStart(6, "0");
  res
    .set("Cache-Control", "private, no-store")
    .attachment(number + ".pdf")
    .type("application/pdf")
    .send(await documentPdf(saved.title, number, saved.lines));
}
documents.get("/invoices/payment/:id", async (req, res) => {
  const user = await actor(req);
  const id = uuid.parse(req.params.id);
  const payment = requireValue(
    await db.payment.findFirst({
      where: {
        id,
        paidAt: { not: null },
        OR: user.admin
          ? undefined
          : [
              { order: { userId: user.id } },
              { quotation: { request: { userId: user.id } } },
            ],
      },
      include: {
        order: { include: { user: true, items: true } },
        quotation: { include: { request: { include: { user: true } } } },
      },
    }),
  );
  const customer = requireValue(
    payment.order?.user ?? payment.quotation?.request.user,
  );
  const title =
    payment.stage === "ADVANCE"
      ? "Advance payment receipt"
      : payment.stage === "BALANCE"
        ? "Balance payment receipt"
        : "Artwork payment receipt";
  const entries = payment.order?.items.map(
    (item) =>
      item.quantity +
      " × " +
      item.title +
      "  " +
      amount(item.unitPrice * item.quantity),
  ) ?? [payment.quotation?.request.title ?? "Custom artwork"];
  if (payment.order)
    entries.push("Shipping: " + amount(payment.order.shipping));
  await sendDocument(res, "pay:" + id, title, [
    "Customer: " + customer.name,
    "Email: " + customer.email,
    "Paid: " + payment.paidAt!.toISOString().slice(0, 10),
    "",
    ...entries,
    "",
    "Total received: " + amount(payment.amount),
    "Payment reference: " + payment.captureId,
  ]);
});
documents.get("/invoices/quotation/:id", async (req, res) => {
  const user = await actor(req);
  const id = uuid.parse(req.params.id);
  const quote = requireValue(
    await db.quotation.findFirst({
      where: { id, request: user.admin ? undefined : { userId: user.id } },
      include: { request: { include: { user: true } } },
    }),
  );
  await sendDocument(res, "quote:" + id, "Commission quotation", [
    "Prepared for: " + quote.request.user.name,
    "Artwork: " + quote.request.title,
    "Issued: " + quote.createdAt.toISOString().slice(0, 10),
    "Expires: " + quote.expiresAt.toISOString().slice(0, 10),
    "",
    ...quote.description.split("\n"),
    "",
    "Total: " + amount(quote.total),
    "Advance: " + amount(quote.advance),
    "Balance: " + amount(quote.total - quote.advance),
    "Included revisions: " + quote.revisions,
  ]);
});
