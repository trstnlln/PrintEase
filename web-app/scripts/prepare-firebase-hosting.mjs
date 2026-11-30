import { access, cp, mkdir, readdir, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const dist = fileURLToPath(new URL("../dist/", import.meta.url));
const publicDir = fileURLToPath(new URL("../../.firebase/public/", import.meta.url));

await access(join(dist, "index.html"));
await access(join(dist, "sw.js"));
const assets = (await readdir(dist)).filter(name => name !== "server" && !name.startsWith("."));
await rm(publicDir, { recursive: true, force: true });
await mkdir(publicDir, { recursive: true });
await Promise.all(assets.map(name => cp(join(dist, name), join(publicDir, name), { recursive: true })));
console.log("Prepared the Firebase Hosting site in .firebase/public.");
