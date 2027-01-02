"""Opens the public pages in a real browser and fails on server errors or page script errors.
Run:  python3 tests/smoke/pages.py http://localhost:3111"""
import sys
from playwright.sync_api import sync_playwright

base = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:3000"
pages = ["/", "/about", "/farm", "/produce", "/shop", "/shop?q=egg&sort=price_asc", "/cart", "/checkout", "/traceability",
         "/traceability/KLF-000000-ABCDEF", "/journal", "/contact", "/trust", "/privacy", "/terms", "/returns", "/delivery", "/faq", "/track", "/login", "/register", "/dashboard", "/account/orders", "/no-such-page"]
bad = []
with sync_playwright() as p:
    browser = p.chromium.launch()
    for width in (1280, 390):
        page = browser.new_page(viewport={"width": width, "height": 800})
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        for path in pages:
            errors.clear()
            r = page.goto(base + path, wait_until="load")
            page.wait_for_timeout(700)
            wide = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
            expected = 404 if path == "/no-such-page" else 200
            problems = ([f"status {r.status}"] if r.status != expected else []) + errors[:2] + ([f"scrolls sideways by {wide}px"] if wide > 2 else [])
            print(f"{width:>5} {path:<36} -> {page.url.replace(base, ''):<28} {'OK' if not problems else problems}")
            bad += problems
        page.close()
    # the cart survives a reload and the header counts it
    page = browser.new_page()
    page.goto(base + "/cart")
    page.evaluate("localStorage.setItem('klantis.cart.v1', JSON.stringify([{productId:'11111111-1111-4111-8111-111111111111',quantity:2}]))")
    page.reload(wait_until="load")
    page.wait_for_timeout(2500)
    ok = page.get_by_role("link", name="Cart, 1 item").count() == 1 and page.get_by_text("no longer for sale").count() == 1
    print("cart behaves after reload:", "OK" if ok else "FAIL")
    if not ok: bad.append("cart")
    # the contact form really sends (start the app with SUPABASE_SERVICE_ROLE_KEY=fake)
    page = browser.new_page()
    page.goto(base + "/contact", wait_until="load")
    page.wait_for_timeout(1500)
    page.fill("#name", "Smoke Test"); page.fill("#phone", "0241234567"); page.fill("#message", "Hello from the smoke test")
    page.get_by_role("button", name="Send message").click()
    try:
        page.get_by_text("Your message has reached the farm").wait_for(timeout=8000); print("contact form sends: OK")
    except Exception:
        print("contact form sends: FAIL"); bad.append("contact")
    # signed-out shoppers are offered guest checkout, not forced to sign in
    page = browser.new_page()
    page.goto(base + "/checkout", wait_until="load")
    ok = "/checkout" in page.url and page.get_by_role("button", name="Continue as guest").count() == 1
    print("guest checkout offered:", "OK" if ok else "FAIL (start the app with PAYSTACK_SECRET_KEY, SUPABASE_SERVICE_ROLE_KEY and NEXT_PUBLIC_SITE_URL set)")
    if not ok: bad.append("guest")
    browser.close()
print("PROBLEMS:", len(bad))
sys.exit(1 if bad else 0)
