// POST /papi/verify-payment   (client must be logged in)
// body: { razorpay_order_id, razorpay_payment_id, razorpay_signature }
import { json, getMe, hmacHex, safeEqual, markPaid } from "./_rzp.js";

export async function onRequestPost({ request, env }) {
  const db = env.PDB;
  if (!db) return json({ ok: false, error: "Database not connected." }, 500);

  const me = await getMe(db, request);
  if (!me) return json({ ok: false, error: "Please sign in." }, 401);

  const b = await request.json().catch(() => ({}));
  const { razorpay_order_id: oid, razorpay_payment_id: pid, razorpay_signature: sig } = b;
  if (!oid || !pid || !sig) return json({ ok: false, error: "Missing fields." }, 400);

  const o = await db.prepare("SELECT uid FROM orders WHERE rzp_order_id=?").bind(oid).first();
  if (!o || o.uid !== me.id) return json({ ok: false, error: "Order not found." }, 404);

  const expected = await hmacHex(env.RAZORPAY_KEY_SECRET, oid + "|" + pid);
  if (!safeEqual(expected, sig)) return json({ ok: false, error: "Payment could not be verified." }, 400);

  await markPaid(db, oid, pid);
  return json({ ok: true });
}
