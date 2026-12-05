// Proposal in the link (B6, no account): ?p=<base64url(deflate-raw(JSON))>. Carries the site point + radius and the
// Proposal without the fields the app fills back in (kind, schema version, anchor, site id, confidence).
// CompressionStream is built into current browsers and Node ≥ 18.
export type LinkData = { lat: number; lon: number; r: number; name?: string; p: any };
const DROP = ["kind", "schema_version", "anchor", "site_context", "confidence"];

async function pipe(bytes: Uint8Array, s: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(s));
  return new Uint8Array(await out.arrayBuffer());
}
const b64u = (b: Uint8Array) => { let s = ""; for (const x of b) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
const unb64u = (s: string) => { const t = atob(s.replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(t, (c) => c.charCodeAt(0)); };

/** Compact token for the query string. */
export async function encodeToken(d: LinkData): Promise<string> {
  const p: any = {};
  for (const [k, v] of Object.entries(d.p)) if (!DROP.includes(k)) p[k] = v;
  const json = JSON.stringify({ v: 1, lat: d.lat, lon: d.lon, r: d.r, n: d.name, p });
  return b64u(await pipe(new TextEncoder().encode(json), new CompressionStream("deflate-raw")));
}
export async function decodeToken(tok: string): Promise<LinkData> {
  const o = JSON.parse(new TextDecoder().decode(await pipe(unb64u(tok), new DecompressionStream("deflate-raw"))));
  if (o.v !== 1) throw new Error(`phiên bản link ${o.v} chưa hỗ trợ`);
  return { lat: o.lat, lon: o.lon, r: o.r, name: o.n, p: { kind: "proposal", schema_version: "1.0.0", confidence: "U", author: { kind: "user" }, ...o.p } };
}
/** Full URL of this page with ?p= (other query parameters kept). */
export async function encodeLink(d: LinkData): Promise<string> {
  const u = new URL(location.href);
  u.searchParams.set("p", await encodeToken(d));
  return u.toString();
}
export const decodeLink = decodeToken;
