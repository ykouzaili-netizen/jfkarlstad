import type { Env } from "../env.js";
import { putFile, randomKey } from "./storage.js";
import { registerMedia } from "./media.js";

/**
 * ENGÅNGSIMPORT (december 2026): tävlingens sex bidrag. Bilderna ligger i public/assets/import/tavling/ (original +
 * .sm/.md som WebP). Första gången /tavling eller adminpanelen visas sparas de i fillagret och läggs in som bidrag,
 * precis som om de hade laddats upp under Innehåll → Tävlingen → Bidrag. Flaggan i settings gör att det bara sker en
 * gång (och att två samtidiga anrop inte importerar två gånger). Ta bort filen, anropet i index.ts och mappen efteråt.
 */
const FLAG = "import:tavling-bidrag-2026-12";

const ENTRIES = [
  { file: "a", ext: "png", code: "A", category: "marke", w: 1600, h: 1600, alt: "Runt märke med blå broderad kant och rättvisans våg bakom texten Pacta sunt servanda" },
  { file: "b", ext: "png", code: "B", category: "marke", w: 1254, h: 1254, alt: "Runt märke med texten Yrkande: en öl till – en jurist i solglasögon med ölflaska och klubba, och Karlstads universitet" },
  { file: "c", ext: "jpg", code: "C", category: "merch", w: 532, h: 349, alt: "Mörkblå huvtröja med dragkedja: Pacta sunt servanda på bröstet och JFK med våg och lagerkrans på ryggen" },
  { file: "d", ext: "jpg", code: "D", category: "merch", w: 842, h: 423, alt: "Grå tröja med kort dragkedja: JFK på bröstet, Juridiska Föreningen Karlstad, våg och Est. 2011 på ryggen" },
  { file: "e", ext: "jpg", code: "E", category: "merch", w: 1024, h: 1024, alt: "Gul och svart fotbollströja med geometriskt mönster och JFK:s emblem på bröstet" },
  { file: "f", ext: "jpg", code: "F", category: "merch", w: 1170, h: 833, alt: "Grå collegetröja med texten Juridiska Föreningen Karlstad i en båge på bröstet" },
] as const;

let done = false;

export async function importCompetitionEntries(env: Env, origin: string): Promise<void> {
  if (done) return;
  // Lås: bara det anrop som lyckas skriva flaggan gör importen.
  const lock = await env.DB.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES (?, 'pågår')").bind(FLAG).run();
  if (!lock.meta.changes) {
    done = true;
    return;
  }
  try {
    // Bidrag som redan finns (samma kod) hoppas över – t.ex. om styrelsen redan har lagt in några själv,
    // eller om ett tidigare försök avbröts halvvägs.
    const { results: have } = await env.DB.prepare("SELECT code FROM competition_entries").all<{ code: string }>();
    const taken = new Set((have ?? []).map((r) => r.code.toUpperCase()));
    let order = 1;
    for (const e of ENTRIES) {
      if (taken.has(e.code)) {
        order++;
        continue;
      }
      const get = async (name: string) => {
        const res = await env.ASSETS.fetch(new Request(`${origin}/assets/import/tavling/${name}`));
        if (!res.ok) throw new Error(`Saknar ${name} (${res.status})`);
        return res.arrayBuffer();
      };
      const original = await get(`${e.file}.${e.ext}`);
      const small = await get(`${e.file}.sm.webp`);
      const medium = await get(`${e.file}.md.webp`);
      const contentType = e.ext === "png" ? "image/png" : "image/jpeg";
      const key = randomKey("img", e.ext);
      const filename = `design-${e.code.toLowerCase()}.${e.ext}`;
      await putFile(env, key, original, { contentType, size: original.byteLength, filename });
      await putFile(env, `${key}.sm`, small, { contentType: "image/webp", size: small.byteLength, filename });
      await putFile(env, `${key}.md`, medium, { contentType: "image/webp", size: medium.byteLength, filename });
      await registerMedia(env.DB, { key, kind: "image", filename, contentType, size: original.byteLength, width: e.w, height: e.h, hasSmall: true, hasMedium: true, user: "import" });
      await env.DB.prepare("INSERT INTO competition_entries (code, category, image_key, alt, sort_order, published) VALUES (?, ?, ?, ?, ?, 1)")
        .bind(e.code, e.category, key, e.alt, order++)
        .run();
    }
    await env.DB.prepare("UPDATE settings SET value = 'klar' WHERE key = ?").bind(FLAG).run();
    done = true;
  } catch (err) {
    // Släpp låset så att nästa visning försöker igen (bidrag som redan sparats hoppas då över).
    await env.DB.prepare("DELETE FROM settings WHERE key = ?").bind(FLAG).run();
    console.error("Importen av tävlingsbidragen misslyckades", err instanceof Error ? err.message : err);
  }
}
