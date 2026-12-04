# CLAUDE.md – JFK:s webbplats

Webbplats för Juridiska Föreningen i Karlstad. En Cloudflare Worker serverar både sidor och API.
All synlig text är på **svenska** (även felmeddelanden, admin, alt-texter, aria-labels). `<html lang="sv">`.

## Arkitektur

- **Cloudflare Worker** (`src/index.ts`) i TypeScript. **Inga runtime-beroenden.** Egen liten router (`src/router.ts`)
  i stället för Hono – medvetet val: mindre att underhålla, inget som går sönder vid uppgraderingar.
- **Serverrenderad HTML** via taggade mallar: `html\`...\`` i `src/lib/html.ts` escapar ALLT som interpoleras.
  Använd `raw()` bara för kodgenererad markup (t.ex. SVG-ikoner). Aldrig för användardata.
- **D1** (`env.DB`) för allt innehåll. Schema i `migrations/`, startinnehåll i `seed/seed.sql`.
- **Filer** (bilder/PDF): Workers KV (`env.FILES`) – R2 (`env.UPLOADS`) används automatiskt om den bindningen läggs till.
  All filåtkomst går via `src/lib/storage.ts`. Bilder > 5 MB (eller > 3200 px) komprimeras i webbläsaren (`public/assets/admin.js`,
  canvas → JPEG/WebP, max 2560 px) innan uppladdning; servern kräver ändå ≤ 5 MB. PDF max 24 MB (KV-gräns 25 MiB). Filfält renderas med `uploadInput()`.
  Bilder serveras via `/media/:key`, PDF:er via `/dokument/fil/:id`, båda med sandbox-CSP.
- **Dokument** är text (`documents.body`, markdown – egen sida `/dokument/:id-namn`), en länk (`documents.link_url`, t.ex. Google Dokument) eller en PDF. `/dokument/fil/:id` skickar vidare
  till länken (adressen från databasen) eller serverar PDF:en. Adminformuläret växlar med radiovalet `source` och `showIf` i `resources.ts`;
  dolda fält töms vid sparning (en dold PDF raderas). Redigeringssidan varnar om Google-dokumentet inte är delat med "Alla som har länken".
- **Adminpanel** i `src/admin/`: `auth.ts` (PBKDF2, sessioner, CSRF), `resources.ts` (generisk CRUD för alla innehållstyper –
  lägg till en ny typ genom att beskriva den där), `pages.ts` (översikt, utseende, meddelanden, användare, logg), `texts.ts`, `media-pages.ts`, `stats-pages.ts`, `search.ts`, `handover.ts`.
- **Textregistret** (`src/lib/texts.ts`): VARJE text på webbplatsen är ett fält i `PAGES` (sida → avsnitt → fält) med
  standardtext, etikett och typ. `more: true` = sällan ändrad (ligger bakom "Visa fler texter"). `TextKey` är en
  literal-union, så `s.nyckel` typkontrolleras. Ny text på sajten = nytt fält här, och i mallen `${s.nyckel}` med
  `${ek(s, "nyckel")}` på elementet. Platshållare som `{namn}` fylls i med `fill()`.
- **Redigera texter** (`src/admin/texts.ts`): editorn, Ångra (batch-id), versionshistorik (`setting_versions`, 25 per
  nyckel) och menyredigeraren (`menu_config` som JSON, se `views/nav.ts`). Spara alltid inställningar via `saveSettings()`.
- **Förhandsvisning och klickbar karta** (`src/admin/preview.ts`): POST `/admin/forhandsvisning` renderar den riktiga sidan
  med osparade värden (`c.preview`); GET `/admin/webbplatsen` är kartan på Översikt (`c.editMap`). När `loadSettings` får en
  override märks texter med `ek()`/`ec()` (`data-ek`, `data-eu`, `data-el`) – aldrig på den publika sajten.
  Nya sidor: anropa `loadSettings(db, c.preview)` och lägg till sidan i `PREVIEW_PAGES` (eller `DYNAMIC`).
- **Bildbank** (`src/lib/media.ts`, `src/admin/media-pages.ts`): alla uppladdningar registreras i `media`. `handleUpload`
  tar emot `namn__liten` (800 px-version från webbläsaren → `nyckel.sm`), `namn__bank` (vald befintlig bild) och `namn__matt`.
  Utbytta bilder ligger kvar; fält med `purge: true` (personfoton, galleri, PDF) raderas med `purgeIfUnused`.
  Bilder visas med `picture()` (srcset med `.sm`); `/media/x.sm` faller tillbaka på originalet.
