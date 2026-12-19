import js from "@eslint/js";
import tseslint from "typescript-eslint";
import eslintConfigPrettier from "eslint-config-prettier";

export const baseConfig = tseslint.config(
  {
    ignores: ["dist/**", ".next/**", "coverage/**", "src/generated/**", "node_modules/**"],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  eslintConfigPrettier,
  {
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      "@typescript-eslint/consistent-type-imports": [
        "error",
        { prefer: "type-imports", fixStyle: "inline-type-imports" },
      ],
      "no-eval": "error",
      "no-implied-eval": "error",
      "no-restricted-syntax": [
        "error",
        {
          selector: "MemberExpression[property.name='$queryRawUnsafe']",
          message: "$queryRawUnsafe is forbidden. Use parameterized Prisma.sql tagged templates.",
        },
        {
          selector: "MemberExpression[property.name='$executeRawUnsafe']",
          message: "$executeRawUnsafe is forbidden. Use parameterized Prisma.sql tagged templates.",
        },
      ],
    },
  },
);

export default baseConfig;
