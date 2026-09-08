import { useState, useEffect } from "react";
import { doc, getDoc, setDoc, serverTimestamp } from "firebase/firestore";
import { getFirebaseServices } from "@/lib/firebase-client";
import type { Activity } from "@/types/domain";

type Props = {
  slug: string;
  activity: Activity;
};

function generateSecret(): string {
  const chars = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  const bytes = new Uint8Array(32);
  if (typeof window !== "undefined" && window.crypto && window.crypto.getRandomValues) {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 32; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let secret = "whsec_live_";
  for (let i = 0; i < 32; i++) {
    secret += chars.charAt(bytes[i] % chars.length);
  }
  return secret;
}

export function WebhookConfigurator({ slug, activity }: Props) {
  const [enabled, setEnabled] = useState(false);
  const [secret, setSecret] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showSecret, setShowSecret] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copiedSnippet, setCopiedSnippet] = useState<string | null>(null);
  const [simulating, setSimulating] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { db } = getFirebaseServices();
        const snap = await getDoc(doc(db, "activities", slug, "secrets", "webhook"));
        if (!cancelled && snap.exists()) {
          const data = snap.data();
          setEnabled(data.enabled === true);
          setSecret(data.secret || "");
        }
      } catch (err) {
        console.error("Failed to load webhook secret:", err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [slug]);

  async function saveConfig(nextEnabled: boolean, nextSecret: string) {
    setSaving(true);
    setMessage("");
    try {
      const { db } = getFirebaseServices();
      await setDoc(
        doc(db, "activities", slug, "secrets", "webhook"),
        {
          enabled: nextEnabled,
          secret: nextSecret,
          updatedAt: serverTimestamp()
        },
        { merge: true }
      );
      setEnabled(nextEnabled);
      setSecret(nextSecret);
      setMessage(nextEnabled ? "Webhook integration enabled." : "Webhook integration disabled.");
    } catch (err) {
      console.error(err);
      setMessage("Failed to save webhook config.");
    } finally {
      setSaving(false);
    }
  }

  function handleToggle() {
    let nextSecret = secret;
    if (!enabled && !nextSecret) {
      nextSecret = generateSecret();
    }
    saveConfig(!enabled, nextSecret);
  }

  function handleRegenerate() {
    if (!window.confirm("Regenerating the secret will break existing integrations. Continue?")) {
      return;
    }
    saveConfig(enabled, generateSecret());
  }

  function copySecret() {
    if (!secret) return;
    navigator.clipboard.writeText(secret);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const endpointUrl = `https://certify.rsamdio.org/api/webhooks/activities/${slug}`;

  // Generate payload schema based on activity
  const samplePayload: Record<string, any> = {
    name: "Jane Doe",
    lookup: "jane.doe@example.com"
  };

  const templates = Object.keys(activity.templates || {});
  if (templates.length > 0) {
    samplePayload.templateKey = templates[0] || "default";
  }

  const customFields = activity.participantFields.filter((f) => f.key !== "name" && f.key !== "lookup");
  if (customFields.length > 0) {
    samplePayload.additionalFields = {};
    for (const f of customFields) {
      samplePayload.additionalFields[f.key] = "Sample Value";
    }
  }

  const payloadJson = JSON.stringify(samplePayload, null, 2);

  const curlSnippet = `curl -X POST ${endpointUrl} \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer \${WEBHOOK_SECRET}" \\
  -d '${payloadJson}'`;

  function copySnippet(type: string, text: string) {
    navigator.clipboard.writeText(text);
    setCopiedSnippet(type);
    setTimeout(() => setCopiedSnippet(null), 2000);
  }

  async function testSimulator() {
    if (!secret) return;
    setSimulating(true);
    setMessage("");
    try {
      const testPayload = { ...samplePayload };
      testPayload.lookup = `test-${Date.now()}@example.com`;
      testPayload.name = "Test Webhook User";
      
      const res = await fetch(`/api/webhooks/activities/${slug}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${secret}`
        },
        body: JSON.stringify(testPayload)
      });
      
      const body = await res.json();
      if (res.ok) {
        setMessage(`Success: ${body.action === 'created' ? 'Created test recipient' : 'Retained original record'}`);
      } else {
        setMessage(`Error: ${body.error || 'Unknown error'}`);
      }
    } catch (err) {
      console.error(err);
      setMessage("Failed to reach webhook endpoint.");
    } finally {
      setSimulating(false);
    }
  }

  if (loading) {
    return <div className="card admin-panel"><p>Loading webhook config...</p></div>;
  }

  return (
    <details className="card admin-panel admin-collapse" open={enabled}>
      <summary>
        <div>
          <h3>Automated Webhooks & API Ingestion</h3>
          <p className="meta">
            Automatically ingest recipients in real-time from external services like Google Forms, LMS platforms, Zapier, or your own backend.
          </p>
        </div>
      </summary>
      <div className="admin-collapse-body stack">
        <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
          <label className="toggle-check">
            <input
              type="checkbox"
              checked={enabled}
              onChange={handleToggle}
              disabled={saving}
            />
            <span>Enable Webhook Ingestion</span>
          </label>
          
          {message && <span className="meta" style={{ color: message.includes('Error') || message.includes('Failed') ? 'var(--red)' : 'var(--green)' }}>{message}</span>}
        </div>

        {enabled && secret && (
          <>
            <div className="form-grid two" style={{ borderTop: "1px solid var(--line)", paddingTop: "1rem" }}>
              <div className="field" style={{ gridColumn: "1 / -1" }}>
                <label>Webhook Endpoint URL</label>
                <div className="row">
                  <input readOnly value={endpointUrl} style={{ fontFamily: "monospace", flex: 1 }} />
                  <button className="btn btn-secondary" type="button" onClick={() => copySnippet("url", endpointUrl)}>
                    {copiedSnippet === "url" ? "Copied!" : "Copy"}
                  </button>
                </div>
              </div>

              <div className="field" style={{ gridColumn: "1 / -1" }}>
                <label>Webhook Secret</label>
                <p className="meta" style={{ marginTop: 0 }}>
                  Pass this as an <code>Authorization: Bearer &lt;secret&gt;</code> header to authenticate requests. Keep this secure.
                </p>
                <div className="row" style={{ gap: "0.5rem" }}>
                  <input
                    type={showSecret ? "text" : "password"}
                    readOnly
                    value={secret}
                    style={{ fontFamily: "monospace", flex: 1 }}
                  />
                  <button className="btn btn-secondary" type="button" onClick={() => setShowSecret(!showSecret)}>
                    {showSecret ? "Hide" : "Show"}
                  </button>
                  <button className="btn btn-secondary" type="button" onClick={copySecret}>
                    {copied ? "Copied!" : "Copy"}
                  </button>
                  <button className="btn btn-secondary" type="button" onClick={handleRegenerate} disabled={saving}>
                    Regenerate
                  </button>
                </div>
              </div>
            </div>

            <div className="stack" style={{ borderTop: "1px solid var(--line)", paddingTop: "1rem" }}>
              <h4>Integration Payload</h4>
              <p className="meta" style={{ margin: 0 }}>
                This is the exact JSON structure expected based on your current certificate fields and designs. 
                Missing or extra fields are safely ignored.
              </p>
              
              <div style={{ position: "relative" }}>
                <pre style={{ background: "var(--bg-inset)", padding: "1rem", borderRadius: "8px", overflowX: "auto", fontSize: "0.85rem" }}>
                  <code>{curlSnippet}</code>
                </pre>
                <button 
                  className="btn btn-compact btn-secondary" 
                  type="button" 
                  onClick={() => copySnippet("curl", curlSnippet)}
                  style={{ position: "absolute", top: "0.5rem", right: "0.5rem" }}
                >
                  {copiedSnippet === "curl" ? "Copied!" : "Copy cURL"}
                </button>
              </div>

              <div className="row">
                <button className="btn" type="button" onClick={testSimulator} disabled={simulating}>
                  {simulating ? "Sending..." : "Test Webhook (Sends real recipient)"}
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </details>
  );
}
