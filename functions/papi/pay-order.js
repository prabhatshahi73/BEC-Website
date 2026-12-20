// POST /papi/pay-order   body: { "orderId": "BEC0007" }   (client must be logged in)
// Creates a Razorpay order for that portal order. Amount = orders.total (GST included), from the DB.
import { json, getMe, orderNo, PAYABLE } from "./_rzp.js";

export async function onRequestPost({ request, env }) {
  const db = env.PDB;
  if (!db) return json({ error: "Database not connected." }, 500);
  if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET)
    return json({ error: "Payments are not configured yet." }, 500);

  const me = await getMe(db, request);
  if (!me) return json({ error: "Please sign in." }, 401);

  const b = await request.json().catch(() => ({}));
  const n = orderNo(b.orderId);
  const o = n && (await db.prepare("SELECT n,uid,st,total FROM orders WHERE n=?").bind(n).first());
  if (!o || o.uid !== me.id) return json({ error: "Order not found." }, 404);
  if (!PAYABLE.includes(o.st)) return json({ error: "This order is not awaiting payment." }, 409);

  const paise = Math.round(Number(o.total) * 100);
  if (!Number.isFinite(paise) || paise < 100) return json({ error: "Invalid amount." }, 400);

  const receipt = "BEC" + String(o.n).padStart(4, "0");
  const res = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: "Basic " + btoa(env.RAZORPAY_KEY_ID + ":" + env.RAZORPAY_KEY_SECRET),
    },
    body: JSON.stringify({ amount: paise, currency: "INR", receipt, notes: { order: receipt } }),
  });
  const rz = await res.json();
  if (!res.ok) {
    console.error("Razorpay order error", JSON.stringify(rz));
    return json({ error: "Could not start the payment. Please try again." }, 502);
  }

  await db.prepare("UPDATE orders SET rzp_order_id=? WHERE n=?").bind(rz.id, o.n).run();

  return json({
    key: env.RAZORPAY_KEY_ID,
    order_id: rz.id,
    amount: rz.amount,
    currency: rz.currency,
    receipt,
    name: me.name,
    email: me.email,
  });
}
