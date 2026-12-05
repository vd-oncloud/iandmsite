// json.dumps(obj, ensure_ascii=False, separators=(",", ":")) as Python writes it, so the TypeScript cutter
// can be compared byte for byte with pipeline/cut_site.py. JavaScript has one number type, Python two:
// a value is written as a Python float ("9.0", "-0.0", "1e-05") when its key says so.
const FLOAT_KEYS = new Set(["area_m2", "height_m", "buffer_m", "lat", "lon"]);
const FLOAT_ARRAYS = new Set(["coordinates", "origin", "position"]);

/** Python repr(float). */
export function pyFloat(x: number): string {
  if (Number.isNaN(x)) return "NaN";
  if (!Number.isFinite(x)) return x > 0 ? "Infinity" : "-Infinity";
  if (x === 0) return Object.is(x, -0) ? "-0.0" : "0.0";
  // shortest round-trip digits (same in both languages), then Python's layout: exponent when exp < -4 or >= 16
  const [m, e] = x.toExponential().split("e");
  const exp = Number(e);
  const neg = m.startsWith("-");
  const digits = m.replace("-", "").replace(".", "");
  let s: string;
  if (exp < -4 || exp >= 16) {
    s = digits[0] + (digits.length > 1 ? "." + digits.slice(1) : "") + "e" + (exp < 0 ? "-" : "+") + String(Math.abs(exp)).padStart(2, "0");
  } else if (exp < 0) {
    s = "0." + "0".repeat(-exp - 1) + digits;
  } else if (digits.length > exp + 1) {
    s = digits.slice(0, exp + 1) + "." + digits.slice(exp + 1);
  } else {
    s = digits + "0".repeat(exp + 1 - digits.length) + ".0";
  }
  return (neg ? "-" : "") + s;
}

export function pyDumps(v: unknown): string {
  const out: string[] = [];
  const write = (v: any, float: boolean, floatArr: boolean): void => {
    if (v === null || v === undefined) out.push("null");
    else if (typeof v === "number") out.push(float ? pyFloat(v) : String(v));
    else if (typeof v === "boolean") out.push(v ? "true" : "false");
    else if (typeof v === "string") out.push(JSON.stringify(v));
    else if (Array.isArray(v)) {
      out.push("[");
      v.forEach((x, i) => (i && out.push(","), write(x, floatArr, floatArr)));
      out.push("]");
    } else {
      out.push("{");
      Object.entries(v).forEach(([k, x], i) => {
        if (i) out.push(",");
        out.push(JSON.stringify(k), ":");
        write(x, FLOAT_KEYS.has(k), FLOAT_ARRAYS.has(k));
      });
      out.push("}");
    }
  };
  write(v, false, false);
  return out.join("");
}

/** Python round(x, n), n >= 1: correctly rounded. toFixed is too (exact decimal arithmetic in the spec), and
 * exact binary ties cannot occur for n >= 1 (10^n carries a factor 5), so ties-to-even never comes up. */
export const pyRound = (x: number, n: number): number => Number(x.toFixed(n));

/** numpy.round(x, n): rint(x * 10^n) / 10^n — round half to even on the scaled value, keeps -0.0. */
export function npRound(x: number, n: number): number {
  const p = 10 ** n, y = x * p;
  const r = Math.abs(y - Math.trunc(y)) === 0.5 ? 2 * Math.round(y / 2) : Math.round(y);
  return r / p;
}
