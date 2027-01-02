// Run: npx tsx tests/commerce.test.mts
import fs from "node:fs";
import path from "node:path";
import { createHmac } from "node:crypto";
const c = await import("../lib/commerce");
const pc = await import("../lib/payments-core");
const ps = await import("../lib/paystack");
const rd = await import("../lib/redirects");
const root = path.resolve(import.meta.dirname, "..");
let fails = 0;
const t = (name: string, ok: boolean, extra = "") => { console.log(ok ? "PASS" : "FAIL", name, ok ? "" : extra); if (!ok) fails++; };
const throws = async (f: () => Promise<unknown>) => { try { await f(); return false; } catch { return true; } };

// ---------- money ----------
t("toMinor basic", c.toMinor(127.5) === 12750 && c.toMinor("45") === 4500 && c.toMinor(0) === 0);
t("toMinor never has float drift", c.toMinor(0.1 + 0.2) === 30 && c.toMinor(19.99) === 1999);
t("toMinor rejects junk", (() => { try { c.toMinor(-1); return false; } catch { return true; } })() && (() => { try { c.toMinor("abc"); return false; } catch { return true; } })());
t("formatMoney", c.formatMoney(12750) === "GHS 127.50" && c.formatMoney(150000) === "GHS 1,500.00");
t("hundredths", c.hundredths(3) === 300 && c.hundredths(0.01) === 1 && c.hundredths(1.15) === 115 && c.hundredths(2.675) === 268);
t("line total: whole numbers", c.lineMinor(4500, 2) === 9000 && c.lineMinor(1250, 3) === 3750);
t("line total: the case floats get wrong (12.50 x 1.15 = 14.375 -> 14.38)", c.lineMinor(1250, 1.15) === 1438);
t("line total: half rounds up like the database", c.lineMinor(1250, 3.33) === 4163 && c.lineMinor(1, 0.5) === 1);
t("line total never loses a pesewa to float error (quantities have 2 decimals)", [0.1, 0.2, 0.3, 0.7, 1.1, 1.15, 2.67, 9.99].every((q) => [1, 25, 99, 1250, 4999].every((p) => Math.abs(c.lineMinor(p, q) - p * q) <= 0.5 + 1e-6)));
t("totals", (() => { const x = c.totals([{ lineMinor: 9000 }, { lineMinor: 3750 }], 1500); return x.subtotalMinor === 12750 && x.totalMinor === 14250 && x.deliveryMinor === 1500; })());
t("totals of an empty cart", c.totals([]).totalMinor === 0);

// ---------- cart ----------
const A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222";
t("clamp quantities", c.clampQty(0) === 0.01 && c.clampQty(-5) === 0.01 && c.clampQty(5000) === 1000 && c.clampQty(2.499) === 2.5 && c.clampQty(NaN) === 0.01);
t("parseCart: junk becomes empty", c.parseCart(null).length === 0 && c.parseCart("not json").length === 0 && c.parseCart({}).length === 0 && c.parseCart("[1,2,3]").length === 0);
t("parseCart: bad ids and quantities are dropped", c.parseCart([{ productId: "x", quantity: 1 }, { productId: A, quantity: -1 }, { productId: A, quantity: "abc" }, { productId: A, quantity: 2 }]).length === 1);
t("parseCart: duplicates merge", (() => { const r = c.parseCart([{ productId: A, quantity: 1 }, { productId: A, quantity: 2 }]); return r.length === 1 && r[0].quantity === 3; })());
t("parseCart: accepts a JSON string", c.parseCart(JSON.stringify([{ productId: A, quantity: 4 }]))[0].quantity === 4);
t("parseCart: at most 20 lines", c.parseCart(Array.from({ length: 30 }, (_, i) => ({ productId: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`, quantity: 1 }))).length === 20);
t("add to cart", c.addToCart([], A, 2)[0].quantity === 2 && c.addToCart([{ productId: A, quantity: 2 }], A, 1)[0].quantity === 3);
t("adding a bad id changes nothing", c.addToCart([], "nope", 1).length === 0);
t("the 21st different product is refused", c.addToCart(c.parseCart(Array.from({ length: 20 }, (_, i) => ({ productId: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`, quantity: 1 }))), B, 1).length === 20);
t("set and remove", c.setQuantity([{ productId: A, quantity: 2 }], A, 5)[0].quantity === 5 && c.setQuantity([{ productId: A, quantity: 2 }], A, 0).length === 0 && c.removeFromCart([{ productId: A, quantity: 1 }, { productId: B, quantity: 1 }], A).length === 1);
t("cart count is lines, not units", c.cartCount([{ productId: A, quantity: 40 }]) === 1);

