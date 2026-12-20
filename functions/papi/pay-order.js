// POST /papi/pay-order   body: { "quoteId": "<id>" }
// Creates a Razorpay order for a quote. The amount ALWAYS comes from the database.
import { json } from "./_rzp.js";

export async function onRequestPost({ request, env }) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid request" }, 400);
  }
  const quoteId = body && body.quoteId;
  if (!quoteId) return json({ error: "quoteId required" }, 400);

  // TODO (recommended): verify the logged-in client owns this quote,
  // using the same session check your other /papi routes use.

  // ---- ADJUST table/column names here if your schema differs ----
  const quote = await env.PDB
    .prepare("SELECT id, amount_inr, status FROM quotes WHERE id = ?")
    .bind(quoteId)
    .first();
  // ---------------------------------------------------------------

  if (!quote) return json({ error: "Quote not found" }, 404);
  if (quote.status === "paid") return json({ error: "Already paid" }, 409);

  const amountPaise = Math.round(Number(quote.amount_inr) * 100);
  if (!Number.isFinite(amountPaise) || amountPaise < 100)
    return json({ error: "Invalid amount" }, 400);

  const res = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Basic " + btoa(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`),
    },
    body: JSON.stringify({
      amount: amountPaise,
      currency: "INR",
      receipt: String(quote.id).slice(0, 40),
      notes: { quote_id: String(quote.id) },
    }),
  });

  const order = await res.json();
  if (!res.ok) {
    console.error("Razorpay order error", JSON.stringify(order));
    return json({ error: "Could not create payment order" }, 502);
  }

  await env.PDB
    .prepare("UPDATE quotes SET rzp_order_id = ? WHERE id = ?")
    .bind(order.id, quote.id)
    .run();

  return json({
    key: env.RAZORPAY_KEY_ID,
    order_id: order.id,
    amount: order.amount,
    currency: order.currency,
  });
}
