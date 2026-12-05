// Pack source over HTTP (browser): GeoParquet read by range requests; file sizes come from the manifest,
// so no HEAD request is needed. Base URL: the local dev server (/packs/...).
import { asyncBufferFromUrl } from "hyparquet";
import type { PackSource } from "./cut.ts";

export async function urlSource(base: string): Promise<PackSource> {
  base = base.replace(/\/+$/, "");
  const get = async (f: string) => {
    const r = await fetch(`${base}/${f}`);
    if (!r.ok) throw new Error(`${base}/${f}: HTTP ${r.status}`);
    return r.json();
  };
  const [manifest, landmarks, wind] = await Promise.all([get("manifest.json"), get("landmarks.json"), get("wind.json").catch(() => undefined)]);
  const size: Record<string, number> = {};
  for (const l of manifest.layers) for (const f of l.files) size[f.path] = f.bytes;
  return { manifest, landmarks, wind, file: (name) => asyncBufferFromUrl({ url: `${base}/${name}`, byteLength: size[name] }) };
}