// ---------- checkout details ----------
const ok = { name: "Ama Mensah", phone: "024 123 4567", method: "Pickup", address: "", notes: "" };
t("a good checkout", c.validateCheckout(ok) === null);
t("short name", c.validateCheckout({ ...ok, name: "A" }) !== null);
t("bad phone", c.validateCheckout({ ...ok, phone: "12" }) !== null && c.validateCheckout({ ...ok, phone: "abcdefghij" }) !== null);
t("phone formats accepted", ["0241234567", "024-123-4567", "(024) 123 4567", "+233241234567"].every((p) => c.validateCheckout({ ...ok, phone: p }) === null));
t("delivery needs an address", c.validateCheckout({ ...ok, method: "Delivery" }) !== null && c.validateCheckout({ ...ok, method: "Delivery", address: "12 Palm Street" }) === null);
t("unknown method", c.validateCheckout({ ...ok, method: "Teleport" }) !== null);
t("long note", c.validateCheckout({ ...ok, notes: "x".repeat(501) }) !== null);
t("phone normalising", c.normalizePhone("(024) 123-4567") === "0241234567");

// ---------- Paystack signature ----------
const secret = "sk_test_abc123";
const body = JSON.stringify({ event: "charge.success", data: { reference: "KFABCDEF12345678", amount: 12750 } });
const sig = createHmac("sha512", secret).update(body).digest("hex");
t("a correct signature passes", c.verifyPaystackSignature(body, sig, secret));
t("uppercase hex still passes", c.verifyPaystackSignature(body, sig.toUpperCase(), secret));
t("a changed body fails", !c.verifyPaystackSignature(body.replace("12750", "1"), sig, secret));
t("a wrong secret fails", !c.verifyPaystackSignature(body, sig, "sk_test_other"));
t("missing signature fails", !c.verifyPaystackSignature(body, null, secret) && !c.verifyPaystackSignature(body, "", secret) && !c.verifyPaystackSignature(body, undefined, secret));
t("a missing secret fails closed", !c.verifyPaystackSignature(body, sig, ""));
t("a short or long signature fails without throwing", !c.verifyPaystackSignature(body, "abc", secret) && !c.verifyPaystackSignature(body, sig + "00", secret));
t("whitespace around the signature is tolerated", c.verifyPaystackSignature(body, ` ${sig} `, secret));

// ---------- events and responses ----------
t("parse a charge.success event", (() => { const e = c.parsePaystackEvent(body); return e?.event === "charge.success" && e.reference === "KFABCDEF12345678"; })());
t("the webhook figures are not even read", !("amount" in (c.parsePaystackEvent(body) as object)));
t("junk events are null", c.parsePaystackEvent("nope") === null && c.parsePaystackEvent("{}") === null && c.parsePaystackEvent("[]") === null);
t("a hostile reference is dropped", c.parsePaystackEvent(JSON.stringify({ event: "charge.success", data: { reference: "x'; drop table payments;--" } }))?.reference === null);
t("reference rule", c.REFERENCE_RE.test("KF12345678ABCDEF12") && !c.REFERENCE_RE.test("a b") && !c.REFERENCE_RE.test("ab") && !c.REFERENCE_RE.test("x".repeat(101)));
t("sanitise keeps safe fields only", (() => { const s = c.sanitizePaystackData({ status: "success", channel: "card", amount: 1, authorization: { last4: "4081", bin: "408408" }, customer: { email: "a@b.c" }, reference: "r" }); return s.status === "success" && !("authorization" in s) && !("customer" in s); })());
const goodVerify = { status: true, data: { status: "success", reference: "KFREF123456", amount: 12750, currency: "GHS", channel: "mobile_money", authorization: { last4: "x" } } };
t("parse a verify response", (() => { const v = c.parseVerifyResponse(goodVerify); return v?.amountMinor === 12750 && v.currency === "GHS" && v.channel === "mobile_money" && !("authorization" in v.data); })());
t("bad verify responses are null", c.parseVerifyResponse(null) === null && c.parseVerifyResponse({ status: false }) === null && c.parseVerifyResponse({ status: true, data: { status: "success", reference: "r", amount: "12.5", currency: "GHS" } }) === null && c.parseVerifyResponse({ status: true, data: { status: "success", reference: "r", amount: -5, currency: "GHS" } }) === null);

