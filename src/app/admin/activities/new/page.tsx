"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { doc, runTransaction, serverTimestamp } from "firebase/firestore";
import { createActivityDefaults, isReservedSlug, slugify } from "@/lib/activity-defaults";
import { getFirebaseServices } from "@/lib/firebase-client";
import { DateField } from "@/components/admin/DateField";
import { DescriptionEditor } from "@/components/admin/DescriptionEditor";
import {
  isDescriptionEmpty,
  sanitizeDescriptionHtml
} from "@/lib/rich-text";

export default function NewActivityPage() {
  return <NewActivityForm />;
}

function NewActivityForm() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [slugManual, setSlugManual] = useState(false);
  const [description, setDescription] = useState("");
  const [date, setDate] = useState("");
  const [host, setHost] = useState("");
  const [showHost, setShowHost] = useState(false);
  const [showRecipientsCount, setShowRecipientsCount] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [allowed, setAllowed] = useState(false);

  useEffect(() => {
    (async () => {
      const { auth } = getFirebaseServices();
      const token = await auth.currentUser?.getIdTokenResult(true);
      const role = String(token?.claims.role || "");
      if (role !== "super" && role !== "platform") {
        router.replace("/admin/activities");
        return;
      }
      setAllowed(true);
    })().catch(() => router.replace("/admin/activities"));
  }, [router]);

  function onTitleChange(value: string) {
    setTitle(value);
    if (!slugManual) setSlug(slugify(value));
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const normalized = slugify(slug);
      if (!normalized) {
        setError("Slug is required.");
        return;
      }
      if (isReservedSlug(normalized)) {
        setError(`“/${normalized}” is a reserved web address. Please choose a different slug.`);
        return;
      }
      if (isDescriptionEmpty(description)) {
        setError("Description is required.");
        return;
      }
      if (!date) {
        setError("Date is required.");
        return;
      }
      const { db } = getFirebaseServices();
      const ref = doc(db, "activities", normalized);
      const payload = createActivityDefaults({
        slug: normalized,
        title: title.trim(),
        description: sanitizeDescriptionHtml(description),
        date: date || undefined,
        host: host.trim() || undefined,
        showHost,
        showRecipientsCount
      });
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (snap.exists()) {
          throw new Error("SLUG_ALREADY_EXISTS");
        }
        tx.set(ref, {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
      });
      router.push(`/admin/activities/${normalized}?tab=templates`);
    } catch (err: unknown) {
      console.error(err);
      if (err instanceof Error && err.message === "SLUG_ALREADY_EXISTS") {
        setError("An activity with this slug already exists. Choose a different web address.");
      } else {
        setError("Could not create activity. Please try again.");
      }
    } finally {
      setSaving(false);
    }
  }

  if (!allowed) {
    return <section className="admin-page stack">Checking access…</section>;
  }

  return (
    <section className="admin-page stack">
      <p className="activity-back">
        <Link href="/admin/activities" prefetch>
          ← Activities
        </Link>
      </p>
      <div className="admin-page-head">
        <div>
          <h1>New activity</h1>
          <p className="meta">Create the details, then upload a certificate design.</p>
        </div>
      </div>
      <div className="card admin-panel">
        <form className="form-grid" onSubmit={onSubmit}>
          <div className="field">
            <label htmlFor="title">Title</label>
            <input
              id="title"
              value={title}
              onChange={(e) => onTitleChange(e.target.value)}
              required
            />
          </div>
          <div className="field">
            <label htmlFor="slug">Web address (slug)</label>
            <input
              id="slug"
              value={slug}
              onChange={(e) => {
                setSlugManual(true);
                setSlug(e.target.value);
              }}
              required
            />
            <p className="meta" style={{ margin: "0.35rem 0 0" }}>
              Public page: <code>/{slugify(slug) || "…"}</code> · Must be unique.
            </p>
          </div>
          <div className="field" style={{ gridColumn: "1 / -1" }}>
            <label htmlFor="description">Description</label>
            <DescriptionEditor
              id="description"
              value={description}
              onChange={setDescription}
            />
          </div>
          <div className="field">
            <label htmlFor="date">Date</label>
            <DateField id="date" value={date} onChange={setDate} />
          </div>
          <div className="field">
            <label htmlFor="host">Host / Organizing entity (optional)</label>
            <input
              id="host"
              value={host}
              onChange={(e) => setHost(e.target.value)}
              placeholder="e.g. Rotaract Club of Bangalore East / RI District 3191"
            />
            <p className="meta" style={{ margin: "0.35rem 0 0" }}>
              Club, district, or committee organizing this certificate issuance.
            </p>
          </div>
          <div className="field" style={{ gridColumn: "1 / -1" }}>
            <span className="field-label" style={{ marginBottom: "0.5rem" }}>
              Public display settings
            </span>
            <div className="stack" style={{ gap: "0.65rem" }}>
              <label className="checkbox-field" htmlFor="show-host">
                <input
                  id="show-host"
                  type="checkbox"
                  checked={showHost}
                  onChange={(e) => setShowHost(e.target.checked)}
                />
                <div className="checkbox-field-text">
                  <span className="checkbox-field-label">Show host on public certificate page</span>
                  <p className="checkbox-field-desc">
                    Displays &ldquo;Hosted by [Host]&rdquo; in the header on the public certificate page. Keep unchecked if you prefer default Rotaract Certify branding.
                  </p>
                </div>
              </label>

              <label className="checkbox-field" htmlFor="show-recipients-count">
                <input
                  id="show-recipients-count"
                  type="checkbox"
                  checked={showRecipientsCount}
                  onChange={(e) => setShowRecipientsCount(e.target.checked)}
                />
                <div className="checkbox-field-text">
                  <span className="checkbox-field-label">Show recipient count &amp; completion percentage</span>
                  <p className="checkbox-field-desc">
                    Displays aggregate completion numbers (e.g. &ldquo;300 recipients · 240 downloaded (80%)&rdquo;) on the certificate page. <strong>Why choose?</strong> Enabling this provides credibility and social proof for large conferences, district events, or open competitions. Keep it disabled to protect privacy and avoid showing low download numbers for smaller, private, or freshly published events.
                  </p>
                </div>
              </label>
            </div>
          </div>
          {error ? <p className="status-error">{error}</p> : null}
          <button className="btn" type="submit" disabled={saving}>
            {saving ? "Creating…" : "Create & upload design"}
          </button>
        </form>
      </div>
    </section>
  );
}
