import { defineConfig, globalIgnores } from "eslint/config"
import tseslint from "typescript-eslint"
import reactHooks from "eslint-plugin-react-hooks"
import globals from "globals"

export default defineConfig([
  globalIgnores([
    "dist/**",
    "public/**",
    ".wrangler/**",
    "src/routeTree.gen.ts",
    "src/worker-configuration.d.ts",
    // Generated migrations.
    "drizzle/**",
    // The Astro marketing site has its own checks (astro check).
    "marketing/**",
    // Other working copies of this app made by coding sessions.
    ".claude/**",
  ]),
  ...tseslint.configs.recommended,
  reactHooks.configs.flat["recommended-latest"] ?? reactHooks.configs["recommended-latest"],
  {
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },
  {
    // Vendored Tremor Raw components, kept close to upstream so they stay easy
    // to re-sync. They predate React 19's stricter hook rules; our own code in
    // src/components/app/ is held to them.
    files: ["src/components/*.tsx", "src/lib/tremor/*.ts"],
    rules: {
      "react-hooks/set-state-in-effect": "off",
      "react-hooks/immutability": "off",
    },
  },
])