// ---------- Paystack client with a fake network ----------
type Call = { url: string; init: RequestInit };
const fake = (respond: (u: string) => { ok?: boolean; body?: unknown; throws?: boolean }) => { const calls: Call[] = []; const f = (async (url: string, init: RequestInit) => { calls.push({ url, init }); const r = respond(url); if (r.throws) throw new Error("socket hang up sk_test_abc123"); return { ok: r.ok ?? true, json: async () => r.body } as Response; }) as unknown as typeof fetch; return { f, calls }; };
{
  const n = fake(() => ({ body: { status: true, data: { authorization_url: "https://checkout.paystack.com/abc", access_code: "x" } } }));
  const r = await ps.initializeTransaction({ email: "a@b.c", amountMinor: 12750, reference: "KFREF123456", callbackUrl: "https://farm.example/checkout/return" }, { fetchImpl: n.f, secret });
  const sent = JSON.parse(String(n.calls[0].init.body));
  t("initialize returns the payment page", r.authorizationUrl === "https://checkout.paystack.com/abc");
  t("initialize sends the secret as a Bearer token to Paystack only", (n.calls[0].init.headers as Record<string, string>).Authorization === `Bearer ${secret}` && n.calls[0].url.startsWith("https://api.paystack.co/"));
  t("initialize sends an integer amount in pesewas, GHS, our reference and callback", sent.amount === 12750 && Number.isInteger(sent.amount) && sent.currency === "GHS" && sent.reference === "KFREF123456" && sent.callback_url === "https://farm.example/checkout/return");
}
t("a payment page on another host is refused", await throws(() => ps.initializeTransaction({ email: "a@b.c", amountMinor: 100, reference: "KFREF123456", callbackUrl: "https://x" }, { fetchImpl: fake(() => ({ body: { status: true, data: { authorization_url: "https://evil.example/pay" } } })).f, secret })));
t("a look-alike host is refused", await throws(() => ps.initializeTransaction({ email: "a@b.c", amountMinor: 100, reference: "KFREF123456", callbackUrl: "https://x" }, { fetchImpl: fake(() => ({ body: { status: true, data: { authorization_url: "https://paystack.com.evil.example/pay" } } })).f, secret })));
t("a non-https payment page is refused", await throws(() => ps.initializeTransaction({ email: "a@b.c", amountMinor: 100, reference: "KFREF123456", callbackUrl: "https://x" }, { fetchImpl: fake(() => ({ body: { status: true, data: { authorization_url: "http://checkout.paystack.com/abc" } } })).f, secret })));
t("an HTTP error becomes a friendly error", await throws(() => ps.initializeTransaction({ email: "a@b.c", amountMinor: 100, reference: "KFREF123456", callbackUrl: "https://x" }, { fetchImpl: fake(() => ({ ok: false, body: { message: "Invalid key" } })).f, secret })));
t("a network failure does not leak details (or the key)", await (async () => { try { await ps.verifyTransaction("KFREF123456", { fetchImpl: fake(() => ({ throws: true })).f, secret }); return false; } catch (e) { return e instanceof ps.PaystackError && !String((e as Error).message).includes("sk_test") && !String((e as Error).message).includes("socket"); } })());
t("a missing key fails closed", await throws(() => ps.verifyTransaction("KFREF123456", { fetchImpl: fake(() => ({ body: {} })).f, secret: "" })));
{
  const n = fake(() => ({ body: goodVerify }));
  const v = await ps.verifyTransaction("KFREF123456/../x", { fetchImpl: n.f, secret });
  t("verify encodes the reference in the URL", n.calls[0].url === "https://api.paystack.co/transaction/verify/KFREF123456%2F..%2Fx" && v?.amountMinor === 12750);
}