- **Bildgalleriet** (`src/admin/gallery-list.ts`, egen lista i stället för den generiska): kategorier (= albumen, tabellen
  `gallery_albums`, redigeras under fliken Kategorier – `loadAlbums()`; namnbyte uppdaterar bilder och filmer), Ändra flera
  (kategori, år, fotograf, flytta först/sist, ta bort), omslag per kategori (`cover_id`), zip per album (byggs i
  webbläsaren, admin.js), 100 bilder åt gången med Visa fler/Visa alla, sortering
  efter fotodatum/tillagd (bara i listan), dra och släpp inom album+år och Återställ (sort_order = 0). Ordningen är
  `GALLERY_ORDER` i `content.ts`: egen ordning, sedan fotodatum (`taken_at`, EXIF ur originalet i admin.js `jfkTakenAt`, nyast först),
  sist utan datum efter uppladdning. På webbplatsen öppnas bilderna i en bildruta (`<dialog data-gal-lb>`, site.js) med
  dela/direktlänk (`?bild=ID`, ger också og:image), bildspel och helskärm (på `[data-gal-lb-inner]` – en dialog får inte
  gå i helskärm). Sidans läge sparas och återställs när rutan stängs. Dubblettvarning: SHA-256 av originalet (`file_hash`)
  och bildavtryck (`phash`, dHash med rutmedelvärden i admin.js `jfkPrint`, högst 4 bitar skillnad).
- **Butiken** (`/butik`, `src/pages/shop.ts`, `src/lib/shop.ts`, `public/assets/butik.css|js`, migrering 0024): dold från
  början (`sida:butik`). Produkter (`shop_products`, "alltid" eller "slapp") och släpp (`shop_drops`, svensk lokal tid,
  slutminuten räknas med) under Innehåll → Butik; texterna `shop_*` under Texter och sidor → Butik. Utseendet "Ett plagg
  i taget": utvalda produkter och släppets produkter får egna avsnitt som växlar primär-/accent-/bakgrundsfärg, övriga
  blir kort. Utan foto ritas plagget (`garmentSvg`, färgen `--g` i en `<style nonce>`, butik.js byter färg via CSSOM).
  Produktbilder: huvudbilden i `shop_products.image_key`, fler bilder i `shop_product_images` (migrering 0025) – rutan "Fler bilder"
  under produktens formulär (`src/admin/shop-images.ts`, `editOutro`). På produktsidan öppnas bilderna i helbild (gal-lb-rutan, butik.js).
  Varukorgen finns bara i webbläsaren (localStorage `jfk-butik-korg`), kontrolleras mot `#shop-data` på /butik/varukorg.
  **Ingen betalning än** – kassan visar `shop_checkout_soon` tills leverantör och Stripe är kopplade. Test: `tools/e2e/test_shop.py`.
- **Utskotten och verksamhetsåren** (`src/pages/committee.ts`, `src/lib/committees.ts`, `src/lib/years.ts`, migrering 0026):
  varje utskott har en egen sida `/om-oss/utskott/:slug` med anslagsbild (`committees.cover_key`, `cover_focus` = vad som
  alltid ska synas när bilden beskärs), medlemmar (`committee_members`, den första visas störst med citat), Vad vi gör,
  bilder, evenemang (`events.committee_id`), Tidigare år och Fler utskott. Om oss har utseendet Anslagstavlan (standard).
  Medlemmarna redigeras i rutan under utskottets formulär (`src/admin/committee-members.ts`); resursen `utskottsmedlemmar`
  har `returnTo` som skickar tillbaka till utskottet. Styrelsen (`board_members.year`) och utskottens medlemmar hör till ett
  verksamhetsår ("2026/27"); inställningen `service_year` är året som visas och byts under Styrelseskifte. Äldre år visas
  som Tidigare år/Tidigare styrelser (bara namn och roll), ett senare år är nästa styrelse som läggs in i förväg.
  Gruppbilder per år i `group_photos` (`committee_id` 0 = styrelsen; `src/admin/group-photos.ts`, adresserna
  `/admin/gruppbild/:scope` och `/admin/behall/:scope` – inte under `/admin/styrelsen/…`, som krockar med resursens `:id`).
  Lagbild: `committees.meet_style = 'lagbild'` + årets gruppbild visar medlemmarna med siffror på
  `committee_members.marker_x/y` (procent; positionerna skrivs i en `<style nonce>`, site.js `[data-team]`, admin.js
  `[data-marker-editor]`). "Behåll från i år" kopierar valda personer till nästa år. Engagera dig visar "Det här är vi".
  Test: `tools/e2e/test_committees.py`.
