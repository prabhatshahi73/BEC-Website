// POST /papi/rzp-webhook  — backup confirmation from Razorpay.
// Dashboard → Webhooks: URL https://bharatenvironmentconsultants.com/papi/rzp-webhook
// Events: payment.captured, payment.failed. Secret = RAZORPAY_WEBHOOK_SECRET.
import { hmacHex, safeEqual, json } from "./_rzp.js";

export async function onRequestPost({ request, env }) {
  const raw = await request.text(); // must be the RAW body for signature check
  const sig = request.headers.get("x-razorpay-signature") || "";

  const expected = await hmacHex(env.RAZORPAY_WEBHOOK_SECRET, raw);
  if (!safeEqual(expected, sig)) return json({ error: "Bad signature" }, 400);

  let evt;
  try {
    evt = JSON.parse(raw);
  } catch {
    return json({ error: "Bad JSON" }, 400);
  }

  if (evt.event === "payment.captured") {
    const p = evt.payload && evt.payload.payment && evt.payload.payment.entity;
    if (p && p.order_id) {
      // Idempotent: only updates if not already paid
      await env.PDB
        .prepare(
          `UPDATE quotes
              SET status = 'paid',
                  rzp_payment_id = ?,
                  paid_at = datetime('now')
            WHERE rzp_order_id = ? AND status != 'paid'`
        )
        .bind(p.id, p.order_id)
        .run();
    }
  }
  // Always 200 so Razorpay doesn't keep retrying for events we ignore
  return json({ ok: true });
}
