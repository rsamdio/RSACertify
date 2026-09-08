import * as crypto from 'crypto';
import * as functions from 'firebase-functions/v1';
import { fn } from './runtime';
import { getAdmin } from './admin';

const MAX_PAYLOAD_BYTES = 256 * 1024; // 256 KB
const TIER1_MAX_FAILED_REQS = 10;
const TIER1_WINDOW_MS = 60_000;
const TIER2_MAX_REQS = 600;
const TIER2_WINDOW_MS = 60_000;

// Simple in-memory rate limiter for Tier 1 (brute-force defense per IP)
const tier1Limiter = new Map<string, { count: number; resetAt: number }>();

function safeCompare(a: string, b: string): boolean {
    const bufA = Buffer.from(a, 'utf8');
    const bufB = Buffer.from(b, 'utf8');
    if (bufA.length !== bufB.length) {
        return false;
    }
    return crypto.timingSafeEqual(bufA, bufB);
}

function pruneTier1Limiter(now: number) {
    if (tier1Limiter.size > 500) {
        for (const [key, val] of tier1Limiter.entries()) {
            if (val.resetAt < now) {
                tier1Limiter.delete(key);
            }
        }
    }
}

function isTier1RateLimited(ip: string): boolean {
    const now = Date.now();
    pruneTier1Limiter(now);
    const record = tier1Limiter.get(ip);
    return Boolean(record && record.resetAt > now && record.count >= TIER1_MAX_FAILED_REQS);
}

function recordTier1Failure(ip: string): void {
    const now = Date.now();
    pruneTier1Limiter(now);
    const record = tier1Limiter.get(ip);
    if (!record || record.resetAt < now) {
        tier1Limiter.set(ip, { count: 1, resetAt: now + TIER1_WINDOW_MS });
        return;
    }
    record.count++;
}

// RTDB-based rate limiter for Tier 2 (authenticated high-capacity bursts)
async function enforceTier2(slug: string) {
    const db = getAdmin().database();
    const ref = db.ref(`rateLimits/webhook_${slug}`);
    
    const result = await ref.transaction((currentData) => {
        const now = Date.now();
        if (!currentData || !currentData.resetAt || currentData.resetAt < now) {
            return { count: 1, resetAt: now + TIER2_WINDOW_MS };
        }
        if (currentData.count >= TIER2_MAX_REQS) {
            return; // Abort transaction (returns undefined/null which aborts but doesn't change data)
        }
        return { count: currentData.count + 1, resetAt: currentData.resetAt };
    });

    if (!result.committed) {
        throw new functions.https.HttpsError('resource-exhausted', 'Activity rate limit exceeded. Try again in 60s.');
    }
}

