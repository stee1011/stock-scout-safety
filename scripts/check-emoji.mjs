import fs from "node:fs";
import path from "node:path";

const roots = ["src", "public"];
const emojiPattern = /\p{Extended_Pictographic}/u;
const skipDirs = new Set(["node_modules", "dist", ".git"]);
const binaryExtensions = new Set([".ico", ".png", ".jpg", ".jpeg", ".gif", ".webp", ".woff", ".woff2", ".pdf"]);

function walk(dir, files) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skipDirs.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, files);
    else files.push(full);
  }
}

const files = [];
for (const root of roots) walk(root, files);

const hits = [];
for (const file of files) {
  if (binaryExtensions.has(path.extname(file).toLowerCase())) continue;
  const text = fs.readFileSync(file, "utf8");
  const lines = text.split(/\r?\n/);
  lines.forEach((line, index) => {
    if (emojiPattern.test(line)) hits.push(`${file}:${index + 1}: ${line.trim()}`);
  });
}

if (hits.length > 0) {
  console.error("Emoji characters are not allowed:\n" + hits.join("\n"));
  process.exit(1);
}

console.log(`check:emoji passed (${files.length} files).`);
