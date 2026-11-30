import JsBarcode from "jsbarcode";

export function generateCode128Value(sku: string): string {
  const compact = sku.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  return compact.length >= 6 ? compact : `HP${compact.padEnd(6, "0")}`;
}

export function renderBarcodeSvg(value: string): string {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  JsBarcode(svg, value, {
    format: "CODE128",
    displayValue: true,
    fontSize: 14,
    margin: 8,
    height: 56,
    background: "#ffffff",
    lineColor: "#0f172a",
  });
  return svg.outerHTML;
}

export function isLikelyScannerBurst(times: number[]): boolean {
  if (times.length < 6) return false;
  const gaps = times.slice(1).map((time, index) => time - (times[index] ?? 0));
  return gaps.every((gap) => gap < 50);
}
