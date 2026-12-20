// POST /papi/verify-payment
// body: { razorpay_order_id, razorpay_payment_id, razorpay_signature }
import { hmacHex, safeEqual, json } from "./_rzp.js";

export async function onRequestPost({ request, env }) {
  let b;
  try {
    b = await request.json();
  } catch {
    return json({ ok: false, error: "Invalid request" }, 400);
  }
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = b || {};
  if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature)
    return json({ ok: false, error: "Missing fields" }, 400);

  const expected = await hmacHex(
    env.RAZORPAY_KEY_SECRET,
    `${razorpay_order_id}|${razorpay_payment_id}`
  );
  if (!safeEqual(expected, razorpay_signature))
    return json({ ok: false, error: "Signature mismatch" }, 400);

  // ---- ADJUST table/column names here if your schema differs ----
  await env.PDB
    .prepare(
      `UPDATE quotes
          SET status = 'paid',
              rzp_payment_id = ?,
              paid_at = datetime('now')
        WHERE rzp_order_id = ? AND status != 'paid'`
    )
    .bind(razorpay_payment_id, razorpay_order_id)
    .run();
  // ---------------------------------------------------------------

  return json({ ok: true });
}
