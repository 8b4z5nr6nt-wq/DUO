import { defineConfig } from "vite";
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
const { version } = JSON.parse(
  readFileSync(new URL("./package.json", import.meta.url), "utf8"),
);
export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(version) },
  base: "./",
  plugins: [
    {
      name: "version-offline-cache",
      transformIndexHtml(html) {
        return html.replaceAll("%APP_VERSION%", version);
      },
      writeBundle(options, bundle) {
        const hash = createHash("sha256");
        for (const name of Object.keys(bundle).sort()) {
          const entry = bundle[name];
          hash.update(name);
          hash.update(
            entry.type === "chunk" ? entry.code : String(entry.source),
          );
        }
        const file = `${options.dir}/sw.js`;
        for (const asset of [
          "sw.js",
          "manifest.webmanifest",
          "icon-192.png",
          "icon-512.png",
          "apple-touch-icon.png",
          "icons/home-86c483babb0d-152.png",
          "icons/home-d15928e70445-167.png",
          "icons/home-771d6e9b6a60-180.png",
          "icons/home-085c9fab60ea-192.png",
          "icons/home-e0c499c0d349-512.png",
        ]) {
          hash.update(asset);
          hash.update(readFileSync(`${options.dir}/${asset}`));
        }
        writeFileSync(
          file,
          readFileSync(file, "utf8").replace(
            "duo-shell-v1",
            `duo-shell-${hash.digest("hex").slice(0, 16)}`,
          ),
        );
      },
    },
  ],
});
