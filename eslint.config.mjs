import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { FlatCompat } from "@eslint/eslintrc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

const eslintConfig = [
  {
    ignores: [
      ".next/**",
      "node_modules/**",
      "dist/**",
      "coverage/**",
      "next-env.d.ts",
      "*.tsbuildinfo",
      "public/**",
    ],
  },
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    rules: {
      // Spotify album art is rendered with plain <img> because the image source is
      // an external, dynamic Spotify CDN URL; next/image would require remote
      // pattern configuration and an optimization layer for artwork thumbnails.
      "@next/next/no-img-element": "off",
    },
  },
];

export default eslintConfig;
