import { defineConfig } from "tsup";
import { readFileSync } from "fs";
import { join } from "path";

const pkg = JSON.parse(readFileSync(join(__dirname, "package.json"), "utf-8"));

const banner = {
  js: `/*!
 * ${pkg.name} v${pkg.version}
 * ${pkg.description}
 * (c) ${new Date().getFullYear()} ${pkg.author}
 * Released under the ${pkg.license} license.
 */`,
};

export default defineConfig({
  entry: ["src/index.ts"],
  outDir: "dist",
  format: ["cjs", "esm"],
  target: "es2020",
  sourcemap: false,
  dts: true,
  splitting: false,
  clean: true,
  minify: false,
  banner,
  external: ["react", "react-native", "expo-application"],
  // The version ends up in the user agent, so every request names the SDK release that sent it.
  define: {
    __SDK_VERSION__: JSON.stringify(pkg.version),
  },
});
