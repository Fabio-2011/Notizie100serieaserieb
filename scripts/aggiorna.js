import { writeFile, mkdir } from "node:fs/promises";
import { parseHTML } from "linkedom";
import { makeExcerpt } from "../lib/cleaner.js";
import { collectNews } from "../lib/collector.js";
import { deduplicateNews } from "../lib/deduplicator.js";
import { isArticleUrl } from "../lib/sources.js";

const MAX_ARCHIVIO = 500;
const MAX_RECUPERI = 40; // pagine riaperte a ogni giro
const MAX_TENTATIVI = 3;

// Riapre l'articolo per cercare l'immagine e un breve estratto mancanti
async function completa(n) {
  n.tentativi = (n.tentativi || 0) + 1;
  try {
    const res = await fetch(n.url, {
      signal: AbortSignal.timeout(10000),
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/124.0 Safari/537.36" },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const { document } = parseHTML(await res.text());
    const meta = (...nomi) => {
      for (const nome of nomi) {
        const v = document.querySelector(`meta[property="${nome}"], meta[name="${nome}"]`)?.getAttribute("content")?.trim();
        if (v) return v;
      }
      return "";
    };

    const immagine = meta("og:image", "twitter:image");
    if (!n.immagine && immagine) n.immagine = new URL(immagine, res.url).href;

    if (!n.excerpt) {
      const paragrafo = [...document.querySelectorAll("article p, main p, p")]
        .map((p) => p.textContent.trim())
        .find((t) => t.length > 80 && !/cookie|privacy/i.test(t));
      n.excerpt = makeExcerpt(meta("og:description", "description", "twitter:description") || paragrafo || "", 280);
    }
    if (!n.immagine || !n.excerpt) {
      console.log(`Incompleta: ${n.url} (immagine: ${Boolean(n.immagine)}, testo: ${Boolean(n.excerpt)})`);
    }
  } catch (e) {
    console.log(`Non apribile: ${n.url} (${e.message})`);
  }
}

// L'archivio è il news.json già online: così non serve un database
async function leggiArchivio() {
  if (process.env.NUOVO_ARCHIVIO === "true") return [];
  const res = await fetch(`${process.env.SITE_URL}/news.json?t=${Date.now()}`);
  if (!res.ok) throw new Error(`Archivio non leggibile: HTTP ${res.status}`);
  return (await res.json()).news;
}

const archivio = await leggiArchivio();
const raccolta = await collectNews();
const { fresh } = deduplicateNews(raccolta.news, archivio);
const adesso = new Date().toISOString();

// Si pubblicano titolo, link ed estratto, non il testo completo degli articoli
const nuove = fresh.map((n) => ({
  idNotizia: n.idNotizia,
  sourceId: n.sourceId,
  title: n.title,
  url: n.url,
  fonte: n.source,
  publishedAt: n.publishedAt,
  excerpt: n.excerpt,
  immagine: n.image || null,
  trovataIl: adesso,
}));

// Recupera l'immagine anche per le notizie già in archivio
const immagini = new Map(raccolta.news.map((n) => [n.url, n.image]));

const news = [...nuove, ...archivio]
  .map((n) => ({ ...n, immagine: n.immagine || immagini.get(n.url) || null }))
  .filter((n) => isArticleUrl(n.url, n.sourceId)) // toglie anche le vecchie pagine non valide
  .slice(0, MAX_ARCHIVIO);

const incomplete = news
  .filter((n) => (!n.immagine || !n.excerpt) && (n.tentativi || 0) < MAX_TENTATIVI)
  .slice(0, MAX_RECUPERI);
for (let i = 0; i < incomplete.length; i += 5) {
  await Promise.all(incomplete.slice(i, i + 5).map(completa));
}

await mkdir("public", { recursive: true });
await writeFile(
  "public/news.json",
  JSON.stringify({ aggiornatoIl: adesso, nuove: nuove.length, fonti: raccolta.fonti, news }),
);
console.log(`Nuove: ${nuove.length}, in archivio: ${news.length}`);
for (const f of raccolta.fonti) console.log(`${f.fonte}: ${f.stato} (${f.articoli})`);