// ---------- settlement decisions ----------
const tx = (o: Partial<{ status: string; reference: string; amountMinor: number; currency: string; channel: string }> = {}) => ({ status: "success", reference: "KFREF123456", amountMinor: 12750, currency: "GHS", channel: "card", data: { status: "success" }, ...o });
const mkDeps = (verified: ReturnType<typeof tx> | null, confirmResult = "confirmed") => { const log: string[] = []; const args: unknown[] = []; return { log, args, deps: { verify: async () => verified, confirm: async (a: unknown) => { log.push("confirm"); args.push(a); return confirmResult; }, fail: async () => { log.push("fail"); } } as import("../lib/payments-core").SettleDeps }; };
{
  const m = mkDeps(tx());
  t("a successful payment is confirmed once, with PAYSTACK's amount and currency", await pc.settleReference("KFREF123456", m.deps) === "confirmed" && m.log.join() === "confirm" && (m.args[0] as { amountMinor: number }).amountMinor === 12750 && (m.args[0] as { currency: string }).currency === "GHS");
}
{ const m = mkDeps(tx({ amountMinor: 100 }), "mismatch"); t("a wrong amount is passed through so the database can refuse it", await pc.settleReference("KFREF123456", m.deps) === "mismatch" && (m.args[0] as { amountMinor: number }).amountMinor === 100); }
{ const m = mkDeps(tx(), "already_confirmed"); t("a repeat is reported, not re-processed", await pc.settleReference("KFREF123456", m.deps) === "already_confirmed"); }
{ const m = mkDeps(tx({ status: "failed" })); t("a failed payment is recorded as failed, never confirmed", await pc.settleReference("KFREF123456", m.deps) === "failed" && m.log.join() === "fail"); }
{ const m = mkDeps(tx({ status: "abandoned" })); t("an abandoned payment is not confirmed", await pc.settleReference("KFREF123456", m.deps) === "failed" && !m.log.includes("confirm")); }
{ const m = mkDeps(tx({ status: "ongoing" })); t("a payment still in progress changes nothing", await pc.settleReference("KFREF123456", m.deps) === "pending" && m.log.length === 0); }
{ const m = mkDeps(tx({ reference: "SOMETHINGELSE1" })); t("Paystack answering for a different reference is refused", await pc.settleReference("KFREF123456", m.deps) === "error" && m.log.length === 0); }
{ const m = mkDeps(null); t("an unreadable answer is an error, nothing recorded", await pc.settleReference("KFREF123456", m.deps) === "error" && m.log.length === 0); }
{ const m = mkDeps(tx(), "weird"); t("an unexpected database answer is an error", await pc.settleReference("KFREF123456", m.deps) === "error"); }
{ const m = mkDeps(tx()); t("an invalid reference never reaches Paystack or the database", await pc.settleReference("bad ref!", m.deps) === "unknown_reference" && m.log.length === 0); }
t("a provider outage throws so the webhook is retried", await throws(() => pc.settleReference("KFREF123456", { verify: async () => { throw new Error("down"); }, confirm: async () => "confirmed", fail: async () => undefined })));

