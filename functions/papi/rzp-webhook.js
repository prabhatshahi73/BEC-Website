// POST /papi/rzp-webhook : backup confirmation sent by Razorpay (works even if the client closes the tab).
// Razorpay Dashboard -> Webhooks: URL https://bharatenvironmentconsultants.com/papi/rzp-webhook
// Events: payment.captured. Secret = RAZORPAY_WEBHOOK_SECRET (Cloudflare secret).
import { json, hmacHex, safeEqual, markPaid } from "./_rzp.js";

export async function onRequestPost({ request, env }) {
  if (!env.RAZORPAY_WEBHOOK_SECRET) return json({ error: "Webhook not configured." }, 500);

  const raw = await request.text(); // RAW body is required for the signature
  const sig = request.headers.get("x-razorpay-signature") || "";
  const expected = await hmacHex(env.RAZORPAY_WEBHOOK_SECRET, raw);
  if (!safeEqual(expected, sig)) return json({ error: "Bad signature." }, 400);

  let evt;
  try { evt = JSON.parse(raw); } catch { return json({ error: "Bad JSON." }, 400); }

  if (evt.event === "payment.captured") {
    const p = evt.payload && evt.payload.payment && evt.payload.payment.entity;
    if (p && p.order_id && p.id) await markPaid(env.PDB, p.order_id, p.id);
  }
  return json({ ok: true }); // always 200 so Razorpay does not keep retrying
}
