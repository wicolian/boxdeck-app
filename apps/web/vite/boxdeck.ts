import * as NodeFileSystem from "@effect/platform-node/NodeFileSystem";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as NodeURL from "node:url";
import JSZip from "jszip";
import type { Plugin } from "vite-plus";

// Keep the vendor snapshot byte-for-byte, including its relative imports and license.
export async function boxdeckScene(): Promise<Plugin> {
  const files = new Map<string, Uint8Array>();
  for (const name of ["boxdeck-mind", "boxdeck-voice"]) {
    const zip = await JSZip.loadAsync(
      await Effect.runPromise(
        Effect.flatMap(FileSystem.FileSystem, (fs) =>
          fs.readFile(NodeURL.fileURLToPath(new URL("../deps/" + name + ".zip", import.meta.url))),
        ).pipe(Effect.provide(NodeFileSystem.layer)),
      ),
    );
    for (const entry of Object.values(zip.files)) {
      if (entry.dir) continue;
      // Only the voice adapter needs the combined listener's API prefix.
      const source =
        entry.name === "mind/jarvis.js"
          ? new TextEncoder().encode(
              (await entry.async("string"))
                .replaceAll("'/api/jarvis/", "'/boxdeck/api/jarvis/")
                .replaceAll("'/api/stream?", "'/boxdeck/api/stream?"),
            )
          : await entry.async("uint8array");
      files.set("/" + entry.name, source);
    }
  }
  return {
    name: "boxdeck:mind",
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const url = request.url ?? "";
        const source = files.get(url);
        if (!source) return next();
        response.setHeader("Content-Type", url.endsWith(".js") ? "text/javascript" : "text/plain");
        response.end(source);
      });
    },
    generateBundle() {
      for (const [name, source] of files)
        this.emitFile({ type: "asset", fileName: name.slice(1), source });
    },
  };
}
