import js from "@eslint/js";
import globals from "globals";

export default [
  { ignores: [".venv/**", "site/**", "dev/**", "data/**"] },
  js.configs.recommended,
  {
    files: ["**/*.js"],
    languageOptions: { ecmaVersion: 2023, sourceType: "script", globals: globals.browser },
    rules: {
      // Page scripts share globals across files, so only unused local names are certain mistakes.
      "no-undef": "off",
      "no-unused-vars": ["error", { vars: "local", args: "none", caughtErrors: "none" }],
      "no-empty": ["error", { allowEmptyCatch: true }],
      "no-redeclare": ["error", { builtinGlobals: false }],
    },
  },
];
