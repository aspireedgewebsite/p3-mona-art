"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <section className="shell page">
      <h1 className="pageTitle">The studio is temporarily unavailable</h1>
      <button className="button" onClick={reset}>
        Try again
      </button>
    </section>
  );
}
