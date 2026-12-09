// Speichert Fotos für Heimspiel (zum Beispiel vom Wichtel) in Netlify Blobs.
// POST  /api/foto            Body: { data: "data:image/jpeg;base64,..." }  → { id }
// GET   /api/foto?id=...     liefert das Bild
// DELETE /api/foto?id=...    löscht das Bild
// Hochladen und Löschen nur von heimspiel.netlify.app (und Deploy Vorschauen) aus.

import { getStore } from "@netlify/blobs";

const ALLOWED = /(^|--)heimspiel\.netlify\.app$/;
const MAX_BYTES = 3 * 1024 * 1024;
const ID_OK = /^[a-z0-9]{8,40}$/;

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
  });
}

function hostOf(v) {
  try { return new URL(v).hostname; } catch { return ""; }
}

function newId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
}

export default async (req) => {
  const store = getStore("heimspiel-fotos");
  const url = new URL(req.url);
  const id = url.searchParams.get("id") || "";

  if (req.method === "GET") {
    if (!ID_OK.test(id)) return json({ error: "Ungültige ID" }, 400);
    const res = await store.getWithMetadata(id, { type: "arrayBuffer" });
    if (!res) return json({ error: "Nicht gefunden" }, 404);
    return new Response(res.data, {
      headers: {
        "content-type": (res.metadata && res.metadata.type) || "image/jpeg",
        "cache-control": "public, max-age=31536000, immutable"
      }
    });
  }

  const from = hostOf(req.headers.get("origin") || req.headers.get("referer") || "");
  if (!ALLOWED.test(from)) return json({ error: "Nicht erlaubt" }, 403);

  if (req.method === "DELETE") {
    if (!ID_OK.test(id)) return json({ error: "Ungültige ID" }, 400);
    await store.delete(id);
    return json({ ok: true });
  }

  if (req.method !== "POST") return json({ error: "Nicht erlaubt" }, 405);

  let body;
  try { body = await req.json(); } catch { return json({ error: "Ungültige Anfrage" }, 400); }
  const m = /^data:(image\/(jpeg|png|webp));base64,(.+)$/.exec(String(body.data || ""));
  if (!m) return json({ error: "Kein Bild" }, 400);
  const bytes = Buffer.from(m[3], "base64");
  if (!bytes.length || bytes.length > MAX_BYTES) return json({ error: "Bild zu groß" }, 413);

  const key = newId();
  await store.set(key, bytes, { metadata: { type: m[1], at: Date.now() } });
  return json({ id: key });
};

export const config = { path: "/api/foto" };
