const { readFileSync } = require("node:fs");
const Module = require("node:module");

// Firebase CLI 14.27 parses each stdout chunk as one response. The Storage
// rules runtime can emit multiple responses in one chunk during Firestore lookups.
if (require("firebase-tools/package.json").version === "14.27.0") {
  const filename = require.resolve("firebase-tools/lib/emulator/storage/rules/runtime.js");
  const loadJavaScript = Module._extensions[".js"];
  Module._extensions[".js"] = (module, path) => {
    if (path !== filename) return loadJavaScript(module, path);
    Module._extensions[".js"] = loadJavaScript;
    const source = readFileSync(path, "utf8");
    const start = source.indexOf('            const serializedRuntimeActionResponse = buf.toString("utf-8").trim();');
    const end = source.indexOf("\n        });", start);
    if (start < 0 || end < 0) throw new Error("Unexpected Firebase Storage emulator source.");

    const handler = source.slice(start, end).replace(
      'const serializedRuntimeActionResponse = buf.toString("utf-8").trim();',
      'const serializedRuntimeActionResponse = line.trim();',
    );
    module._compile(source.slice(0, start) + `
      const lines = ((this._stdoutBuffer ?? "") + buf.toString("utf-8")).split("\\n");
      this._stdoutBuffer = lines.pop();
      lines.forEach(line => {
        ${handler}
      });
    ` + source.slice(end), path);
  };
}