- **Säkerhet i adminpanelen:** tvåstegsverifiering (`src/lib/totp.ts` – RFC 6238; `src/admin/two-factor.ts`; andra steget
  `/admin/tvasteg` i `auth-pages.ts` med en signerad kaka i fem minuter, ingen session förrän koden stämmer). Hemligheterna
  krypteras med AES-GCM (nyckel från `TOTP_KEY`, annars appens hemlighet; alla nycklar provas vid läsning), en använd kod
  spärras (`totp_last_step`), reservkoderna sparas som SHA-256. `require_2fa = "pa"` släpper bara igenom
  `/admin/konto/tvastegs` tills tvåsteg är på (`requireUser`). Kontospärren växer (`lockMinutes`). QR-koden ritas på servern
  (`src/lib/qrcode.ts`, vendrad MIT-kod). Test: `tools/e2e/test_security.py` (förhandsvisningen läser `x-e2e-ip` för att
  simulera olika besökare – bara lokalt).
- **Schemaläggning:** `news.published_at`, `events.publish_at`, `jobs.publish_at` (UTC). Publika frågor filtrerar via
  `NEWS_LIVE`/`EVENT_LIVE`/`JOB_LIVE` i `content.ts`. Admin-fält med `schedule: true` visas i svensk tid.
- **Partnerstatistik** (`src/lib/stats.ts`): bara totalsiffror per dag i `stats_daily`, utan IP/kakor. Utlänkar går via
  `/ut/:typ/:id` (adressen hämtas från databasen – ingen öppen omdirigering).
- **Instagram** (startsidan): inlägg i `instagram_posts` – för hand under Instagram i adminpanelen, eller automatiskt
  via `src/lib/instagram.ts` (cron, kräver secret `INSTAGRAM_TOKEN`). Bilderna lagras på sajten; besökaren kontaktar aldrig Instagram.
- **Formulär** i `src/pages/forms.ts`: validering (`src/lib/forms.ts`), honungsfälla + tidstoken + rate limiting (`src/lib/security.ts`),
  valfri Turnstile, sparas alltid i D1 först, e-post via SMTP (`src/lib/mail.ts`, `cloudflare:sockets`) är best effort.
  SMTP-inställningarna läses via `mailConfig()` (trimmar inklistrade värden). Adminsidan **E-post** (`src/admin/mail-page.ts`) visar
  vilka inställningar som finns och skickar ett testmejl med begripligt felbesked per steg (`SmtpError.step`).
- **Cron** (varje timme): `src/lib/maintenance.ts` rensar sessioner, rate limits, meddelanden > 12 mån, logg > 24 mån,
  statistik > 3 år och gammal versionshistorik, och mejlar en påminnelse om meddelanden som väntat > 7 dagar.
- **Publicering:** GitHub-repot är kopplat till Workers Builds – push till `main` = deploy. Build-kommandot är `npm run build` (typkontroll).
- **Statiska filer** i `public/` (CSS, JS, typsnitt, ikoner) serveras direkt av Cloudflare (Workers Static Assets)
  innan Workern körs. Headers för dem i `public/_headers`.
- **Progressiv förbättring:** sidan fungerar utan JS. `public/assets/site.js` gör bara menyer smidigare.

### Mappar

```
src/
  index.ts          Entry: HTTPS-tvång, routing, felhantering
  router.ts         Router + RequestContext
  env.ts            Bindningar och secrets
  lib/
    html.ts         html``-mallar, escaping, safeUrl
    http.ts         Svarshjälp + säkerhetsheaders (CSP med nonce)
    settings.ts     DEFAULT_SETTINGS (alla redigerbara texter/färger) + temats CSS-variabler
    color.ts        Hex-validering, WCAG-kontrast, readableOn()
    format.ts       Svenska datum, Stockholmstid, telefonlänkar
    content.ts      Läsfrågor för publikt innehåll
  views/            layout (head/header/footer), nav, komponenter, ikoner
  pages/            En fil per sida/sektion
  types/            Minimala Cloudflare-typer (ersätter @cloudflare/workers-types)
public/assets/      site.css, site.js, fonts/, favicon.svg, og-image.png
migrations/         D1-migreringar (numrerade, ändra aldrig en körd migrering – lägg till en ny)
seed/seed.sql       Svenskt startinnehåll
src/admin/          Adminpanelen
tools/local-preview Reservlösning för förhandsvisning utan wrangler (node:sqlite, KV på disk, cloudflare:sockets-shim)
```