function isLikelyEmail(value: string): boolean {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function normalizeLookup(input: string): string {
    const trimmed = input.trim().replace(/\s+/g, ' ');
    if (isLikelyEmail(trimmed)) {
        return trimmed.toLowerCase();
    }
    return trimmed.replace(/\s+/g, '').toLowerCase();
}

function toLookupDocId(lookup: string): string {
    const cleaned = lookup.replace(/\//g, '_').slice(0, 1500);
    return cleaned === '.' || cleaned === '..' ? `_${cleaned}` : cleaned;
}

export const activityWebhook = fn.https.onRequest(async (req, res) => {
    // 1. Basic Request Validation
    if (req.method !== 'POST') {
        res.status(405).json({ error: 'Method Not Allowed. Use POST.' });
        return;
    }

    const payloadSize = parseInt(req.headers['content-length'] || '0', 10);
    if (payloadSize > MAX_PAYLOAD_BYTES) {
        res.status(400).json({ error: 'Payload too large. Maximum size is 256KB.' });
        return;
    }

    const rawIp = req.headers['x-forwarded-for'] || req.ip || 'unknown';
    const clientIp = (
        typeof rawIp === 'string'
            ? rawIp.split(',')[0].trim()
            : Array.isArray(rawIp)
            ? String(rawIp[0]).trim()
            : String(rawIp)
    ) || 'unknown';

    if (isTier1RateLimited(clientIp)) {
        res.setHeader('Retry-After', '60');
        res.status(429).json({ error: 'Too many failed authentication attempts. Please try again later.' });
        return;
    }

    try {
        const slug = req.query.slug as string;
        if (!slug || typeof slug !== 'string') {
            res.status(400).json({ error: 'Activity slug is required as a query parameter.' });
            return;
        }

        const db = getAdmin().firestore();
        
        // 2. Fetch Activity and Secret
        const [activitySnap, secretSnap] = await Promise.all([
            db.doc(`activities/${slug}`).get(),
            db.doc(`activities/${slug}/secrets/webhook`).get()
        ]);

        if (!activitySnap.exists || activitySnap.data()?.status !== 'active') {
            res.status(403).json({ error: 'Activity is not active or does not exist.' });
            return;
        }

        const webhookConfig = secretSnap.data() || {};
        if (!secretSnap.exists || webhookConfig.enabled !== true || !webhookConfig.secret) {
            res.status(403).json({ error: 'Webhooks are disabled for this activity.' });
            return;
        }

        const secret = webhookConfig.secret;

        // 3. Authentication Check
        const authHeader = req.headers.authorization;
        const signatureHeader = req.headers['x-hub-signature-256'] as string;
        
        let authenticated = false;
        
        if (authHeader && authHeader.startsWith('Bearer ')) {
            const token = authHeader.substring(7);
            if (safeCompare(token, secret)) {
                authenticated = true;
            }
        } else if (signatureHeader && req.rawBody) {
            const expectedSig = 'sha256=' + crypto.createHmac('sha256', secret).update(req.rawBody).digest('hex');
            if (safeCompare(signatureHeader, expectedSig)) {
                authenticated = true;
            }
        }

        if (!authenticated) {
            recordTier1Failure(clientIp);
            res.status(401).json({ error: 'Invalid webhook secret or signature.' });
            return;
        }

        // 4. Rate Limiting (Tier 2)
        await enforceTier2(slug);

        // 5. Payload Validation
        const payload = req.body;
        if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
            res.status(400).json({ error: 'Payload must be a single JSON object.' });
            return;
        }

        const lookupRaw = String(payload.lookup || '');
        const nameRaw = String(payload.name || '');
        const templateKeyRaw = String(payload.templateKey || '').trim().toLowerCase();
        
        if (!lookupRaw) {
            res.status(400).json({ error: "Field 'lookup' is required and cannot be empty." });
            return;
        }
        
        const lookupNorm = normalizeLookup(lookupRaw);
        if (lookupNorm.length < 3 || lookupNorm.length > 256) {
            res.status(400).json({ error: "Field 'lookup' must be between 3 and 256 characters." });
            return;
        }

        if (!nameRaw.trim()) {
            res.status(400).json({ error: "Field 'name' is required and cannot be empty." });
            return;
        }
        
        if (nameRaw.length > 120) {
            res.status(400).json({ error: "Field 'name' cannot exceed 120 characters." });
            return;
        }

        const activityData = activitySnap.data() || {};
        const templates = activityData.templates || {};
        
        if (templateKeyRaw && templateKeyRaw !== 'default' && !templates[templateKeyRaw]) {
            res.status(400).json({ error: `Invalid templateKey '${templateKeyRaw}'.` });
            return;
        }

        const additionalFields = payload.additionalFields && typeof payload.additionalFields === 'object' 
            ? Object.fromEntries(
                Object.entries(payload.additionalFields)
                    .filter(([_, v]) => typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean')
                    .map(([k, v]) => [k, String(v).slice(0, 500)])
              )
            : {};

        // 6. Policy A Execution via Transaction
        const lookupDocId = toLookupDocId(lookupNorm);
        const lookupRef = db.doc(`activities/${slug}/lookupKeys/${lookupDocId}`);
        const participantsCol = db.collection(`activities/${slug}/participants`);

        const result = await db.runTransaction(async (tx) => {
            const snap = await tx.get(lookupRef);
            if (snap.exists) {
                return { status: 200, action: 'retained_original', id: snap.data()?.participantId };
            }
            
            const newParticipantRef = participantsCol.doc();
            tx.set(newParticipantRef, {
                name: nameRaw.trim(),
                lookup: lookupNorm,
                ...(templateKeyRaw ? { templateKey: templateKeyRaw } : {}),
                additionalFields,
                certificateStatus: 'pending',
                createdAt: getAdmin().firestore.FieldValue.serverTimestamp(),
                updatedAt: getAdmin().firestore.FieldValue.serverTimestamp()
            });
            
            tx.set(lookupRef, {
                participantId: newParticipantRef.id,
                createdAt: getAdmin().firestore.FieldValue.serverTimestamp()
            });
            
            return { status: 201, action: 'created', id: newParticipantRef.id };
        });

        // Update Last Triggered At non-blocking
        db.doc(`activities/${slug}/secrets/webhook`).update({
            lastTriggeredAt: Date.now()
        }).catch(err => console.error('Failed to update lastTriggeredAt', err));

        if (result.status === 200) {
            res.status(200).json({
                success: true,
                action: 'retained_original',
                participantId: result.id,
                lookup: lookupNorm,
                message: 'Recipient already registered. Original record retained.'
            });
        } else {
            res.status(201).json({
                success: true,
                action: 'created',
                participantId: result.id,
                lookup: lookupNorm
            });
        }
    } catch (error: any) {
        if (error instanceof functions.https.HttpsError && error.code === 'resource-exhausted') {
            if (error.message.includes('Activity rate limit')) {
                res.setHeader('Retry-After', '60');
                res.status(429).json({ error: error.message });
            } else {
                res.status(429).json({ error: error.message });
            }
            return;
        }
        
        console.error('Webhook error:', error);
        res.status(500).json({ error: 'Internal processing error.' });
    }
});
