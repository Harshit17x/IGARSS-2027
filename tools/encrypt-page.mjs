// Encrypts the sprint page for public hosting.
// Usage: PAGE_PASSWORD=... node tools/encrypt-page.mjs <in.html> <out.html>
// Output is tools/gate.html with the page embedded as AES-256-GCM ciphertext (key from PBKDF2-SHA256).
import { readFile, writeFile } from "node:fs/promises";
import { webcrypto } from "node:crypto";

const [, , inPath, outPath] = process.argv;
const pass = process.env.PAGE_PASSWORD || "";
if (!inPath || !outPath) { console.error("Usage: node tools/encrypt-page.mjs <in.html> <out.html>"); process.exit(1); }
if (pass.length < 8) { console.error("PAGE_PASSWORD is missing or shorter than 8 characters. Set the repository secret first."); process.exit(1); }

const { subtle } = webcrypto;
const enc = new TextEncoder();
const b64 = u => Buffer.from(u).toString("base64");
const ITER = 600000;

let html = await readFile(inPath, "utf8");
// Tell the page's own lock that the gate already checked the password.
const flag = "<script>window.__SPRINT_UNLOCKED = true;</script>";
html = /<head>/i.test(html) ? html.replace(/<head>/i, m => m + flag) : flag + html;

const salt = webcrypto.getRandomValues(new Uint8Array(16));
const iv = webcrypto.getRandomValues(new Uint8Array(12));
const base = await subtle.importKey("raw", enc.encode(pass), "PBKDF2", false, ["deriveKey"]);
const key = await subtle.deriveKey({ name: "PBKDF2", salt, iterations: ITER, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
const ct = new Uint8Array(await subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(html)));

// Self-check: the payload must decrypt back to exactly the page.
const back = new TextDecoder().decode(await subtle.decrypt({ name: "AES-GCM", iv }, key, ct));
if (back !== html) throw new Error("Round-trip check failed: ciphertext does not decrypt to the page.");

const gate = await readFile(new URL("./gate.html", import.meta.url), "utf8");
const lib = await readFile(new URL("../spectral-gate.js", import.meta.url), "utf8");
for (const marker of ["__PAYLOAD__", "/*__GATE_LIB__*/"]) {
  if (gate.split(marker).length !== 2) throw new Error(`tools/gate.html must contain the ${marker} marker exactly once.`);
}
if (/<\/script/i.test(lib)) throw new Error("spectral-gate.js must not contain a closing script tag.");
const payload = JSON.stringify({ v: 1, iter: ITER, salt: b64(salt), iv: b64(iv), ct: b64(ct) });
await writeFile(outPath, gate.replace("/*__GATE_LIB__*/", () => lib).replace("__PAYLOAD__", () => payload));
console.log(`Encrypted ${inPath} -> ${outPath} (${ct.length} bytes of ciphertext)`);
