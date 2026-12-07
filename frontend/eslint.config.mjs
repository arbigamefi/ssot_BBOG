import js from "@eslint/js";
import nextPlugin from "@next/eslint-plugin-next";
import tsParser from "@typescript-eslint/parser";
import reactHooks from "eslint-plugin-react-hooks";

// ESLint holds the import boundaries; TypeScript checks the rest.

const SDK_SOURCE = {
  regex: "(^|/)packages/[^/]+/src/|^@ssot/ssot/src/",
  message: "Import the package, not its source."
};
const VIEM = { name: "viem", message: "Use the @ssot/ssot SDK." };
const WALLET = ["wagmi", "@wagmi/core", "@rainbow-me/rainbowkit"].map((name) => ({
  name,
  message: "Wallet libraries stay in app-shell, where the providers are wired."
}));
const ETHERS = { name: "ethers", message: "Use the @ssot/ssot SDK." };

/** Files under `src/` that may not import these packages and, by relative path, these folders. */
function limit(files, { packages = [], folders = [], message, ignores = [] }) {
  return {
    files: files.map((file) => `apps/web/src/${file}`),
    ignores: ignores.map((file) => `apps/web/src/${file}`),
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [...packages, ETHERS],
          patterns: [
            SDK_SOURCE,
            ...(folders.length > 0
              ? [{ regex: `^(\\.\\./)+(${folders.join("|")})(/|$)`, message }]
              : [])
          ]
        }
      ]
    }
  };
}

const TESTS = ["**/*.test.{ts,tsx}"];
const DRAWING = ["react", "react-dom", "next-intl"].map((name) => ({
  name,
  message: "Rules are plain functions: no React, no copy."
}));

export default [
  { ignores: ["**/node_modules/**", "**/.next/**", "**/dist/**"] },
  js.configs.recommended,
  {
    ...nextPlugin.flatConfig.coreWebVitals,
    files: ["apps/web/**/*.{js,jsx,ts,tsx}"],
    rules: {
      ...nextPlugin.flatConfig.coreWebVitals.rules,
      "@next/next/no-html-link-for-pages": "off",
      // Local SVGs only: brand marks, token marks and flags.
      "@next/next/no-img-element": "off"
    },
    settings: { next: { rootDir: "apps/web/" } }
  },
  {
    files: ["apps/**/*.{ts,tsx}", "packages/**/*.{ts,tsx}"],
    languageOptions: { parser: tsParser },
    rules: { "no-undef": "off", "no-unused-vars": "off" }
  },
  {
    files: ["apps/web/src/**/*.{ts,tsx}"],
    plugins: { "react-hooks": reactHooks },
    rules: { "react-hooks/rules-of-hooks": "error", "react-hooks/exhaustive-deps": "error" }
  },

  // The web app's layers, top to bottom (docs/design/11-component-library.md §1). The last block
  // that matches a file replaces the ones before it, so each lists everything it forbids.
  limit(["**/*.{ts,tsx}"], { packages: [VIEM, ...WALLET] }),
  limit(["app-shell/**/*.{ts,tsx}"], { packages: [VIEM] }),
  limit(["server/**/*.{ts,tsx}"], { packages: WALLET }),
  limit(["features/**/*.{ts,tsx}"], {
    packages: [VIEM, ...WALLET],
    folders: ["app", "app-shell"],
    message: "A feature does not know the pages or the shell around it.",
    ignores: TESTS
  }),
  limit(["components/**/*.{ts,tsx}"], {
    packages: [VIEM, ...WALLET],
    folders: ["app", "app-shell", "features", "server"],
    message: "A shared component does not know the features that use it.",
    ignores: TESTS
  }),
  limit(["{config,lib,i18n}/**/*.{ts,tsx}"], {
    packages: [VIEM, ...WALLET],
    folders: ["app", "app-shell", "features", "components", "server"],
    message: "Foundations do not know what is built on them.",
    ignores: TESTS
  }),
  limit(["features/casino/room/**/*.ts"], {
    packages: [
      VIEM,
      ...WALLET,
      { name: "next-intl", message: "The room decides; the table finds the words." }
    ],
    folders: [
      "app",
      "app-shell",
      "components",
      "(casino/)?(table|dice|roulette|keno|plinko|slots|coin-toss|baccarat|sic-bo)"
    ],
    message: "The room runs every game and draws none: no UI, no single game.",
    ignores: TESTS
  }),
  limit(["features/casino/{*/*-rules,*/*-game,*/*-motion,payout,lobby-odds,games}.ts"], {
    packages: [VIEM, ...WALLET, ...DRAWING],
    folders: ["app", "app-shell", "components", "(casino/)?table"],
    message: "Rules and motion are plain functions: no UI.",
    ignores: TESTS
  })
];
