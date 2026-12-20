// Shared helpers for the Razorpay payment routes (not a route itself: no handler exported).

export const json = (d, s = 200) =>
  new Response(JSON.stringify(d), {
    status: s,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

export async function hmacHex(secret, data) {
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// Same session check the portal uses ([[path]].js): cookie bec_s -> sessions -> users
export async function getMe(db, request) {
  const tok = (request.headers.get("cookie") || "").match(/bec_s=([a-f0-9]+)/)?.[1];
  if (!tok) return null;
  return await db
    .prepare("SELECT u.id,u.role,u.name,u.email FROM sessions s JOIN users u ON u.id=s.uid WHERE s.token=? AND s.exp>?")
    .bind(tok, Date.now()).first();
}

// "BEC0007" -> 7
export const orderNo = (id) => parseInt(String(id || "").slice(3), 10) || 0;

// Same helpers as the portal: working-day delivery date + Indian date format
export const wd = (t, n) => {
  const d = new Date(t);
  while (n > 0) { d.setUTCDate(d.getUTCDate() + 1); if (d.getUTCDay() % 6) n--; }
  return d.getTime();
};
export const fd = (t) =>
  new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

export const PAYABLE = ["Awaiting payment", "Quote sent"];

// Marks the order paid, exactly like the admin "Paid" status does. Safe to call twice
// (verify-payment AND the webhook may both arrive): only the first call changes anything.
export async function markPaid(db, rzpOrderId, paymentId) {
  const o = await db
    .prepare("SELECT n,days,due,st FROM orders WHERE rzp_order_id=?")
    .bind(rzpOrderId).first();
  if (!o) return false;
  if (!PAYABLE.includes(o.st)) return true; // already paid / in progress / delivered

  const due = o.due || wd(Date.now(), o.days);
  const r = await db
    .prepare("UPDATE orders SET st='Paid', due=?, pay=? WHERE n=? AND st IN ('Awaiting payment','Quote sent')")
    .bind(due, "Razorpay " + paymentId, o.n).run();

  if (r.meta && r.meta.changes > 0) {
    await db
      .prepare("INSERT INTO msgs(n,f,t,at) VALUES(?,'s',?,?)")
      .bind(o.n, "Payment received. Status changed to Paid. Expected delivery by " + fd(due) + ".", Date.now())
      .run();
  }
  return true;
}
