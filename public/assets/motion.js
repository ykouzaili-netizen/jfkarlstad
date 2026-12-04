/* JFK – rörelse och animationer (progressiv förbättring).
 *
 * Nivån väljs i adminpanelen (Utseende → Rörelse) och står i <html data-motion="full|lugn|av">.
 * Vid "Av" laddas inte filen alls. Grundregler:
 *  - Inget döljs i HTML/CSS. Skriptet döljer bara sådant som ligger nedanför skärmen, och visar det
 *    när besökaren skrollar dit. Går något fel syns sidan precis som utan skriptet.
 *  - "Minska rörelse" i telefonen/datorn går alltid före – då gör skriptet ingenting.
 *  - Allt som följer skrollningen körs i en enda requestAnimationFrame och rör bara transform/opacity.
 */
(function () {
  "use strict";
  var root = document.documentElement;
  var level = root.getAttribute("data-motion");
  if (level !== "full" && level !== "lugn") return;
  if (!window.matchMedia || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  if (!("IntersectionObserver" in window)) return;
  var FULL = level === "full";

  function $$(sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  /* ---------- 1. Innehåll som kommer fram ---------- */

  // Rubriker där orden glider upp ett i taget (i Lugn: bara en toning).
  var HEADINGS = "main :is(.section-title, .cta-title, .insta-title)";
  // Enstaka block som glider upp.
  var BLOCKS = [
    ".section-lead", ".section-link", ".prose", ".page-section-lead", ".intro-copy > .arrow-link",
    ".cta-panel", ".partner-footer", ".empty-state", ".insta-profile", ".insta-actions", ".insta-feed",
    ".insta-empty", ".about-intro-grid > *", ".content-photo", ".aside-card", ".form-card",
  ].map(function (s) { return "main " + s; }).join(",");
  // Listor och rutnät: barnen kommer fram ett efter ett. Statistikrutorna (.stat-grid) är medvetet inte med –
  // de ska stå på plats med rätt siffror direkt när sidan laddas.
  var GROUPS = [
    ".card-grid", ".value-grid", ".partner-main", ".honor-grid", ".rep-grid", ".position-grid",
    ".person-grid", ".package-grid", ".gallery-grid", ".committee-grid", ".cm-grid", ".step-list",
    ".hk-vitrine", ".hd-coins",
    ".purpose-list", ".job-list", ".doc-list", ".faq-list", ".contact-list", ".check-list",
  ].map(function (s) { return "main " + s + " > *"; }).join(",");
  // Bilder som avtäcks (bara i Full).
  var IMAGES = "main .intro-media > div, main .content-photo";
  // Delar av sidan där inget ska röra sig (karuseller, band, toppen, genvägsmenyn, kalendern).
  var SKIP = ".hero, .section-nav, [data-carousel], [data-marquee], .wordband, .cal-grid, [data-deck], .hb-panels, .hb-rack";

  var vh = window.innerHeight;

  /** Ligger elementet nedanför skärmen just nu? Avsnitt längre ned är inte uppritade än
   *  (content-visibility), så då frågar vi avsnittet i stället för elementet. */
  function below(el) {
    var section = el.closest("main > *");
    if (section) {
      var r = section.getBoundingClientRect();
      if (r.top > vh) return true;
      if (r.bottom < 0) return false;
    }
    return el.getBoundingClientRect().top > vh * 0.94;
  }

  /** Delar upp rubrikens text i ord: <span class="sw"><span>ord</span></span>. Bara rena textrubriker. */
  function splitWords(el) {
    for (var i = 0; i < el.childNodes.length; i++) if (el.childNodes[i].nodeType !== 3) return false;
    var words = el.textContent.trim().split(/\s+/);
    if (!words.length || words.length > 24) return false;
    el.textContent = "";
    words.forEach(function (w, n) {
      if (n) el.appendChild(document.createTextNode(" "));
      var outer = document.createElement("span");
      var inner = document.createElement("span");
      outer.className = "sw";
      inner.textContent = w;
      inner.style.setProperty("--wi", String(n));
      outer.appendChild(inner);
      el.appendChild(outer);
    });
    return true;
  }

  var marked = new Set();
  /** Ligger elementet i något som redan kommer fram, eller i en hopfälld ruta (<details>)?
   *  Innehåll i en stängd <details> ritas inte och skulle annars vara osynligt när rutan öppnas. */
  function covered(el) {
    for (var n = el.parentElement; n && n.tagName !== "MAIN"; n = n.parentElement) {
      if (marked.has(n) || n.tagName === "DETAILS") return true;
    }
    return false;
  }
  function mark(el, kind, delay) {
    if (marked.has(el) || el.closest(SKIP) || covered(el)) return;
    if (!below(el)) return;
    marked.add(el);
    el.classList.add("rv");
    if (kind) el.classList.add(kind);
    if (delay) el.style.setProperty("--rv-delay", delay + "s");
  }

  // Startsidan: avsnittens rubriker numreras 01, 02 … i den ordning styrelsen har lagt avsnitten.
  if (FULL && document.querySelector("main > .hero")) {
    $$("main > section .section-title").forEach(function (h, i) { h.setAttribute("data-n", (i < 9 ? "0" : "") + (i + 1)); });
  }

  // Listorna först: ett kort kommer fram som en helhet, utan att texten i det animeras för sig.
  $$(GROUPS).forEach(function (el) {
    var i = Array.prototype.indexOf.call(el.parentNode.children, el);
    // Kolumnvis fördröjning: i ett rutnät med tre kolumner kommer rad två i samma takt som rad ett.
    mark(el, "", Math.min(i % 4, 3) * 0.09);
  });
  $$(HEADINGS).forEach(function (h) {
    if (h.closest(SKIP) || covered(h) || !below(h)) return;
    mark(h, FULL && splitWords(h) ? "rv-words" : "");
  });
  if (FULL) $$(IMAGES).forEach(function (el) { mark(el, "rv-img"); });
  $$(BLOCKS).forEach(function (el) { mark(el, ""); });

  function done(el) {
    el.classList.remove("rv", "rv-words", "rv-img", "is-in");
    el.style.removeProperty("--rv-delay");
  }

  function reveal(el) {
    el.classList.add("is-in");
    // När animationen är klar tas klasserna bort, så att kortens egna hover-effekter gäller igen.
    var wait = (parseFloat(el.style.getPropertyValue("--rv-delay")) || 0) * 1000 + (el.classList.contains("rv-words") ? 2200 : 1900);
    window.setTimeout(function () { done(el); }, wait);
  }

  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (!e.isIntersecting) return;
      io.unobserve(e.target);
      reveal(e.target);
    });
  }, { rootMargin: "0px 0px -10% 0px", threshold: 0.08 });

  // Bilder som avtäcks (.rv-img) är helt bortklippta (clip-path) tills de kommer fram. En helt bortklippt yta
  // räknas som osynlig av IntersectionObserver och av webbläsarens lazy-laddning – bilden skulle då aldrig
  // komma fram och aldrig hämtas. Därför bevakas förälderelementet i stället, och bilden hämtas direkt.
  var proxies = new Map();
  var imgIo = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (!e.isIntersecting) return;
      imgIo.unobserve(e.target);
      (proxies.get(e.target) || []).forEach(reveal);
      proxies.delete(e.target);
    });
  }, { rootMargin: "0px 0px -12% 0px", threshold: 0 });

  marked.forEach(function (el) {
    if (!el.classList.contains("rv-img") || !el.parentElement) { io.observe(el); return; }
    $$("img[loading=lazy]", el).forEach(function (img) { img.loading = "eager"; });
    var proxy = el.parentElement;
    if (!proxies.has(proxy)) { proxies.set(proxy, []); imgIo.observe(proxy); }
    proxies.get(proxy).push(el);
  });

  // Säkerhetsnät: skrollar man förbi (t.ex. med "Till toppen" eller ett ankare) ska inget bli kvar osynligt.
  window.addEventListener("hashchange", function () { marked.forEach(function (el) { el.classList.add("is-in"); }); });
  window.addEventListener("beforeprint", function () { marked.forEach(done); });

  /* ---------- 2. (Siffror räknas inte upp – statistikrutorna står still från början.) ---------- */

  /* ---------- 3. Knapparna: bläcket (Utseende → Rörelse → Knapparnas hovring) ----------
   * Första gången muspekaren kommer in över en knapp läggs ett täckskikt (.btn-cover) i den: en kopia av
   * innehållet i omvända färger, dold för skärmläsare. Bläcket avslöjar skiktet från punkten där pekaren kom in
   * (Genomslaget) eller nedifrån (Tidvattnet); texten byter alltså färg exakt där bläcket går. Färgerna läses
   * från knappen själv, så det fungerar i alla färgset. Klick ger en ring, även i mobilen.
   * ?knappar=genomslag|tidvatten i adressen provar ett utseende utan att spara (länken Prova i adminpanelen). */

  if (FULL) (function () {
    var tryStyle = /[?&]knappar=(genomslag|tidvatten)\b/.exec(location.search);
    if (tryStyle) root.setAttribute("data-btn-hover", tryStyle[1]);
    var TIDE = root.getAttribute("data-btn-hover") === "tidvatten";
    var SKIP = ".btn-ghost, .btn-danger-ghost, .btn-move, .insta-feed .btn";
    var ARROWS = "svg.i-arrowRight, svg.i-external";

    function usable(btn) {
      return btn && !btn.disabled && btn.getAttribute("aria-disabled") !== "true" && !btn.matches(SKIP);
    }
    function opaque(c) {
      var m = c && c.match(/[\d.]+/g);
      return !!m && m.length >= 3 && (m.length < 4 || parseFloat(m[3]) > 0.5);
    }
    /** Färgen bakom knappen: knappens egen bakgrund, annars närmaste förälder som har en. */
    function paperOf(btn) {
      for (var n = btn; n && n.nodeType === 1; n = n.parentElement) {
        var bg = getComputedStyle(n).backgroundColor;
        if (opaque(bg)) return bg;
      }
      return getComputedStyle(root).getPropertyValue("--c-bg") || "#fff";
    }
    /** Pilen får en tvilling som glider in när den gamla glider ut. */
    function pairArrows(btn) {
      $$(ARROWS, btn).forEach(function (svg) {
        if (svg.parentNode.classList && svg.parentNode.classList.contains("btn-arw")) return;
        var size = svg.getBoundingClientRect().width || 18;
        var wrap = document.createElement("span");
        wrap.className = "btn-arw" + (svg.classList.contains("i-external") ? " is-ext" : "");
        wrap.setAttribute("aria-hidden", "true");
        wrap.style.setProperty("--aw", size + "px");
        svg.parentNode.insertBefore(wrap, svg);
        wrap.appendChild(svg);
        wrap.appendChild(svg.cloneNode(true));
      });
    }
    var PINNED = ["background-color", "color", "border-color"];
    /** Täckskiktet: en kopia av knappens innehåll, byggs om vid varje hovring (texten kan ha ändrats, t.ex. "Lagd i korgen"). */
    function coverOf(btn) {
      var c = btn.querySelector(":scope > .btn-cover");
      if (!c) {
        c = document.createElement("span");
        c.className = "btn-cover";
        c.setAttribute("aria-hidden", "true");
        btn.classList.add("has-cover");
      }
      pairArrows(btn);
      var parts = document.createDocumentFragment();
      Array.prototype.forEach.call(btn.childNodes, function (n) {
        if (n !== c && !(n.classList && n.classList.contains("btn-ring"))) parts.appendChild(n.cloneNode(true));
      });
      $$(".sr-only, [id]", parts).forEach(function (n) { if (n.classList.contains("sr-only")) n.remove(); else n.removeAttribute("id"); });
      c.textContent = "";
      c.appendChild(parts);
      if (!c.parentNode) btn.appendChild(c);
      return c;
    }
    /** Knappens egna färger läses innan dess hovringsfärger hunnit börja (övergången står på sin första bild)
     *  och låses medan bläcket syns, så att t.ex. konturknappar inte fylls i CSS före bläcket. */
    function pin(btn) {
      window.clearTimeout(btn._unpin);
      if (btn._ink) return;
      var cs = getComputedStyle(btn);
      btn._ink = { fg: cs.color, bg: cs.backgroundColor, bd: cs.borderTopColor };
      btn.style.setProperty("background-color", btn._ink.bg, "important");
      btn.style.setProperty("color", btn._ink.fg, "important");
      btn.style.setProperty("border-color", btn._ink.bd, "important");
    }
    function unpinLater(btn) {
      window.clearTimeout(btn._unpin);
      btn._unpin = window.setTimeout(function () {
        if (btn.classList.contains("is-ink")) return;
        PINNED.forEach(function (p) { btn.style.removeProperty(p); });
        btn._ink = null;
      }, 520);
    }
    function point(btn, e) {
      var r = btn.getBoundingClientRect();
      btn.style.setProperty("--x", (e.clientX - r.left - btn.clientLeft) + "px");
      btn.style.setProperty("--y", (e.clientY - r.top - btn.clientTop) + "px");
      btn.style.setProperty("--r", (Math.hypot(r.width, r.height) + 4) + "px");
    }
    function enter(btn, e) {
      pin(btn);
      var c = coverOf(btn);
      c.style.setProperty("--btn-ink", btn._ink.fg);
      c.style.setProperty("--btn-paper", paperOf(btn));
      point(btn, e);
      void c.offsetWidth; // utgångsläget måste vara ritat innan bläcket börjar
      btn.classList.add("is-ink");
    }

    var hoverable = window.matchMedia("(hover: hover) and (pointer: fine)");
    document.addEventListener("pointerover", function (e) {
      if (e.pointerType !== "mouse" || !hoverable.matches) return;
      var btn = e.target.closest && e.target.closest(".btn");
      if (!usable(btn) || (e.relatedTarget && btn.contains(e.relatedTarget))) return;
      enter(btn, e);
    });
    document.addEventListener("pointerout", function (e) {
      var btn = e.target.closest && e.target.closest(".btn.is-ink");
      if (!btn || (e.relatedTarget && btn.contains(e.relatedTarget))) return;
      point(btn, e);
      btn.classList.remove("is-ink");
      unpinLater(btn);
    });
    if (TIDE) document.addEventListener("pointermove", function (e) {
      var btn = e.target.closest && e.target.closest(".btn.is-ink");
      if (btn) point(btn, e);
    }, { passive: true });

    // Klick: en ring som sprids lika långt runt hela kapseln.
    document.addEventListener("click", function (e) {
      var btn = e.target.closest && e.target.closest(".btn");
      if (!usable(btn) || !btn.animate) return;
      var cs = getComputedStyle(btn);
      var ring = document.createElement("span");
      ring.className = "btn-ring";
      ring.setAttribute("aria-hidden", "true");
      ring.style.setProperty("--ring", opaque(cs.borderTopColor) ? cs.borderTopColor : cs.color);
      btn.appendChild(ring);
      var w = btn.offsetWidth, h = btn.offsetHeight, gap = 14;
      ring.animate(
        [{ transform: "scale(1)", opacity: 0.9 }, { transform: "scale(" + (w + 2 * gap) / w + "," + (h + 2 * gap) / h + ")", opacity: 0 }],
        { duration: 650, easing: "cubic-bezier(0.23, 1, 0.32, 1)", fill: "both" }
      ).finished.then(function () { ring.remove(); }, function () { ring.remove(); });
    });
    // Utan den här lyssnaren visar iOS Safari inte :active när man trycker.
    document.addEventListener("touchstart", function () {}, { passive: true });
  })();

  /* ---------- 4. Genvägsmenyn: markera rubriken man hoppar till ---------- */

  /** Lägger en gul överstrykning under rubriken när man har kommit fram, och tar bort den efter en stund. */
  function markHeading(h) {
    if (!h) return;
    var mark = h.querySelector(":scope > .jump-mark");
    if (!mark) {
      mark = document.createElement("span");
      mark.className = "jump-mark";
      while (h.firstChild) mark.appendChild(h.firstChild);
      h.appendChild(mark);
    }
    mark.classList.remove("is-on", "is-off");
    void mark.offsetWidth; // börja om om man klickar igen
    mark.classList.add("is-on");
    window.clearTimeout(mark._t);
    mark._t = window.setTimeout(function () {
      mark.classList.add("is-off");
      mark._t = window.setTimeout(function () { mark.classList.remove("is-on", "is-off"); }, 950);
    }, 1900);
  }

  /** Väntar tills skrollningen har stannat (scrollend där det finns, annars en kort paus). */
  function whenScrollStops(fn) {
    var done = false, timer;
    function finish() { if (done) return; done = true; window.removeEventListener("scroll", reset); fn(); }
    function reset() { window.clearTimeout(timer); timer = window.setTimeout(finish, 160); }
    if ("onscrollend" in window) window.addEventListener("scrollend", finish, { once: true });
    window.addEventListener("scroll", reset, { passive: true });
    reset();
    window.setTimeout(finish, 2500);
  }

  $$("[data-section-nav] a[href^='#'], main a[href^='#']:not([href='#'])").forEach(function (a) {
    a.addEventListener("click", function () {
      var target = document.getElementById(a.getAttribute("href").slice(1));
      if (!target) return;
      var h = /^H[1-4]$/.test(target.tagName) ? target : target.querySelector("h2, h3");
      if (h) whenScrollStops(function () { markHeading(h); });
    });
  });

  /* ---------- 5. Rullande ord: de rörliga utseendena ---------- */

  function two(n) { return (n < 10 ? "0" : "") + n; }

  // Ordbyte: sista ordet byts var 2,6 sekund medan avsnittet syns. En kopia av första ordet sist i listan
  // gör att bytet tillbaka till början också glider uppåt.
  (FULL ? $$("[data-wb-swap]") : []).forEach(function (box) {
    var slot = box.querySelector(".wb-swap-slot");
    var track = box.querySelector(".wb-swap-track");
    var counter = box.querySelector("[data-wb-swap-n]");
    var n = track.children.length;
    if (n < 2) return;
    track.appendChild(track.children[0].cloneNode(true));
    var INTERVAL = 2600, i = 0, inView = false;
    box.classList.add("is-live");
    box.style.setProperty("--wb-int", INTERVAL + "ms");
    function fit() { slot.style.setProperty("--wb-w", track.children[i].offsetWidth + "px"); }
    function tick() { slot.classList.remove("is-ticking"); void slot.offsetWidth; slot.classList.add("is-ticking"); }
    function show() {
      track.style.transform = "translate3d(0," + (-i * 100 / (n + 1)).toFixed(4) + "%,0)";
      fit();
      counter.textContent = two((i % n) + 1);
      tick();
    }
    // Framme vid kopian: hoppa osynligt tillbaka till det riktiga första ordet.
    function rewind() {
      if (i !== n) return;
      track.style.transition = "none";
      i = 0;
      track.style.transform = "translate3d(0,0,0)";
      void track.offsetWidth;
      track.style.transition = "";
    }
    track.addEventListener("transitionend", function (e) { if (e.target === track) rewind(); });
    window.setInterval(function () {
      if (!inView || document.hidden) return;
      rewind(); // om transitionend uteblev (t.ex. i en bakgrundsflik)
      i++;
      show();
    }, INTERVAL);
    new IntersectionObserver(function (es) {
      inView = es[0].isIntersecting;
      box.classList.toggle("is-paused", !inView);
    }, { threshold: 0.3 }).observe(box);
    show();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
    window.addEventListener("resize", fit);
  });

  // Strålkastare
  var spot = FULL ? document.querySelector("[data-wb-spot]") : null;
  var spotSec = spot && spot.closest(".wordband");
  var spotWords = spot ? $$(".wb-spot-word", spot) : [];
  var spotLine = 0;
  if (spot && spotWords.length > 1) {
    spotSec.classList.add("is-live");
    spotSec.style.setProperty("--n", String(spotWords.length));
  } else spot = null;

  /** Kör `fn` med jämna mellanrum, men bara medan `el` syns och fliken är aktiv. */
  function whileVisible(el, threshold, onChange) {
    var visible = false;
    new IntersectionObserver(function (es) {
      visible = es[0].isIntersecting;
      if (onChange) onChange(visible);
    }, { threshold: threshold }).observe(el);
    return function () { return visible && !document.hidden; };
  }
  function wait(ms) { return new Promise(function (r) { window.setTimeout(r, ms); }); }
  async function until(ok) { while (!ok()) await wait(250); }
  function lowerFirst(w) { return /^[A-ZÅÄÖ][a-zåäö]/.test(w) ? w.charAt(0).toLocaleLowerCase("sv") + w.slice(1) : w; }

  // Paragrafen: ordet raderas och nästa skrivs, och paragrafnumret räknas upp.
  (FULL ? $$("[data-wb-law]") : []).forEach(function (box) {
    var words = box.getAttribute("data-words").split("\n").filter(Boolean).map(lowerFirst);
    var out = box.querySelector("[data-wb-law-word]");
    var num = box.querySelector("[data-wb-law-n]");
    if (words.length < 2) return;
    var line = box.querySelector(".wb-law-line");
    box.classList.add("is-live");
    // Meningen står på en rad. Storleken räknas ut så att den längsta varianten (längsta ordet och högsta
    // paragrafnumret) får plats – då ändras aldrig höjden när orden byts och sidan nedanför står still.
    function fit() {
      var keepWord = out.textContent, keepNum = num.textContent;
      line.style.setProperty("--law-fit", "1");
      num.textContent = String(words.length);
      var widest = 0;
      words.forEach(function (w) { out.textContent = w; widest = Math.max(widest, line.scrollWidth); });
      out.textContent = keepWord;
      num.textContent = keepNum;
      var room = box.clientWidth - parseFloat(getComputedStyle(box).paddingLeft) - parseFloat(getComputedStyle(box).paddingRight);
      line.style.setProperty("--law-fit", Math.min(1, room / (widest || 1) * 0.98).toFixed(4));
    }
    fit();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
    window.addEventListener("resize", fit);
    var ok = whileVisible(box, 0.4);
    (async function () {
      for (var w = 1, n = 1; ; w = (w + 1) % words.length) {
        await wait(2200);
        await until(ok);
        box.classList.add("is-typing");
        while (out.textContent.length) { out.textContent = out.textContent.slice(0, -1); await wait(38); }
        n = w === 0 ? 1 : n + 1;
        num.textContent = String(n);
        await wait(260);
        for (var i = 1; i <= words[w].length; i++) { out.textContent = words[w].slice(0, i); await wait(70 + Math.random() * 60); }
        box.classList.remove("is-typing");
      }
    })();
  });

  /* ---------- 6. Allt som följer skrollningen ---------- */

  var header = document.querySelector("[data-header]");
  var hero = FULL ? document.querySelector("main > .hero") : null;
  // Skrolldrivna animationer (Chrome, Edge, Safari 26 …): ridån, läslinjen och de rullande orden räknas då ut av
  // webbläsaren själv i kompositorn (se .sda i site.css). Skriptet sköter bara det som inte är rörelse per bildruta.
  var SDA = !!(window.CSS && CSS.supports && CSS.supports("animation-timeline: scroll()") && CSS.supports("animation-range: 0px 10px") && CSS.supports("view-timeline: --a block"));
  if (SDA) root.classList.add("sda");
  var bands = FULL && !SDA ? $$("[data-wordband]") : [];
  // Sidor med en egen klistrad meny under sidhuvudet (avsnittsmenyn, tävlingens flikar) behåller sidhuvudet – annars blir det en glipa ovanför menyn.
  var canHide = header && !document.querySelector(".section-nav, .t-tabs-bar");
  var lastY = window.scrollY;
  var heroH = 0;

  // Ridån: bara när toppen får plats ungefär på skärmen (inte i liggande mobil).
  if (hero) {
    if (vh < 520) hero = null;
    else root.classList.add("has-curtain");
  }

  function measure() {
    vh = window.innerHeight;
    if (hero) {
      heroH = hero.offsetHeight;
      // Är toppen högre än skärmen stannar den först när dess nederkant syns, så att inget döljs.
      hero.style.setProperty("--hero-top", Math.min(0, vh - heroH) + "px");
      if (SDA) hero.style.setProperty("--hero-h", heroH + "px");
    }
    if (spot) spotLine = spotWords[0].offsetHeight;
    var long = document.documentElement.scrollHeight > vh * 2.6;
    root.classList.toggle("has-progress", !!header && long && !hero);
  }

  // En bildruta: först alla mätningar, sedan alla ändringar – annars tvingas webbläsaren räkna om layouten mitt i
  // bildrutan (en av de vanligaste orsakerna till hack när man skrollar).
  function frame() {
    ticking = false;
    var y = window.scrollY;

    // ---- Läs ----
    var bandBoxes = [];
    for (var i = 0; i < bands.length; i++) bandBoxes.push(bands[i].getBoundingClientRect());
    var sr = spot ? spotSec.getBoundingClientRect() : null;
    var docH = root.classList.contains("has-progress") && !SDA ? document.documentElement.scrollHeight : 0;
    var menuOpen = header && (root.classList.contains("menu-open") || header.contains(document.activeElement) && document.activeElement !== document.body);

    // ---- Skriv ----
    if (hero) {
      var hp = clamp(y / (heroH || 1), 0, 1);
      if (!SDA) hero.style.setProperty("--hp", hp.toFixed(4));
      // Helt täckt: göm toppen, så att den inte skymtar i glipor mellan avsnitten längre ned (och inte ritas i onödan).
      if ((hp >= 1) !== hero.classList.contains("is-covered")) hero.classList.toggle("is-covered", hp >= 1);
    }

    if (header) {
      var dy = y - lastY;
      var threshold = hero ? heroH * 0.9 : 240;
      if (!canHide || menuOpen || y < threshold || dy < -4) { if (header.classList.contains("is-hidden")) header.classList.remove("is-hidden"); }
      else if (dy > 6 && !header.classList.contains("is-hidden")) header.classList.add("is-hidden");
      if (docH) header.style.setProperty("--read", clamp(y / ((docH - vh) || 1), 0, 1).toFixed(4));
    }

    bands.forEach(function (row, i) {
      var box = bandBoxes[i];
      if (box.bottom < -200 || box.top > vh + 200) return;
      // 0 när raden kommer in nedtill, 1 när den lämnar upptill.
      var p = (vh - box.top) / (vh + box.height);
      var dir = parseFloat(row.getAttribute("data-wordband")) || 1;
      var x = dir < 0 ? -4 - p * 22 : -30 + p * 22;
      row.firstElementChild.style.transform = "translate3d(" + x.toFixed(3) + "%,0,0)";
    });

    if (sr && sr.bottom > -50 && sr.top < vh + 50) {
      // 0 när scenen fastnar upptill, 1 när den släpper – då har alla ord passerat mitten.
      var a = clamp(-sr.top / ((sr.height - vh) || 1), 0, 1) * (spotWords.length - 1);
      spot.style.transform = "translate3d(0," + (((spotWords.length - 1) / 2 - a) * spotLine).toFixed(2) + "px,0)";
      spotWords.forEach(function (w, k) {
        var d = Math.abs(k - a);
        w.style.setProperty("--d", d.toFixed(3));
        var on = d < 0.5;
        if (on !== w.classList.contains("is-on")) w.classList.toggle("is-on", on);
      });
    }

    lastY = y;
  }

  var ticking = false;
  function onScroll() { if (!ticking) { ticking = true; window.requestAnimationFrame(frame); } }
  measure();
  frame();
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", function () { measure(); onScroll(); });
  window.addEventListener("load", function () { measure(); onScroll(); });
  // Tangentbord: kommer fokus in i sidhuvudet visas det direkt.
  if (header) header.addEventListener("focusin", function () { header.classList.remove("is-hidden"); });
})();
