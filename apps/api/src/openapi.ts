import { Router } from "express";

export const apiDocs = Router();
type Access = "public" | "session" | "studio" | "webhook";
type Endpoint = [
  method: "get" | "post" | "put",
  path: string,
  summary: string,
  access: Access,
];
const endpoints: Endpoint[] = [
  ["get", "/health", "Check PostgreSQL connectivity", "public"],
  ["post", "/auth/register", "Register a customer", "public"],
  ["post", "/auth/verify", "Verify an email code", "public"],
  ["post", "/auth/resend", "Send another verification code", "public"],
  ["post", "/auth/login", "Sign in or start a studio challenge", "public"],
  [
    "post",
    "/auth/studio-verify",
    "Verify the studio email challenge",
    "public",
  ],
  ["post", "/auth/forgot", "Request a password-reset code", "public"],
  ["post", "/auth/reset", "Reset a password", "public"],
  ["post", "/auth/refresh", "Rotate the refresh credential", "session"],
  ["post", "/auth/logout", "End the session", "session"],
  ["get", "/auth/me", "Read the current account", "session"],
  ["get", "/artworks", "Search published artwork", "public"],
  ["get", "/artworks/{slug}", "Read a published artwork", "public"],
  ["get", "/wishlist", "Read the customer wishlist", "session"],
  ["put", "/wishlist/{id}", "Save or remove a wishlist entry", "session"],
  ["get", "/orders", "Read customer orders", "session"],
  ["post", "/orders", "Reserve stock and create an order", "session"],
  ["post", "/orders/{id}/cancel", "Cancel an unpaid reservation", "session"],
  ["get", "/custom-requests", "Read accessible commissions", "session"],
  ["post", "/custom-requests", "Submit a commission", "session"],
  [
    "get",
    "/custom-requests/{id}/files/{file}",
    "Read an authorized private image",
    "session",
  ],
  [
    "post",
    "/custom-requests/{id}/messages",
    "Send a private message",
    "session",
  ],
  [
    "post",
    "/custom-requests/{id}/quotations",
    "Send a commission quotation",
    "studio",
  ],
  [
    "post",
    "/quotations/{id}/decision",
    "Decide on an active quotation",
    "session",
  ],
  [
    "post",
    "/custom-requests/{id}/progress",
    "Post a studio progress update",
    "studio",
  ],
  [
    "post",
    "/custom-requests/{id}/approval",
    "Approve a preview or request a revision",
    "session",
  ],
  [
    "post",
    "/custom-requests/{id}/delivery",
    "Update commission delivery status",
    "studio",
  ],
  [
    "post",
    "/custom-requests/{id}/final-file",
    "Release paid digital commission artwork",
    "studio",
  ],
  [
    "post",
    "/digital-downloads/{id}",
    "Create a short-lived download link",
    "session",
  ],
  [
    "get",
    "/digital-downloads/file/{token}",
    "Redeem a single-use download link",
    "session",
  ],
  ["post", "/payments/{id}/start", "Start a payable gateway order", "session"],
  [
    "post",
    "/payments/{id}/simulate",
    "Confirm a development payment",
    "session",
  ],
  [
    "post",
    "/webhooks/razorpay",
    "Verify and settle a signed capture",
    "webhook",
  ],
  ["get", "/invoices/payment/{id}", "Download a payment receipt", "session"],
  [
    "get",
    "/invoices/quotation/{id}",
    "Download a quotation document",
    "session",
  ],
  ["get", "/notifications", "Read notifications", "session"],
  [
    "post",
    "/notifications/{id}/read",
    "Mark a notification as read",
    "session",
  ],
  ["get", "/cms/{key}", "Read published page content", "public"],
  ["post", "/contact", "Email the studio a public enquiry", "public"],
  ["get", "/media/{id}", "Retrieve a public artwork image", "public"],
  ["get", "/admin/artworks", "List studio artwork", "studio"],
  ["put", "/admin/artworks/{id}", "Save or publish an artwork", "studio"],
  ["post", "/admin/media", "Upload artwork imagery", "studio"],
  ["put", "/admin/cms/{key}", "Publish website content", "studio"],
  ["get", "/admin/orders", "List studio orders", "studio"],
  ["post", "/admin/orders/{id}/status", "Advance order fulfilment", "studio"],
  ["get", "/admin/customers", "List customer accounts", "studio"],
  ["get", "/admin/analytics", "Read internal finance totals", "studio"],
  ["get", "/admin/expenses", "Read studio expenses", "studio"],
  ["post", "/admin/expenses", "Record a studio expense", "studio"],
  ["get", "/admin/expenses.csv", "Export expenses as CSV", "studio"],
];
const paths: Record<string, Record<string, unknown>> = {};
for (const [method, path, summary, access] of endpoints) {
  const parameters = Array.from(path.matchAll(/\{([^}]+)\}/g), (match) => ({
    name: match[1],
    in: "path",
    required: true,
    schema: { type: "string" },
  }));
  if (path === "/artworks")
    for (const name of ["q", "category", "sort", "page", "shop"])
      parameters.push({
        name,
        in: "query",
        required: false,
        schema: { type: name === "page" ? "integer" : "string" },
      });
  const requiresOrigin = method !== "get" && access !== "webhook";
  if (requiresOrigin)
    parameters.push({
      name: "Origin",
      in: "header",
      required: true,
      schema: { type: "string" },
    });
  const response = path.includes("/invoices/")
    ? "application/pdf"
    : path.endsWith(".csv")
      ? "text/csv"
      : path.includes("/files/") ||
          path.startsWith("/media/") ||
          path.includes("/file/")
        ? "application/octet-stream"
        : "application/json";
  paths[path] ??= {};
  paths[path][method] = {
    summary,
    parameters,
    tags: [access === "studio" ? "Mona Art Studio" : path.split("/")[1]],
    security:
      access === "public"
        ? []
        : [
            {
              [access === "webhook"
                ? "RazorpaySignature"
                : path === "/auth/refresh" || path === "/auth/logout"
                  ? "RefreshCookie"
                  : "SessionCookie"]: [],
            },
          ],
    ...(requiresOrigin
      ? {
          requestBody: {
            content: { "application/json": { schema: { type: "object" } } },
          },
        }
      : {}),
    responses: {
      "2XX": {
        description: "Request succeeded",
        content: {
          [response]: {
            schema:
              response === "application/json"
                ? {}
                : { type: "string", format: "binary" },
          },
        },
      },
      "4XX": { description: "Validation, authorization or state conflict" },
      "5XX": { description: "Studio or provider unavailable" },
    },
  };
}
apiDocs.get("/openapi.json", (_req, res) =>
  res.json({
    openapi: "3.1.0",
    info: { title: "Mona Art API", version: "1.0.0" },
    servers: [{ url: "/api/v1" }],
    paths,
    components: {
      securitySchemes: {
        SessionCookie: { type: "apiKey", in: "cookie", name: "mona_access" },
        RefreshCookie: { type: "apiKey", in: "cookie", name: "mona_refresh" },
        RazorpaySignature: {
          type: "apiKey",
          in: "header",
          name: "X-Razorpay-Signature",
        },
      },
    },
  }),
);
