import { writeFile, mkdir } from "node:fs/promises";
import { collectNews } from "../lib/collector.js";
import { deduplicateNews } from "../lib/deduplicator.js";
import { isArticleUrl } from "../lib/sources.js";

const MAX_ARCHIVIO = 500;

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

await mkdir("public", { recursive: true });
await writeFile(
  "public/news.json",
  JSON.stringify({ aggiornatoIl: adesso, nuove: nuove.length, fonti: raccolta.fonti, news }),
);
console.log(`Nuove: ${nuove.length}, in archivio: ${news.length}`);
for (const f of raccolta.fonti) console.log(`${f.fonte}: ${f.stato} (${f.articoli})`);
