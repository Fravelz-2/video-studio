import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Vendored OpenVid / FFmpeg WASM (not app source)
    "public/openvid/**",
    // Local symlink/copy of workspace packages (gitignored artifact)
    "packages/**",
    "node_modules/**",
    "test-results/**",
    "screenshots/**",
  ]),
]);

export default eslintConfig;