## Konventioner

- **Inställningar:** texterna kommer från registret i `src/lib/texts.ts`, övrigt (färger, logotyp, meny) från
  `EXTRA_DEFAULTS` i `src/lib/settings.ts`. Databasen skriver över; ett värde som är samma som standardtexten tas bort.
  Hårdkoda aldrig synlig text i mallarna – undantag: felmeddelanden i validering, adminpanelen, skärmläsartexter och 500-sidan.
- **Färger per del av sidan:** varje avsnitt, topp, sidhuvudet och sidfoten har ett färgset i textregistret
  (`colorSet()`/`blockColorFields()`/`topColors()` i `texts.ts` → fälten `<prefix>_c_bg|_c_text|_c_accent`, visas som en
  färggrupp i editorn). Flyttbara avsnitt får färgen via `BLOCK_COLORS` + `arrange()`, övriga med `sc(s, "prefix")` i mallen
  (prefixet i `SECTION_COLOR_SETS`); toppar, startsidans topp, tävlingen och butikens toner i `pageExtraColorCss()`.
  I förhandsvisningen leder ett klick på en bakgrund till färgerna (`markColorAreas`). Nytt avsnitt = nytt färgset + test i `tools/e2e/test_colors.py`.
- **Färger/tema:** CSS-variabler `--c-bg, --c-surface, --c-text, --c-primary, --c-accent, --c-button` kommer från
  databasen och skrivs i en `<style nonce>` i `<head>`. Textfärg *på* färgade ytor (`--c-on-*`) räknas ut automatiskt
  (svart eller vit, bäst kontrast). Använd alltid variablerna i CSS – aldrig hårdkodade färger.
- **CSP:** inga inline-`style=""`-attribut och inga inline-skript. Inline `<style>` måste ha `nonce="${c.nonce}"`.
- **Datum:** `*_at`-kolumner är UTC (`datetime('now')`). Evenemangstider är svensk lokal tid `YYYY-MM-DDTHH:MM`.
- **Länkar ut** (Hitract, Instagram, partners) öppnas i ny flik med `rel="noopener"` och har en sr-only-text
  "(öppnas i ny flik)". "Bli medlem" ska alltid gå via `joinButton()`.
- **Tillgänglighet:** semantiska element, synligt fokus (`:focus-visible`), skip-link, aria på menyer,
  `prefers-reduced-motion` respekteras globalt i CSS.
- **Knapparna (`.btn`):** hovring och klick väljs under Utseende → Rörelse → Knapparnas hovring (`button_hover`:
  `genomslag` standard, `tidvatten`; `<html data-btn-hover>`). Med Rörelse = Full lägger `motion.js` ett täckskikt
  (`.btn-cover`, aria-hidden, kopia av innehållet i omvända färger) i knappen vid första hovringen och bläcket avslöjar
  det med `clip-path`; klick ger en ring (`.btn-ring`). Med Lugn/Av, "minska rörelse", i adminpanelen och utan JS byter
  knappen bara ton (`::after`). Ikoner har klassen `i-<namn>`. `?knappar=tidvatten` provar utan att spara.
  Test: `tools/e2e/test_button_hover.py`.
- **CSS/JS-cache:** filerna cachas ett år. Höj `ASSET_VERSION` i `src/views/layout.ts` när `site.css`/`site.js` ändras.
- **Typsnitt:** självhostade WOFF2 i `public/assets/fonts` (Montserrat, Playfair Display, Cormorant Garamond – OFL).
  Rubriktypsnittet väljs i adminpanelen och sätts via `--font-display`/`--display-scale`.
- **D1 tillåter högst 100 parametrar per fråga.** Listor i `IN (…)` delas upp med `selectIn`/`chunked` i `src/lib/sql.ts`
  (förhandsvisningen har samma gräns, så testerna fångar det). Ohanterade fel (500) sparas utan personuppgifter i
  `error_log` (`src/lib/errorlog.ts`, rensas efter 30 dagar) – läs den med en D1-fråga vid felsökning.
- **Säkerhet:** validera all indata på servern, escapa all utdata, inga hemligheter i koden (Worker secrets).
  Anonyma JF Påverka-inskick: spara/logga aldrig IP, namn eller e-post.