// ---------- tracking and staff steps ----------
const keys = (o: { status: string; payment_status: string; delivery_method: string }) => c.trackingSteps(o).filter((s) => s.done).map((s) => s.key).join();
t("a new unpaid order has only 'placed'", keys({ status: "Pending", payment_status: "Pending Payment", delivery_method: "Pickup" }) === "placed");
t("paid", keys({ status: "Confirmed", payment_status: "Paid", delivery_method: "Pickup" }) === "placed,paid");
t("ready for pickup wording", c.trackingSteps({ status: "Ready", payment_status: "Paid", delivery_method: "Pickup" }).some((s) => s.label === "Ready for pickup") && c.trackingSteps({ status: "Ready", payment_status: "Paid", delivery_method: "Delivery" }).some((s) => s.label === "Delivered"));
t("exactly one current step", [{ status: "Pending", payment_status: "Pending Payment", delivery_method: "Pickup" }, { status: "Delivered", payment_status: "Paid", delivery_method: "Delivery" }].every((o) => c.trackingSteps(o).filter((s) => s.current).length === 1));
t("cancelled shows only that", c.trackingSteps({ status: "Cancelled", payment_status: "Refunded", delivery_method: "Pickup" }).length === 1);
t("staff can only move a PAID order forward", c.nextStatuses("Pending", "Pending Payment").join() === "Cancelled" && c.nextStatuses("Confirmed", "Paid").join() === "Processing" && c.nextStatuses("Ready", "Paid").join() === "Delivered");
t("a paid order can't be cancelled until refunded", !c.nextStatuses("Confirmed", "Paid").includes("Cancelled") && c.nextStatuses("Confirmed", "Refunded").includes("Cancelled"));
t("Delivered and Cancelled are final", c.nextStatuses("Delivered", "Paid").length === 0 && c.nextStatuses("Cancelled", "Refunded").length === 0);
const sql = fs.readFileSync(path.join(root, "supabase/migrations/0029_commerce.sql"), "utf8");
t("the staff steps match the database rules", sql.includes("when 'Pending'    then new.status in ('Confirmed', 'Cancelled')") && sql.includes("when 'Ready'      then new.status in ('Delivered', 'Cancelled')"));
t("the quantity limits match the database", sql.includes("quantity < 0.01 or quantity > 1000") && c.MIN_QTY === 0.01 && c.MAX_QTY === 1000);
t("the line limit matches the database", sql.includes("not between 1 and 20") && c.MAX_LINES === 20);
t("the hold length is 30 minutes", sql.includes("now() + interval '30 minutes'"));

// ---------- redirects ----------
t("same-site paths pass", rd.safeNextPath("/checkout") === "/checkout" && rd.safeNextPath("/account/orders/1?x=2") === "/account/orders/1?x=2");
t("external or tricky paths are refused", [null, "", "https://evil.com", "//evil.com", "/\\evil.com", "javascript:alert(1)", "/a://b", "evil", "/\u0000x"].every((p) => rd.safeNextPath(p) === null));
t("a fallback is used", rd.safeNextPath("https://evil.com", "/dashboard") === "/dashboard");

