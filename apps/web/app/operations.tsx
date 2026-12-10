"use client";
import { useEffect, useState } from "react";
import { money, send } from "./data";
type Stats = {
  revenue: number;
  expenses: number;
  estimatedProfit: number;
  pending: number;
};
type Expense = {
  id: string;
  category: string;
  description: string;
  amount: number;
};
type Customer = {
  id: string;
  name: string;
  email: string;
  _count: { orders: number; requests: number };
};
export function Operations() {
  const [data, setData] = useState<{
    stats: Stats;
    expenses: Expense[];
    customers: Customer[];
  } | null>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  async function load() {
    const [stats, expenses, customers] = await Promise.all([
      send<Stats>("/admin/analytics"),
      send<Expense[]>("/admin/expenses"),
      send<Customer[]>("/admin/customers"),
    ]);
    setData({ stats, expenses, customers });
  }
  const fail = (e: unknown) =>
    setStatus(
      e instanceof Error
        ? e.message
        : "The studio could not complete this request.",
    );
  useEffect(() => {
    void load().catch(fail);
  }, []);
  return (
    <details className="panel">
      <summary>Business reports and customers</summary>
      {data && (
        <>
          <p className="quiet">Internal business report</p>
          <dl className="flow">
            {(
              [
                ["revenue", "Collected revenue"],
                ["expenses", "Expenses"],
                ["estimatedProfit", "Estimated profit"],
                ["pending", "Pending payments"],
              ] as const
            ).map(([key, label]) => (
              <div className="panel" key={key}>
                <dt>{label}</dt>
                <dd>{money(data.stats[key])}</dd>
              </div>
            ))}
          </dl>
          <details>
            <summary>Customers ({data.customers.length})</summary>
            {data.customers.map((customer) => (
              <p key={customer.id}>
                {customer.name} · {customer.email} · {customer._count.orders}{" "}
                orders · {customer._count.requests} commissions
              </p>
            ))}
          </details>
          <details>
            <summary>Expenses</summary>
            <a className="textLink" href="/api/v1/admin/expenses.csv">
              Export expenses CSV
            </a>
            {data.expenses.map((row) => (
              <p key={row.id}>
                {row.category} · {row.description} · {money(row.amount)}
              </p>
            ))}
            <form
              className="form"
              onSubmit={async (e) => {
                e.preventDefault();
                const form = e.currentTarget;
                const fields = new FormData(form);
                setBusy(true);
                setStatus("");
                try {
                  await send("/admin/expenses", {
                    category: fields.get("category"),
                    description: fields.get("description"),
                    amount: Math.round(Number(fields.get("amount")) * 100),
                  });
                  form.reset();
                  await load();
                  setStatus("Expense saved.");
                } catch (err) {
                  fail(err);
                } finally {
                  setBusy(false);
                }
              }}
            >
              <label>
                Category
                <select name="category">
                  {[
                    "Art materials",
                    "Canvas",
                    "Frames",
                    "Packaging",
                    "Courier",
                    "Marketing",
                    "Equipment",
                    "Other expenses",
                  ].map((category) => (
                    <option key={category}>{category}</option>
                  ))}
                </select>
              </label>
              <label>
                Description
                <input name="description" required maxLength={250} />
              </label>
              <label>
                Amount (INR)
                <input
                  name="amount"
                  type="number"
                  min=".01"
                  step=".01"
                  required
                />
              </label>
              <button className="button" disabled={busy}>
                Record expense
              </button>
            </form>
          </details>
        </>
      )}
      {status && (
        <p className="notice" role="status">
          {status}
        </p>
      )}
    </details>
  );
}
type Alert = { id: string; title: string; href: string; readAt: string | null };
export function Inbox() {
  const [alerts, setAlerts] = useState<Alert[]>([]),
    [error, setError] = useState("");
  const load = () =>
    send<Alert[]>("/notifications")
      .then(setAlerts)
      .catch((e) =>
        setError(
          e instanceof Error ? e.message : "Could not load notifications.",
        ),
      );
  useEffect(() => {
    void load();
  }, []);
  return (
    <details className="panel">
      <summary>
        Notifications ({alerts.filter((alert) => !alert.readAt).length} unread)
      </summary>
      <button className="button outline" onClick={() => void load()}>
        Refresh notifications
      </button>
      {!alerts.length && <p>No notifications yet.</p>}
      {alerts.map((alert) => (
        <div className="flow" key={alert.id}>
          <a className="textLink" href={alert.href}>
            {alert.title}
          </a>
          {!alert.readAt && (
            <button
              className="button outline"
              onClick={() =>
                void send("/notifications/" + alert.id + "/read", {})
                  .then(load)
                  .catch((e) =>
                    setError(
                      e instanceof Error
                        ? e.message
                        : "Could not mark as read.",
                    ),
                  )
              }
            >
              Mark as read
            </button>
          )}
        </div>
      ))}
      {error && (
        <p role="status" className="notice">
          {error}
        </p>
      )}
    </details>
  );
}
export function ContactForm() {
  const [status, setStatus] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <form
      className="form"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        setBusy(true);
        setStatus("");
        try {
          await send("/contact", Object.fromEntries(new FormData(form)));
          form.reset();
          setStatus("Your enquiry was sent.");
        } catch (err) {
          setStatus(
            err instanceof Error ? err.message : "Could not send the enquiry.",
          );
        } finally {
          setBusy(false);
        }
      }}
    >
      <label>
        Name
        <input name="name" autoComplete="name" required maxLength={100} />
      </label>
      <label>
        Email
        <input name="email" type="email" autoComplete="email" required />
      </label>
      <label>
        Message
        <textarea name="message" required minLength={10} maxLength={4000} />
      </label>
      <button className="button" disabled={busy}>
        Send enquiry
      </button>
      {status && (
        <p className="notice" role="status">
          {status}
        </p>
      )}
    </form>
  );
}