- **GDPR:** Cloudflares anropsloggar (invocation logs) är avstängda i `wrangler.jsonc` – slå inte på dem, det bryter
  löftet om anonyma inskick. `console.*` får aldrig innehålla personuppgifter eller engångslänkar.
  Ingen ny tredjepartstjänst (analys, inbäddningar, typsnitt från CDN) utan att uppdatera integritetspolicyn
  (texterna under "Integritet och kakor" i `texts.ts`, uppdatera `privacy_updated`) – och för icke-nödvändiga kakor krävs samtycke (LEK 9 kap. 28 §).

## Designskills i repot (`.claude/skills/`)

Beställaren vill att de här används **alltid när de passar** (3 nov 2026), tillsammans med Emil Kowalskis skills (riktlinjer i projektdokumentet `claude/emil-kowalski-skills.md`). Alla tre är MIT-licensierade; licensfilerna ligger i respektive mapp.

- **taste-skill** (`design-taste-frontend`, Leonxlnx/taste-skill): riktning för publika sidor ur en studie av 247 kuraterade
  sajter. `node .claude/skills/taste-skill/scripts/draw.mjs --sector nonprofit --tone luxury --keep palette,type --have photography --options 3`
  ger tre riktningar; välj, rita fullt blad, skriv idén ("På den här sidan blir X till Y"). Används i början av varje
  ny eller omgjord publik sida/avsnitt, och dess lista över AI-kännetecken (`references/tells.md`) vid granskning.
- **web-design-engineer** (conardli/web-design-skill): arbetsgång från behov till leverans, 25 stilrecept knutna till riktiga
  förebilder (`references/style-recipes/`, t.ex. aesop, monocle-magazine, stripe-press, nyt-the-daily, pentagram,
  dieter-rams-braun, muji-kenya-hara), designkritik och kontroll i webbläsare. Används för att förankra en riktning i ett
  namngivet recept, för kritik före leverans och för adminpanelens skärmar.
- **extract-design** (designlang, Manavarya09/design-extract): hämtar färger, typografi, avstånd, skuggor och komponenter
  från en riktig URL (t.ex. en byrås sajt) och ger ett WCAG-betyg. Kräver att sajten går att nå och `npx designlang` –
  fungerar på beställarens dator (Claude Code), inte i molnmiljön där npm och externa sajter är blockerade.

**Vad som går före när de säger emot varandra:** (1) projektets regler i den här filen – CSP (inga style-attribut, inga
externa typsnitt eller bilder: `fonts.googleapis.com` och `picsum.photos` som skillsen föreslår får **inte** användas; allt
självhostat), GDPR, inga runtime-beroenden och ingen React på sajten (React/Babel från CDN bara i fristående prototyper),
svenska texter, redigerbart via textregistret; (2) beställarens beslut, bl.a. stil A "Advokatbyrå" för rörelse och att
statistikrutorna står still; (3) Emil Kowalskis regler för rörelse och interaktion; (4) taste-skill för riktning och
komposition; (5) web-design-engineers recept för konkreta värden.

**Arbetsordning för en ny/omgjord publik del:** taste-skill (tre riktningar) → web-design-engineer (förankra i ett recept,
extract-design på förebildens URL när det går) → prototype (3–5 versioner i väljare) → beställaren väljer → bygg med
animate/emil-design-eng/apple-design → mobile-native → break-ui → taste-skillens och web-design-engineers granskning +
review-animations → e2e-tester, skärmbilder och klartecken före merge.

## Kommandon

```bash
npm install                     # installerar wrangler + typescript
npm run typecheck               # tsc --noEmit
npm run db:migrate:local        # skapa lokala D1-tabeller
npm run db:seed:local           # fyll med startinnehåll
npm run dev                     # wrangler dev → http://localhost:8787
npm run deploy                  # wrangler deploy (kräver inloggning, se README)

# Reserv utan wrangler (samma Worker-kod, SQLite i stället för D1):
npm run preview:node            # lägg till -- --reset för att nollställa databasen

# Webbläsartester (Playwright för Python) mot förhandsvisningen med nollställd databas:
python3 tools/e2e/test_features.py && python3 tools/e2e/test_regression.py && python3 tools/e2e/test_public.py
```

Secrets (produktion): `npx wrangler secret put SMTP_PASS` osv. – se `.dev.vars.example` för hela listan.