// ---------- pricing the cart from the live catalogue ----------
{
  const prod = (o: Record<string, unknown>) => ({ id: A, slug: "eggs", name: "Eggs", description: "", price: 12.5, priceOnRequest: false, unit: "tray", badge: "", categorySlug: "", categoryName: "", stock: "In Stock" as const, available: null, images: [], ...o });
  const one = (q: number, o: Record<string, unknown> = {}) => c.priceCart([{ productId: A, quantity: q }], [prod(o)]).lines[0];
  t("a line is priced from the catalogue", one(2).lineMinor === 2500 && one(2).sellable && one(2).problem === null);
  t("price on request can't be ordered or charged", !one(1, { priceOnRequest: true }).sellable && one(1, { priceOnRequest: true }).lineMinor === 0);
  t("out of stock is flagged", one(1, { stock: "Out of Stock" }).problem === "Out of stock.");
  t("more than is left is flagged", one(5, { stock: "Low Stock", available: 3 }).problem === "Only 3 left.");
  const gone = c.priceCart([{ productId: B, quantity: 1 }], [prod({})]);
  t("a product no longer for sale is reported, not priced", gone.lines.length === 0 && gone.missing[0] === B);
}
{
  const saved = { ...process.env };
  process.env.PAYSTACK_SECRET_KEY = "x"; process.env.SUPABASE_SERVICE_ROLE_KEY = "y"; delete process.env.NEXT_PUBLIC_SITE_URL;
  t("no site address means checkout stays off", ps.isCheckoutReady() === false);
  process.env.NEXT_PUBLIC_SITE_URL = "https://farm.example";
  t("checkout is on with all three settings", ps.isCheckoutReady() === true);
  delete process.env.PAYSTACK_SECRET_KEY;
  t("no Paystack key means checkout stays off", ps.isCheckoutReady() === false);
  process.env = saved;
}
t("the browser-safe cart module has no server imports", !/from "node:|lib\/paystack|lib\/supabase/.test(fs.readFileSync(path.join(root, "lib/cart.ts"), "utf8")));
t("no client component imports the server commerce module", fs.readdirSync(path.join(root, "components"), { recursive: true }).map(String).filter((f) => f.endsWith(".tsx")).every((f) => { const s = fs.readFileSync(path.join(root, "components", f), "utf8"); return !/^\s*"use client"/.test(s) || !s.includes('"@/lib/commerce"'); }));
t("the order is only created after checking payments are on", (() => { const s = fs.readFileSync(path.join(root, "lib/actions/checkout.ts"), "utf8"); const f = s.slice(s.indexOf("function placeOrderAndStartPayment")); return f.indexOf("isCheckoutReady()") > -1 && f.indexOf("isCheckoutReady()") < f.indexOf('rpc("place_order"'); })());

// ---------- where the secrets can and can't go ----------
const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.name === "node_modules" || e.name === ".next" ? [] : e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);
const sources = [...walk(path.join(root, "app")), ...walk(path.join(root, "components")), ...walk(path.join(root, "lib"))].filter((f) => /\.tsx?$/.test(f));
const read = (f: string) => fs.readFileSync(f, "utf8");
const clientFiles = sources.filter((f) => /^\s*["']use client["']/.test(read(f)));
t("client components found", clientFiles.length > 10);
t("no client component imports the admin client, Paystack or payments code", clientFiles.every((f) => !/lib\/supabase\/admin|lib\/paystack|lib\/payments/.test(read(f))), clientFiles.filter((f) => /lib\/supabase\/admin|lib\/paystack|lib\/payments/.test(read(f))).join());
t("the secret keys are never exposed as NEXT_PUBLIC_", sources.every((f) => !/NEXT_PUBLIC_(PAYSTACK|SUPABASE_SERVICE)/.test(read(f))));
t("only server files read the secret key", sources.filter((f) => /PAYSTACK_SECRET_KEY|SUPABASE_SERVICE_ROLE_KEY/.test(read(f))).every((f) => !clientFiles.includes(f)));
t("the admin client is used only by payments, messaging, enquiries and error records", sources.filter((f) => /lib\/supabase\/admin/.test(read(f)) && !/lib\/supabase\/admin\.ts$/.test(f)).every((f) => /lib\/(payments|messaging|contact|monitoring|tracking)\.ts$/.test(f)), sources.filter((f) => /lib\/supabase\/admin/.test(read(f))).join());
t("the webhook verifies the signature before doing anything", (() => { const s = read(path.join(root, "app/api/webhooks/paystack/route.ts")); return s.indexOf("verifyPaystackSignature") > -1 && s.indexOf("verifyPaystackSignature") < s.indexOf("settlePaymentByReference"); })());
t("the webhook never reads an amount from the request", !/\.amount\b|\["amount"\]|data\.amount|amountMinor/.test(read(path.join(root, "app/api/webhooks/paystack/route.ts"))));
{
  const env = { BREVO_API_KEY: "k", MAIL_FROM: "a@b.co" };
  const m = await import("../lib/messaging-core");
  t("only configured channels are sent", m.configuredChannels(env).join() === "email" && m.configuredChannels({}).length === 0);
  t("Ghana numbers are sent in 233 form", m.smsNumber("024 123 4567") === "233241234567" && m.smsNumber("+233241234567") === "233241234567");
}
process.exit(fails ? 1 : 0);
