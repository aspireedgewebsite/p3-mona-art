"use client";
import Link from "next/link";
import Image from "next/image";
import { useEffect, useState, type FormEvent } from "react";
import { money, send, type Artwork } from "./data";
type CartItem = Pick<Artwork, "id" | "title" | "price" | "stock" | "slug"> & {
  quantity: number;
};
const cartKey = "mona-cart";
function getCart(): CartItem[] {
  try {
    return JSON.parse(localStorage.getItem(cartKey) || "[]");
  } catch {
    return [];
  }
}
function saveCart(items: CartItem[]) {
  localStorage.setItem(cartKey, JSON.stringify(items));
}
export const errorText = (e: unknown) =>
  e instanceof Error ? e.message : "Something went wrong";
export function Notice({ message }: { message: string }) {
  return message ? (
    <p role="status" className="notice">
      {message}
    </p>
  ) : null;
}
export function AddArtwork({ item }: { item: Artwork }) {
  const [message, setMessage] = useState("");
  function add() {
    const bag = getCart();
    const existing = bag.find((v) => v.id === item.id);
    if (existing) {
      if (existing.quantity >= item.stock) {
        setMessage("Available stock is already in your bag.");
        return;
      }
      existing.quantity++;
    } else
      bag.push({
        id: item.id,
        title: item.title,
        price: item.price,
        stock: item.stock,
        slug: item.slug,
        quantity: 1,
      });
    saveCart(bag);
    setMessage("Added to your shopping bag.");
  }
  return (
    <>
      <div className="actions">
        {item.stock > 0 && !item.portfolio && (
          <>
            <button className="button" onClick={add}>
              Add to bag
            </button>
            <Link className="button outline" href="/cart">
              View bag
            </Link>
          </>
        )}
        <Link
          className="button outline"
          href={"/commission?reference=" + encodeURIComponent(item.title)}
        >
          Request similar artwork
        </Link>
        {item.id.length === 36 && (
          <button
            className="button outline"
            onClick={() =>
              void send("/wishlist/" + item.id, { save: true }, "PUT")
                .then(() => setMessage("Saved to your wishlist."))
                .catch((e) => setMessage(errorText(e)))
            }
          >
            Save to wishlist
          </button>
        )}
      </div>
      <Notice message={message} />
    </>
  );
}
export function Bag({ checkout }: { checkout: boolean }) {
  const [items, setItems] = useState<CartItem[] | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [order, setOrder] = useState("");
  useEffect(() => {
    setItems(getCart());
  }, []);
  function update(next: CartItem[]) {
    setItems(next);
    saveCart(next);
    sessionStorage.removeItem("mona-checkout");
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setBusy(true);
    const address = Object.fromEntries(new FormData(event.currentTarget));
    const checkoutKey =
      sessionStorage.getItem("mona-checkout") || crypto.randomUUID();
    sessionStorage.setItem("mona-checkout", checkoutKey);
    try {
      const created = await send<{ id: string }>("/orders", {
        checkoutKey,
        address,
        items: items?.map(({ id, quantity }) => ({ id, quantity })),
      });
      setOrder(created.id);
      update([]);
    } catch (e) {
      setMessage(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  if (order)
    return (
      <p>
        Order reserved.{" "}
        <Link className="textLink" href="/track-order">
          Open order tracking to pay securely
        </Link>
        .
      </p>
    );
  if (!items) return <p role="status">Loading your bag…</p>;
  if (!items.length)
    return (
      <p>
        Your shopping bag is empty.{" "}
        <Link className="textLink" href="/shop">
          Browse the shop
        </Link>
      </p>
    );
  return (
    <>
      <div className="panel">
        {items.map((item) => (
          <div key={item.id} className="flow">
            <Link href={"/artwork/" + item.slug}>{item.title}</Link>
            <span>{money(item.price * item.quantity)}</span>
            {!checkout && (
              <>
                <label>
                  Quantity{" "}
                  <input
                    type="number"
                    min={1}
                    max={Math.min(item.stock, 20)}
                    value={item.quantity}
                    onChange={(e) => {
                      const quantity = e.currentTarget.valueAsNumber;
                      if (
                        Number.isInteger(quantity) &&
                        quantity >= 1 &&
                        quantity <= Math.min(item.stock, 20)
                      )
                        update(
                          items.map((row) =>
                            row.id === item.id ? { ...row, quantity } : row,
                          ),
                        );
                    }}
                  />
                </label>
                <button
                  className="button outline"
                  onClick={() =>
                    update(items.filter((row) => row.id !== item.id))
                  }
                >
                  Remove
                </button>
              </>
            )}
          </div>
        ))}
        <p>
          Estimated subtotal{" "}
          {money(
            items.reduce((sum, item) => sum + item.price * item.quantity, 0),
          )}
        </p>
      </div>
      {checkout ? (
        <>
          <p>
            Sign in to place an order.{" "}
            <Link className="textLink" href="/login">
              Sign in
            </Link>
          </p>
          <form className="form" onSubmit={submit}>
            {[
              ["name", "Recipient name"],
              ["line", "Street address"],
              ["city", "City"],
              ["state", "State"],
              ["pin", "PIN code"],
            ].map(([name, label]) => (
              <label key={name}>
                {label}
                <input
                  name={name}
                  required
                  pattern={name === "pin" ? "[1-9][0-9]{5}" : undefined}
                />
              </label>
            ))}
            <button disabled={busy} className="button">
              Reserve order
            </button>
          </form>
        </>
      ) : (
        <Link className="button" href="/checkout">
          Continue to checkout
        </Link>
      )}
      <Notice message={message} />
    </>
  );
}
export function AuthForm({ mode, email }: { mode: string; email?: string }) {
  const [message, setMessage] = useState("");
  const [challenge, setChallenge] = useState(false);
  const [busy, setBusy] = useState(false);
  const [address, setAddress] = useState(email || "");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    const body = Object.fromEntries(new FormData(event.currentTarget));
    try {
      const route = challenge
        ? "studio-verify"
        : {
            "verify-email": "verify",
            "forgot-password": "forgot",
            "reset-password": "reset",
          }[mode] || mode;
      const result = await send<{ challenge?: boolean }>(
        "/auth/" + route,
        mode === "register" ? { ...body, terms: body.terms === "on" } : body,
      );
      if (result.challenge) {
        setChallenge(true);
        return;
      }
      const tail = "?email=" + encodeURIComponent(address);
      window.location.assign(
        mode === "register"
          ? "/verify-email" + tail
          : mode === "forgot-password"
            ? "/reset-password" + tail
            : mode === "login"
              ? "/account"
              : "/login",
      );
    } catch (e) {
      setMessage(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <form className="form" onSubmit={submit}>
        {mode === "register" && (
          <>
            <label>
              Full name
              <input name="name" required autoComplete="name" />
            </label>
            <label>
              Mobile number
              <input name="phone" type="tel" autoComplete="tel" required />
            </label>
          </>
        )}
        <label>
          Email
          <input
            name="email"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            type="email"
            autoComplete="email"
            required
          />
        </label>
        {(challenge || ["verify-email", "reset-password"].includes(mode)) && (
          <label>
            Email code
            <input
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              pattern="[0-9]{6}"
            />
          </label>
        )}
        {!challenge &&
          ["register", "login", "reset-password"].includes(mode) && (
            <label>
              Password
              <input
                type="password"
                name="password"
                minLength={mode === "login" ? 1 : 12}
                maxLength={72}
                autoComplete={
                  mode === "login" ? "current-password" : "new-password"
                }
                required
              />
            </label>
          )}
        {mode === "register" && (
          <>
            <label>
              Confirm password
              <input
                type="password"
                name="confirm"
                minLength={12}
                maxLength={72}
                required
              />
            </label>
            <label>
              <input type="checkbox" name="terms" required />I accept the{" "}
              <Link href="/terms" className="textLink">
                Terms of Service
              </Link>
            </label>
          </>
        )}
        <button className="button" disabled={busy}>
          {challenge
            ? "Verify Studio sign-in"
            : mode === "login"
              ? "Sign in"
              : mode === "register"
                ? "Create account"
                : "Continue"}
        </button>
      </form>
      <Notice message={message} />
      {mode === "login" && (
        <div className="flow">
          <Link className="textLink" href="/register">
            Create an account
          </Link>
          <Link className="textLink" href="/forgot-password">
            Forgot password?
          </Link>
        </div>
      )}
      {mode === "verify-email" && (
        <button
          className="button outline"
          onClick={() =>
            void send("/auth/resend", { email: address })
              .then(() => setMessage("If eligible, a new code has been sent."))
              .catch((e) => setMessage(errorText(e)))
          }
        >
          Resend code
        </button>
      )}
    </>
  );
}
export async function toPhoto(file: File) {
  if (
    file.size > 2_000_000 ||
    !["image/jpeg", "image/png", "image/webp"].includes(file.type)
  )
    throw new Error("Select a JPEG, PNG or WebP image under 2 MB.");
  const encoded = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
  return { mime: file.type, data: encoded };
}
const stages = [
  "Artwork type",
  "Requirements",
  "References",
  "Budget and timeline",
  "Delivery",
  "Review",
];
const types = [
  "Portrait",
  "Couple portrait",
  "Family portrait",
  "Pet portrait",
  "Pencil sketch",
  "Canvas painting",
  "Digital artwork",
  "Personalized gift",
  "Other",
];
type Field = string | boolean;
export function CommissionForm({ reference }: { reference?: string }) {
  const [step, setStep] = useState(0);
  const [fields, setFields] = useState<Record<string, Field>>({
    type: "Portrait",
    title: reference ? "Inspired by " + reference : "",
    delivery: "PHYSICAL",
  });
  const [photos, setPhotos] = useState<Awaited<ReturnType<typeof toPhoto>>[]>(
    [],
  );
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState("");
  const put = (key: string, value: Field) =>
    setFields((current) => ({ ...current, [key]: value }));
  const field = (
    key: string,
    label: string,
    type = "text",
    required = false,
  ) => (
    <label key={key}>
      {label}
      <input
        type={type}
        value={String(fields[key] || "")}
        required={required}
        onChange={(e) => put(key, e.target.value)}
      />
    </label>
  );
  const check = (key: string, label: string) => (
    <label>
      <input
        type="checkbox"
        checked={!!fields[key]}
        onChange={(e) => put(key, e.target.checked)}
      />
      {label}
    </label>
  );
  async function upload(files: File[]) {
    try {
      if (files.length + photos.length > 4)
        throw new Error("Choose up to four photos.");
      setPhotos([...photos, ...(await Promise.all(files.map(toPhoto)))]);
      setMessage("");
    } catch (e) {
      setMessage(errorText(e));
    }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    if (step < 5) {
      setStep(step + 1);
      return;
    }
    setBusy(true);
    try {
      const request = await send<{ id: string }>("/custom-requests", {
        ...fields,
        type: fields.type === "Other" ? fields.customType : fields.type,
        images: photos,
      });
      setSubmitted(request.id);
    } catch (e) {
      setMessage(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  if (submitted)
    return (
      <p>
        Commission submitted.{" "}
        <Link className="textLink" href="/account">
          Follow it in your account
        </Link>
        .
      </p>
    );
  return (
    <>
      <p className="quiet">
        Step {step + 1} of {stages.length}
      </p>
      <h2>{stages[step]}</h2>
      <form className="form panel" onSubmit={submit}>
        {step === 0 && (
          <>
            <label>
              Artwork type
              <select
                value={String(fields.type)}
                onChange={(e) => put("type", e.target.value)}
              >
                {types.map((kind) => (
                  <option key={kind}>{kind}</option>
                ))}
              </select>
            </label>
            {fields.type === "Other" &&
              field("customType", "Describe the artwork type", "text", true)}
          </>
        )}
        {step === 1 && (
          <>
            {field("title", "Request title", "text", true)}
            <label>
              Detailed description
              <textarea
                required
                minLength={10}
                value={String(fields.description || "")}
                onChange={(e) => put("description", e.target.value)}
              />
            </label>
            {[
              ["style", "Preferred style"],
              ["colors", "Colours"],
              ["size", "Size"],
              ["subjects", "Subjects"],
              ["materials", "Materials"],
              ["frame", "Frame preference"],
              ["orientation", "Orientation"],
              ["instructions", "Additional instructions"],
            ].map(([key, label]) => field(key, label))}
          </>
        )}
        {step === 2 && (
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              void upload(Array.from(e.dataTransfer.files));
            }}
          >
            <label>
              Drop reference photos here or choose files
              <input
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => {
                  void upload(Array.from(e.target.files || []));
                  e.target.value = "";
                }}
              />
            </label>
            <div className="flow">
              {photos.map((photo, index) => (
                <div key={index}>
                  <Image
                    className="miniPhoto"
                    width={110}
                    height={86}
                    unoptimized
                    alt={"Reference photo " + (index + 1)}
                    src={"data:" + photo.mime + ";base64," + photo.data}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setPhotos((current) =>
                        current.filter((_, i) => i !== index),
                      )
                    }
                  >
                    Remove photo
                  </button>
                </div>
              ))}
            </div>
            {field("referenceNotes", "Reference notes")}
          </div>
        )}
        {step === 3 && (
          <>
            {field("budget", "Estimated budget range")}
            {field("completion", "Preferred completion date", "date")}
            {field("deliveryDate", "Preferred delivery date", "date")}
            {field("occasion", "Occasion")}
            {check("urgent", "Urgent request")}
          </>
        )}
        {step === 4 && (
          <>
            <label>
              Delivery type
              <select
                value={String(fields.delivery)}
                onChange={(e) => put("delivery", e.target.value)}
              >
                <option value="PHYSICAL">Physical</option>
                <option value="DIGITAL">Digital</option>
              </select>
            </label>
            {fields.delivery === "PHYSICAL" &&
              field("address", "Delivery address", "text", true)}
            {field("recipient", "Recipient")}
            {field("giftMessage", "Gift message")}
            {check("giftWrap", "Gift wrapping")}
            {check(
              "consent",
              "I permit the studio to showcase the completed artwork publicly",
            )}
          </>
        )}
        {step === 5 && (
          <>
            <dl>
              {Object.entries(fields)
                .filter(([, value]) => !!value)
                .map(([key, value]) => (
                  <div key={key}>
                    <dt className="quiet">
                      {key
                        .replace(/([A-Z])/g, " $1")
                        .replace(/^./, (letter) => letter.toUpperCase())}
                    </dt>
                    <dd>{String(value)}</dd>
                  </div>
                ))}
            </dl>
            <p>{photos.length} reference photos</p>
            <p>
              Every artwork is unique. Our artist will review your requirements
              and contact you with a personalized quotation and estimated
              delivery timeline.
            </p>
            <p>
              Sign in before submitting.{" "}
              <Link href="/login" className="textLink">
                Sign in
              </Link>
            </p>
          </>
        )}
        <div className="flow">
          {step > 0 && (
            <button
              type="button"
              className="button outline"
              onClick={() => setStep(step - 1)}
            >
              Back
            </button>
          )}
          <button className="button" disabled={busy}>
            {step === 5 ? "Submit request" : "Continue"}
          </button>
        </div>
      </form>
      <Notice message={message} />
    </>
  );
}
export function Wishlist() {
  const [items, setItems] = useState<Artwork[]>([]);
  const [message, setMessage] = useState("Loading your wishlist…");
  useEffect(() => {
    void send<Artwork[]>("/wishlist")
      .then((data) => {
        setItems(data);
        setMessage(data.length ? "" : "Your wishlist is empty.");
      })
      .catch((e) => setMessage(errorText(e)));
  }, []);
  return (
    <>
      <Notice message={message} />
      <Link href="/login" className="textLink">
        Sign in
      </Link>
      {items.map((item) => (
        <div className="panel flow" key={item.id}>
          <Link href={"/artwork/" + item.slug}>{item.title}</Link>
          <button
            className="button outline"
            onClick={() =>
              void send("/wishlist/" + item.id, { save: false }, "PUT")
                .then(() =>
                  setItems((current) =>
                    current.filter((v) => v.id !== item.id),
                  ),
                )
                .catch((e) => setMessage(errorText(e)))
            }
          >
            Remove
          </button>
        </div>
      ))}
    </>
  );
}
