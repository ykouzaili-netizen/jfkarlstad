"""Knapparnas hovring (Utseende → Rörelse → Knapparnas hovring).

- Standard är Genomslaget; valet sparas i adminpanelen och står i <html data-btn-hover>.
- Med Rörelse = Full får knappen ett täckskikt (.btn-cover) när muspekaren kommer in, och bläcket växer
  (circle för Genomslaget, ellipse för Tidvattnet). Täckskiktet är dolt för skärmläsare.
- Klick ger en ring; med Rörelse = Lugn finns inget bläck, bara tonen.

Kör mot nollställd databas:  npm run preview:node -- --reset
"""
from common import *


def hover_first_button(page: Page, path: str = "/"):
    page.goto(f"{BASE}{path}")
    page.wait_for_timeout(2600)  # introt och rubrikerna
    btn = page.locator("main .btn-primary:visible").first
    btn.scroll_into_view_if_needed()
    page.wait_for_timeout(900)
    box = btn.bounding_box()
    page.mouse.move(5, 5)
    page.mouse.move(box["x"] - 8, box["y"] + box["height"] / 2)
    page.mouse.move(box["x"] + 12, box["y"] + box["height"] / 2, steps=3)
    page.wait_for_timeout(900)
    return btn


def set_choice(page: Page, motion: str, hover: str) -> None:
    page.goto(f"{BASE}/admin/utseende")
    page.check(f"input[type=radio][name=motion_level][value={motion}]")
    page.check(f"input[type=radio][name=button_hover][value={hover}]")
    page.click("button[type=submit]:has-text('Spara utseende')")
    page.wait_for_url(re.compile(r"klart=sparat"))


with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={"width": 1280, "height": 900})
    errors: list[str] = []
    page.on("pageerror", lambda e: errors.append(str(e)))

    print("Standard: Genomslaget")
    page.goto(f"{BASE}/")
    check(page.evaluate("document.documentElement.dataset.btnHover") == "genomslag", "Genomslaget är standard")
    btn = hover_first_button(page)
    cover = btn.locator(":scope > .btn-cover")
    check(cover.count() == 1, "täckskiktet läggs i knappen vid hovring")
    check(cover.get_attribute("aria-hidden") == "true", "täckskiktet är dolt för skärmläsare")
    check(cover.locator(".sr-only, [id]").count() == 0, "kopian har inga sr-only-texter eller id:n")
    check("circle(" in cover.evaluate("e => getComputedStyle(e).clipPath"), "bläcket är en cirkel")
    check("is-ink" in (btn.get_attribute("class") or ""), "knappen är i bläckläge")
    page.mouse.move(5, 5)
    page.wait_for_timeout(700)
    check("is-ink" not in (btn.get_attribute("class") or ""), "bläcket dras tillbaka när muspekaren lämnar")
    page.screenshot(path=str(OUT / "knapp-genomslag.png"))

    print("Klick ger en ring")
    btn.evaluate("e => e.addEventListener('click', ev => ev.preventDefault())")
    btn.click()
    check(btn.locator(":scope > .btn-ring").count() == 1, "ringen skapas vid klick")
    page.wait_for_timeout(900)
    check(btn.locator(":scope > .btn-ring").count() == 0, "ringen försvinner av sig själv")

    print("Adminpanelen: byt till Tidvattnet")
    login(page)
    page.goto(f"{BASE}/admin/utseende")
    check(page.locator("input[type=radio][name=button_hover][value=genomslag]").is_checked(), "Genomslaget är förvalt i adminpanelen")
    check(page.locator("a.intro-try[href='/?knappar=tidvatten']").count() == 1, "länken Prova finns")
    set_choice(page, "full", "tidvatten")
    check(page.locator("input[type=radio][name=button_hover][value=tidvatten]").is_checked(), "valet Tidvattnet sparas")
    page.goto(f"{BASE}/")
    check(page.evaluate("document.documentElement.dataset.btnHover") == "tidvatten", "webbplatsen får Tidvattnet")
    btn = hover_first_button(page)
    check("ellipse(" in btn.locator(":scope > .btn-cover").evaluate("e => getComputedStyle(e).clipPath"), "bläcket stiger som en ellips")
    page.screenshot(path=str(OUT / "knapp-tidvatten.png"))

    print("Rörelse Lugn: bara tonen")
    set_choice(page, "lugn", "tidvatten")
    btn = hover_first_button(page)
    check(btn.locator(":scope > .btn-cover").count() == 0, "inget bläck med Rörelse = Lugn")
    check(float(btn.evaluate("e => getComputedStyle(e, '::after').opacity")) > 0.05, "knappen byter ton i stället")

    print("Prova utan att spara")
    set_choice(page, "full", "genomslag")
    page.goto(f"{BASE}/?knappar=tidvatten")
    page.wait_for_timeout(300)
    check(page.evaluate("document.documentElement.dataset.btnHover") == "tidvatten", "?knappar=tidvatten provar Tidvattnet")
    page.goto(f"{BASE}/")
    check(page.evaluate("document.documentElement.dataset.btnHover") == "genomslag", "sparat val gäller igen utan parametern")

    print("Mobil: ingen hovring, men klicket fungerar")
    mob = browser.new_page(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True)
    mob.goto(f"{BASE}/om-oss")
    mob.wait_for_timeout(1500)
    mbtn = mob.locator("main .btn-primary:visible").first
    mbtn.scroll_into_view_if_needed()
    mbtn.evaluate("e => e.addEventListener('click', ev => ev.preventDefault())")
    mbtn.tap()
    check(mbtn.locator(":scope > .btn-cover").count() == 0, "inget täckskikt vid tryck i mobilen")
    check(mbtn.locator(":scope > .btn-ring").count() == 1, "ringen syns vid tryck i mobilen")
    check(mob.evaluate("document.documentElement.scrollWidth") <= 390, "ingen sidledsskroll i mobilen")

    check(not errors, f"inga JavaScript-fel {errors}")
    browser.close()

done()
