import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // A Supabase call is only sent when something waits for it. "void supabase.from(…).insert(…)"
    // looks right and does nothing, so it needs an await or a .then().
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector:
            "UnaryExpression[operator='void'] > CallExpression[callee.property.name=/^(select|insert|update|upsert|delete|rpc|eq|neq|in|is|match|lt|lte|gt|gte|like|not|or|order|limit|single|maybeSingle)$/]",
          message: "This Supabase call is never sent. Add await or .then().",
        },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // The phone app's built pages and native projects.
    "mobile/www/**",
    "mobile/ios/**",
    "mobile/android/**",
    // Poster and video scripts, not the website.
    "docs/**",
  ]),
]);

export default eslintConfig;
