"use client";
import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import Image from "next/image";
import { Inbox, Operations } from "./operations";
import { send, refreshSession, money, type Artwork } from "./data";
import { errorText, Notice, toPhoto } from "./workflows";

type Payment = {
  id: string;
  stage: string;
  amount: number;
  paidAt: string | null;
};
type Quote = {
  id: string;
  description: string;
  status: string;
  total: number;
  advance: number;
  revisions: number;
  expiresAt: string;
  payments: Payment[];
};
type History = { id: string; status: string; createdAt: string };
type RequestRecord = {
  id: string;
  title: string;
  status: string;
  details: Record<string, string | boolean>;
  finalArtwork?: { id: string } | null;
  attachments: { id: string; mime: string }[];
  quotations: Quote[];
  progress: { id: string; note: string; attachmentId: string }[];
  messages: { id: string; studio: boolean; body: string }[];
  history: History[];
};
type Order = {
  id: string;
  status: string;
  total: number;
  tracking?: string;
  payment: Payment;
  items: { id: string; title: string; quantity: number }[];
  history: History[];
};
type Viewer = { id: string; name: string; admin: boolean };
type Action = (path: string, body?: unknown, method?: string) => Promise<void>;
const orderNext: Record<string, string> = {
  CONFIRMED: "PROCESSING",
  PROCESSING: "READY_FOR_DISPATCH",
  READY_FOR_DISPATCH: "SHIPPED",
  SHIPPED: "OUT_FOR_DELIVERY",
  OUT_FOR_DELIVERY: "DELIVERED",
};
const human = (status: string) => status.replaceAll("_", " ").toLowerCase();
let checkoutScript: Promise<void> | undefined;
type CheckoutWindow = Window & {
  Razorpay?: new (config: Record<string, unknown>) => { open: () => void };
};
function loadGateway() {
  if ((window as CheckoutWindow).Razorpay) return Promise.resolve();
  checkoutScript ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve();
    script.onerror = () => {
      checkoutScript = undefined;
      script.remove();
      reject(new Error("Could not load the payment gateway"));
    };
    document.head.append(script);
  });
  return checkoutScript;
}
function Pay({ payment, action }: { payment: Payment; action: Action }) {
  const [dev, setDev] = useState(false),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  async function open() {
    setBusy(true);
    setMessage("");
    try {
      const data = await send<{
        simulated: boolean;
        key: string;
        orderId: string;
        amount: number;
        currency: string;
      }>("/payments/" + payment.id + "/start", {});
      if (data.simulated) {
        setDev(true);
        return;
      }
      await loadGateway();
      const Checkout = (window as CheckoutWindow).Razorpay;
      if (!Checkout) throw new Error("Checkout is unavailable");
      new Checkout({
        key: data.key,
        order_id: data.orderId,
        amount: data.amount,
        currency: data.currency,
        name: "Mona Art",
        handler: () =>
          setMessage("Payment submitted. Reload when the gateway confirms it."),
      }).open();
    } catch (e) {
      setMessage(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button className="button" disabled={busy} onClick={open}>
        Pay {money(payment.amount)}
      </button>
      {dev && (
        <button
          className="button outline"
          onClick={() =>
            void action("/payments/" + payment.id + "/simulate", {})
          }
        >
          Confirm development-only payment
        </button>
      )}
      <Notice message={message} />
    </>
  );
}
function Timeline({ history }: { history: History[] }) {
  return (
    <ol className="history">
      {history.map((item) => (
        <li key={item.id}>
          {human(item.status)} ·{" "}
          <time dateTime={item.createdAt}>
            {new Date(item.createdAt).toLocaleDateString("en-IN")}
          </time>
        </li>
      ))}
    </ol>
  );
}
function Orders({
  orders,
  studio,
  action,
}: {
  orders: Order[];
  studio: boolean;
  action: Action;
}) {
  return (
    <>
      <h2>Orders</h2>
      {!orders.length && <p>No orders yet.</p>}
      {orders.map((order) => (
        <article className="panel" key={order.id}>
          <h3>Order {order.id.slice(0, 8).toUpperCase()}</h3>
          <p>
            {money(order.total)} · {human(order.status)}
          </p>
          {order.items.map((item) => (
            <p key={item.id}>
              {item.title} × {item.quantity}
            </p>
          ))}
          {order.tracking && <p>Tracking number {order.tracking}</p>}
          {order.payment.paidAt && (
            <p>
              <a
                className="textLink"
                href={"/api/v1/invoices/payment/" + order.payment.id}
              >
                Download payment receipt
              </a>
            </p>
          )}
          <details>
            <summary>Order history</summary>
            <Timeline history={order.history} />
          </details>
          {!studio && order.status === "PENDING_PAYMENT" && (
            <div className="flow">
              <Pay payment={order.payment} action={action} />
              <button
                className="button outline"
                onClick={() =>
                  void action("/orders/" + order.id + "/cancel", {})
                }
              >
                Cancel unpaid order
              </button>
            </div>
          )}
          {studio && orderNext[order.status] && (
            <form
              className="form"
              onSubmit={(e) => {
                e.preventDefault();
                void action("/admin/orders/" + order.id + "/status", {
                  status: orderNext[order.status],
                  tracking:
                    new FormData(e.currentTarget).get("tracking") || undefined,
                });
              }}
            >
              {orderNext[order.status] === "SHIPPED" && (
                <label>
                  Tracking number
                  <input name="tracking" required />
                </label>
              )}
              <button className="button">
                Mark {human(orderNext[order.status])}
              </button>
            </form>
          )}
        </article>
      ))}
    </>
  );
}
function RequestCard({
  record,
  studio,
  action,
}: {
  record: RequestRecord;
  studio: boolean;
  action: Action;
}) {
  const [message, setMessage] = useState("");
  const base = "/custom-requests/" + record.id;
  const imageUrl = (id: string) => "/api/v1" + base + "/files/" + id;
  const quoteForm = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    void action(base + "/quotations", {
      description: data.get("description"),
      total: Math.round(Number(data.get("total")) * 100),
      advance: Math.round(Number(data.get("advance")) * 100),
      revisions: Number(data.get("revisions")),
      expiresAt: new Date(
        String(data.get("expiry")) + "T23:59:59+05:30",
      ).toISOString(),
    });
  };
  async function progress(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setMessage("");
    const data = new FormData(e.currentTarget);
    const file = data.get("image");
    try {
      await action(base + "/progress", {
        note: data.get("note"),
        preview: data.get("preview") === "on",
        image:
          file instanceof File && file.size ? await toPhoto(file) : undefined,
      });
    } catch (err) {
      setMessage(errorText(err));
    }
  }
  return (
    <article className="panel">
      <h3>{record.title}</h3>
      <p>
        {human(record.status)} · {record.id.slice(0, 8).toUpperCase()}
      </p>
      <details>
        <summary>Request details and history</summary>
        <dl>
          {Object.entries(record.details).map(([key, value]) => (
            <div key={key}>
              <dt className="quiet">{key}</dt>
              <dd>
                {typeof value === "boolean" ? (value ? "Yes" : "No") : value}
              </dd>
            </div>
          ))}
        </dl>
        <Timeline history={record.history} />
      </details>
      {!!record.attachments.length && (
        <div className="flow">
          {record.attachments.map((file, i) => (
            <a key={file.id} href={imageUrl(file.id)}>
              <Image
                unoptimized
                width={110}
                height={86}
                className="miniPhoto"
                src={imageUrl(file.id)}
                alt={"Private request image " + (i + 1)}
              />
            </a>
          ))}
        </div>
      )}
      {record.quotations.map((quote) => (
        <div className="panel" key={quote.id}>
          <h3>Quotation</h3>
          <p className="pre">{quote.description}</p>
          <p>
            {human(quote.status)} · {money(quote.total)} total ·{" "}
            {money(quote.advance)} advance
          </p>
          <p>
            <a
              className="textLink"
              href={"/api/v1/invoices/quotation/" + quote.id}
            >
              Download quotation
            </a>
          </p>
          {quote.payments
            .filter((payment) => payment.paidAt)
            .map((payment) => (
              <p key={payment.id}>
                <a
                  className="textLink"
                  href={"/api/v1/invoices/payment/" + payment.id}
                >
                  Download {human(payment.stage)} receipt
                </a>
              </p>
            ))}
          <p>
            {quote.revisions} included revisions · Expires{" "}
            {new Date(quote.expiresAt).toLocaleDateString("en-IN")}
          </p>
          {!studio &&
            quote.status === "SENT" &&
            new Date(quote.expiresAt) > new Date() && (
              <div className="flow">
                {["ACCEPTED", "DECLINED", "CHANGES_REQUESTED"].map(
                  (decision) => (
                    <button
                      key={decision}
                      className="button outline"
                      onClick={() =>
                        void action("/quotations/" + quote.id + "/decision", {
                          decision,
                        })
                      }
                    >
                      {
                        {
                          ACCEPTED: "Accept",
                          DECLINED: "Decline",
                          CHANGES_REQUESTED: "Request changes",
                        }[decision]
                      }
                    </button>
                  ),
                )}
              </div>
            )}
          {!studio &&
            quote.status === "ACCEPTED" &&
            quote.payments
              .filter(
                (payment) =>
                  !payment.paidAt &&
                  ((payment.stage === "ADVANCE" &&
                    record.status === "ADVANCE_DUE") ||
                    (payment.stage === "BALANCE" &&
                      record.status === "BALANCE_DUE")),
              )
              .map((payment) => (
                <Pay key={payment.id} payment={payment} action={action} />
              ))}
        </div>
      ))}
      {studio &&
        ["SUBMITTED", "QUOTED", "DECLINED", "CHANGES_REQUESTED"].includes(
          record.status,
        ) && (
          <details>
            <summary>Send quotation</summary>
            <form className="form" onSubmit={quoteForm}>
              <label>
                Artwork description and terms
                <textarea name="description" required />
              </label>
              <label>
                Total (INR)
                <input
                  name="total"
                  type="number"
                  min="0.02"
                  step=".01"
                  required
                />
              </label>
              <label>
                Advance (INR)
                <input
                  name="advance"
                  type="number"
                  min="0.01"
                  step=".01"
                  required
                />
              </label>
              <label>
                Included revisions
                <input
                  name="revisions"
                  type="number"
                  min="0"
                  max="20"
                  defaultValue="2"
                  required
                />
              </label>
              <label>
                Expiry date
                <input name="expiry" type="date" required />
              </label>
              <button className="button">Send quotation</button>
            </form>
          </details>
        )}
      {record.progress.map((entry) => (
        <p key={entry.id} className="pre">
          {entry.note}{" "}
          {entry.attachmentId && (
            <a className="textLink" href={imageUrl(entry.attachmentId)}>
              Open preview
            </a>
          )}
        </p>
      ))}
      {studio &&
        ["IN_PRODUCTION", "PREVIEW_READY", "REVISION_REQUESTED"].includes(
          record.status,
        ) && (
          <details>
            <summary>Add progress update</summary>
            <form className="form" onSubmit={progress}>
              <label>
                Studio note
                <textarea name="note" required />
              </label>
              <label>
                Preview image
                <input
                  name="image"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                />
              </label>
              <label>
                <input name="preview" type="checkbox" /> Ready for customer
                approval
              </label>
              <button className="button">Post update</button>
            </form>
          </details>
        )}
      {!studio && record.status === "PREVIEW_READY" && (
        <>
          <button
            className="button"
            onClick={() => void action(base + "/approval", { approve: true })}
          >
            Approve final artwork
          </button>
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault();
              void action(base + "/approval", {
                approve: false,
                note: new FormData(e.currentTarget).get("note"),
              });
            }}
          >
            <label>
              Requested changes
              <textarea name="note" required />
            </label>
            <button className="button outline">Request revision</button>
          </form>
        </>
      )}
      {studio && ["PAID", "DISPATCHED"].includes(record.status) && (
        <button
          className="button"
          onClick={() =>
            void action(base + "/delivery", {
              status: record.status === "PAID" ? "DISPATCHED" : "DELIVERED",
            })
          }
        >
          Mark {record.status === "PAID" ? "dispatched" : "delivered"}
        </button>
      )}
      {record.details.delivery === "DIGITAL" &&
        ["PAID", "DISPATCHED", "DELIVERED"].includes(record.status) && (
          <div className="panel">
            <h3>Digital delivery</h3>
            {studio && !record.finalArtwork && (
              <form
                className="form"
                onSubmit={async (event) => {
                  event.preventDefault();
                  const fields = new FormData(event.currentTarget);
                  const image = fields.get("image");
                  if (!(image instanceof File)) return;
                  try {
                    await action(base + "/final-file", {
                      image: await toPhoto(image),
                      limit: Number(fields.get("limit")),
                    });
                  } catch (error) {
                    setMessage(errorText(error));
                  }
                }}
              >
                <label>
                  Final digital artwork
                  <input
                    name="image"
                    type="file"
                    required
                    accept="image/jpeg,image/png,image/webp"
                  />
                </label>
                <label>
                  Download limit
                  <input
                    name="limit"
                    type="number"
                    required
                    min="1"
                    max="30"
                    defaultValue="10"
                  />
                </label>
                <button className="button">Release digital artwork</button>
              </form>
            )}
            {studio && record.finalArtwork && (
              <p>Digital artwork released to customer.</p>
            )}
            {!studio && record.finalArtwork && (
              <button
                className="button"
                onClick={() => {
                  const id = record.finalArtwork?.id;
                  if (id)
                    void send<{ url: string }>("/digital-downloads/" + id, {})
                      .then(({ url }) => window.location.assign(url))
                      .catch((error) => setMessage(errorText(error)));
                }}
              >
                Download final artwork
              </button>
            )}
          </div>
        )}
      <details>
        <summary>Private conversation ({record.messages.length})</summary>
        {record.messages.map((msg) => (
          <p className="pre" key={msg.id}>
            <strong>{msg.studio ? "Studio" : "Customer"}</strong> {msg.body}
          </p>
        ))}
        <form
          className="form"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            await action(base + "/messages", {
              body: new FormData(form).get("body"),
            });
          }}
        >
          <label>
            Message
            <textarea name="body" maxLength={4000} required />
          </label>
          <button className="button">Send message</button>
        </form>
      </details>
      <Notice message={message} />
    </article>
  );
}
function ArtworkEditor({
  items,
  action,
}: {
  items: Artwork[];
  action: Action;
}) {
  const [selected, setSelected] = useState("new");
  const [image, setImage] = useState<{ data: string; mime: string } | null>(
    null,
  );
  const [message, setMessage] = useState("");
  const current = items.find((item) => item.id === selected);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const input = Object.fromEntries(data);
    const path = "/admin/artworks/" + selected;
    try {
      if (image) {
        const uploaded = await send<{ image: string }>("/admin/media", image);
        input.image = uploaded.image;
      }
      await action(
        path,
        {
          ...input,
          price: Math.round(Number(input.price) * 100),
          stock: Number(input.stock),
          version: current?.updatedAt,
          published: input.published === "on",
          portfolio: input.portfolio === "on",
          featured: input.featured === "on",
        },
        "PUT",
      );
    } catch (e) {
      setMessage(errorText(e));
    }
  }
  return (
    <details className="panel">
      <summary>Artwork publishing</summary>
      <label>
        Artwork{" "}
        <select
          value={selected}
          onChange={(e) => {
            setSelected(e.target.value);
            setImage(null);
          }}
        >
          <option value="new">New artwork</option>
          {items.map((item) => (
            <option key={item.id} value={item.id}>
              {item.title}
            </option>
          ))}
        </select>
      </label>
      <form
        key={current?.updatedAt || selected}
        className="form"
        onSubmit={submit}
      >
        {(
          [
            "title",
            "slug",
            "category",
            "medium",
            "dimensions",
            "image",
            "alt",
          ] as const
        ).map((key) => (
          <label key={key}>
            {(
              {
                image: "Image URL (or upload below)",
                alt: "Image description",
              } as Record<string, string>
            )[key] || key}
            <input
              name={key}
              defaultValue={current?.[key]}
              required={
                key !== "image" && key !== "medium" && key !== "dimensions"
              }
            />
          </label>
        ))}
        <label>
          Upload artwork image
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file)
                void toPhoto(file)
                  .then(setImage)
                  .catch((err) => setMessage(errorText(err)));
            }}
          />
        </label>
        <label>
          Description
          <textarea
            name="description"
            defaultValue={current?.description}
            required
          />
        </label>
        <label>
          Price (INR)
          <input
            type="number"
            name="price"
            min="0"
            step=".01"
            defaultValue={(current?.price || 0) / 100}
            required
          />
        </label>
        <label>
          Stock
          <input
            type="number"
            name="stock"
            min="0"
            defaultValue={current?.stock || 0}
            required
          />
        </label>
        {(["published", "portfolio", "featured"] as const).map((key) => (
          <label key={key}>
            <input type="checkbox" name={key} defaultChecked={current?.[key]} />
            {key}
          </label>
        ))}
        <button className="button">Save artwork</button>
      </form>
      <Notice message={message} />
    </details>
  );
}
function ContentEditor({ action }: { action: Action }) {
  const [key, setKey] = useState("hero");
  const [fields, setFields] = useState({ title: "", body: "", image: "" });
  const [message, setMessage] = useState("");
  return (
    <details className="panel">
      <summary>Website content</summary>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          void action("/admin/cms/" + key, fields, "PUT");
        }}
      >
        <label>
          Page key
          <input
            value={key}
            onChange={(e) => setKey(e.target.value)}
            pattern="[a-z0-9-]+"
            required
          />
        </label>
        <button
          className="button outline"
          type="button"
          onClick={() =>
            void send<typeof fields | null>("/cms/" + key)
              .then((value) =>
                setFields({
                  title: value?.title || "",
                  body: value?.body || "",
                  image: value?.image || "",
                }),
              )
              .catch((e) => setMessage(errorText(e)))
          }
        >
          Load content
        </button>
        <label>
          Title
          <input
            value={fields.title}
            onChange={(e) => setFields({ ...fields, title: e.target.value })}
          />
        </label>
        <label>
          Body
          <textarea
            value={fields.body}
            onChange={(e) => setFields({ ...fields, body: e.target.value })}
          />
        </label>
        <label>
          Image URL
          <input
            value={fields.image}
            onChange={(e) => setFields({ ...fields, image: e.target.value })}
          />
        </label>
        <button className="button">Publish content</button>
      </form>
      <Notice message={message} />
    </details>
  );
}
async function loadDashboard(studio: boolean, ordersOnly: boolean) {
  const me = await send<Viewer>("/auth/me").catch(async () => {
    const refreshed = await refreshSession();
    if (!refreshed.ok) throw new Error("Please sign in");
    return send<Viewer>("/auth/me");
  });
  if (studio && !me.admin) throw new Error("Studio access required");
  const [orders, requests, items] = await Promise.all([
    send<Order[]>(studio ? "/admin/orders" : "/orders"),
    ordersOnly
      ? Promise.resolve([])
      : send<RequestRecord[]>("/custom-requests"),
    studio ? send<Artwork[]>("/admin/artworks") : Promise.resolve([]),
  ]);
  return { me, orders, requests, items };
}
export function Dashboard({
  studio,
  ordersOnly,
}: {
  studio: boolean;
  ordersOnly: boolean;
}) {
  const [data, setData] = useState<Awaited<
    ReturnType<typeof loadDashboard>
  > | null>(null);
  const [message, setMessage] = useState("Loading your workspace…"),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    void loadDashboard(studio, ordersOnly)
      .then((data) => {
        if (active) {
          setData(data);
          setMessage("");
        }
      })
      .catch((e) => {
        if (active) setMessage(errorText(e));
      });
    return () => {
      active = false;
    };
  }, [studio, ordersOnly]);
  const action: Action = async (path, body, method) => {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      await send(path, body, method);
      setData(await loadDashboard(studio, ordersOnly));
      setMessage("Saved.");
    } catch (e) {
      setMessage(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  if (!data)
    return (
      <>
        <Notice message={message} />
        <Link href="/login" className="button">
          Sign in
        </Link>
      </>
    );
  return (
    <>
      <div className="flow">
        <span>Signed in as {data.me.name}</span>
        {data.me.admin && !studio && (
          <Link className="textLink" href="/admin">
            Open Mona Art Studio
          </Link>
        )}
        <button
          className="button outline"
          onClick={() =>
            void send("/auth/logout", {})
              .then(() => window.location.assign("/login"))
              .catch((e) => setMessage(errorText(e)))
          }
        >
          Sign out
        </button>
        <button
          className="button outline"
          onClick={() =>
            void loadDashboard(studio, ordersOnly)
              .then(setData)
              .catch((e) => setMessage(errorText(e)))
          }
        >
          Refresh
        </button>
      </div>
      <Notice message={message} />
      <div className="studioLayout">
        <nav
          className="studioNav"
          aria-label={studio ? "Studio sections" : "Account sections"}
        >
          {!ordersOnly && <a href="#workspace-overview">Overview</a>}
          <a href="#workspace-orders">Orders</a>
          {!ordersOnly && <a href="#workspace-commissions">Commissions</a>}
          <a href="#workspace-notifications">Notifications</a>
          {studio && (
            <>
              <a href="#workspace-publishing">Publishing</a>
              <a href="#workspace-content">Website content</a>
              <a href="#workspace-operations">Business and customers</a>
            </>
          )}
          {!studio && <Link href="/wishlist">Wishlist</Link>}
        </nav>
        <div className="studioMain">
          {!ordersOnly && (
            <section id="workspace-overview">
              <h2>Overview</h2>
              <dl className="studioMetrics">
                <div>
                  <dt>Orders</dt>
                  <dd>{data.orders.length}</dd>
                </div>
                <div>
                  <dt>Awaiting payment</dt>
                  <dd>
                    {
                      data.orders.filter(
                        (order) => order.status === "PENDING_PAYMENT",
                      ).length
                    }
                  </dd>
                </div>
                <div>
                  <dt>Active commissions</dt>
                  <dd>
                    {
                      data.requests.filter(
                        (record) =>
                          !["DELIVERED", "DECLINED"].includes(record.status),
                      ).length
                    }
                  </dd>
                </div>
                {studio && (
                  <div>
                    <dt>Published artwork</dt>
                    <dd>
                      {data.items.filter((item) => item.published).length}
                    </dd>
                  </div>
                )}
              </dl>
            </section>
          )}
          {studio && (
            <>
              <section id="workspace-publishing">
                <ArtworkEditor items={data.items} action={action} />
              </section>
              <section id="workspace-content">
                <ContentEditor action={action} />
              </section>
              <section id="workspace-operations">
                <Operations />
              </section>
            </>
          )}
          <section id="workspace-orders">
            <Orders orders={data.orders} studio={studio} action={action} />
          </section>
          {!ordersOnly && (
            <section id="workspace-commissions">
              <h2>Commissions</h2>
              {!data.requests.length && <p>No commission requests yet.</p>}
              {data.requests.map((record) => (
                <RequestCard
                  key={record.id}
                  record={record}
                  studio={studio}
                  action={action}
                />
              ))}
            </section>
          )}
          <section id="workspace-notifications">
            <Inbox />
          </section>
        </div>
      </div>
    </>
  );
}
