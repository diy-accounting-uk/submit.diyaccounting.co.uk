// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import js from "@eslint/js";
import google from "eslint-config-google";
import eslintPluginPrettierRecommended from "eslint-plugin-prettier/recommended";
import globals from "globals";
import promise from "eslint-plugin-promise";
import security from "eslint-plugin-security";
import sonarjs from "eslint-plugin-sonarjs";
import react from "eslint-plugin-react";
import importPlugin from "eslint-plugin-import";
import html from "eslint-plugin-html";
import noUnsanitized from "eslint-plugin-no-unsanitized";

const modifiedGoogleConfig = { ...google, rules: { ...google.rules }, ignores: ["**/*.html"] };
delete modifiedGoogleConfig.rules["valid-jsdoc"];
delete modifiedGoogleConfig.rules["require-jsdoc"];

// eslint-plugin-html extracts inline <script> content and lints it under the
// enclosing .html filename. Every config block below has no "files" glob of
// its own, so without this exclusion each would also apply to that extracted
// content the moment any block starts matching .html files.
const notHtml = ["**/*.html"];

/** @type {import('eslint').Linter.FlatConfig[]} */
export default [
  { ...js.configs.recommended, ignores: notHtml },
  modifiedGoogleConfig,
  { ...eslintPluginPrettierRecommended, ignores: notHtml },
  {
    ignores: notHtml,
    plugins: {
      promise,
      security,
      sonarjs,
      react,
      import: importPlugin,
    },
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: "module",
      globals: {
        ...globals.node,
      },
    },
    rules: {
      "prettier/prettier": "error",
      ...promise.configs.recommended.rules,
      ...sonarjs.configs.recommended.rules,
      "sonarjs/os-command": "off",
      // Added to the recommended set in ESLint 10; on once the existing code is fixed
      // Raise allowed cognitive complexity from default (15) to 40
      "sonarjs/cognitive-complexity": ["error", 40],
      // Do not complain about TODO comments
      "sonarjs/todo-tag": "off",
      "no-warning-comments": ["warn", { terms: ["todo", "fixme"], location: "start" }],

      // Formatting and organisation
      "no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "no-extra-semi": 2,
      "object-curly-newline": ["error", { consistent: true }],
      "array-element-newline": ["error", "consistent", { multiline: true, minItems: 10 }],
      "import/newline-after-import": ["error", { count: 1 }],
      "camelcase": "off",

      // ESM import rules
      "import/no-amd": "error",
      "import/no-commonjs": "error",
      "import/no-import-module-exports": "error",
      "import/no-cycle": "error",
      "import/no-dynamic-require": "error",
      "import/no-self-import": "off",
      "import/no-unresolved": "off",
      "import/no-useless-path-segments": "error",
      "import/no-duplicates": "error",
      "sonarjs/fixme-tag": "warn",
    },
  },
  {
    files: ["**/*.js"],
    ignores: ["**/*-tests/**/*.js", "**/*.test.js", "eslint.config.js", "web/public/tests", "web/public/docs"],
    rules: {
      ...security.configs.recommended.rules,
      "security/detect-non-literal-fs-filename": "off",
      "security/detect-non-literal-regexp": "off",
      "security/detect-object-injection": "off",
    },
  },
  // Browser environment for web scripts (submit site)
  {
    files: ["web/public/**/*.js", "web/marketing/**/*.js", "web/browser-tests/**/*.js", "web/unit-tests/**/*.js"],
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
        dataLayer: "writable",
        gtag: "writable",
      },
    },
    rules: {
      "sonarjs/code-eval": "off",
    },
  },
  // Page scripts are classic scripts that share the globals the widgets and submit.js publish on window
  {
    files: ["web/public/**/*.page.js"],
    languageOptions: {
      sourceType: "script",
      globals: {
        showStatus: "readonly",
        hideStatus: "readonly",
        showLoading: "readonly",
        hideLoading: "readonly",
        getGovClientHeaders: "readonly",
        generateRandomState: "readonly",
        HmrcFieldTable: "readonly",
        HmrcDisplayFormat: "readonly",
        hmrcErrorMessage: "readonly",
        showFailure: "readonly",
        requestError: "readonly",
        getObligations: "readonly",
        triggerBsas: "readonly",
        getLossesAndClaims: "readonly",
        getTaxLiabilityAdjustments: "readonly",
        triggerCalculation: "readonly",
        getBsasSelfEmployment: "readonly",
        adjustBsasSelfEmployment: "readonly",
        getSelfEmploymentAnnual: "readonly",
        putSelfEmploymentAnnual: "readonly",
        getBusinessDetails: "readonly",
        getCalculation: "readonly",
        postFinalDeclaration: "readonly",
        putLossesAndClaims: "readonly",
        putTaxLiabilityAdjustments: "readonly",
        getPensionReliefs: "readonly",
        putPensionReliefs: "readonly",
        deletePensionReliefs: "readonly",
        getGiftAid: "readonly",
        putGiftAid: "readonly",
        deleteGiftAid: "readonly",
        getStateBenefits: "readonly",
        postStateBenefit: "readonly",
        deleteStateBenefit: "readonly",
        putStateBenefitAmounts: "readonly",
        getChildBenefitCharge: "readonly",
        putChildBenefitCharge: "readonly",
        deleteChildBenefitCharge: "readonly",
        getItsaIncomeSummary: "readonly",
        getBsasUkProperty: "readonly",
        adjustBsasUkProperty: "readonly",
        getBsasForeignProperty: "readonly",
        adjustBsasForeignProperty: "readonly",
        getUkPropertyAnnual: "readonly",
        putUkPropertyAnnual: "readonly",
        checkAuthStatus: "readonly",
        updateLoginStatus: "readonly",
        formatGbp: "readonly",
        formatGbpWhole: "readonly",
        submitVat: "readonly",
        QRCode: "readonly",
        SwaggerUIBundle: "readonly",
        SwaggerUIStandalonePreset: "readonly",
      },
    },
    rules: {
      "no-empty": "off",
      "no-unused-vars": "off",
      "no-useless-escape": "off",
      "new-cap": "off",
      "promise/catch-or-return": "off",
      "promise/always-return": "off",
      "sonarjs/no-ignored-exceptions": "off",
      "sonarjs/no-nested-conditional": "off",
      "sonarjs/cognitive-complexity": "off",
      "sonarjs/no-gratuitous-expressions": "off",
      "sonarjs/no-unused-vars": "off",
      "sonarjs/no-dead-store": "off",
    },
  },
  // Page scripts that import widgets load as modules
  {
    files: [
      "web/public/videos*.page.js",
      "web/public/guide.page.js",
      "web/public/settings.page.js",
      "web/public/records.page.js",
      "web/public/companies-house/fileCompanyTaxReturn.page.js",
      "web/public/hmrc/itsa/taxCalculation.page.js",
      "web/public/hmrc/itsa/finalDeclaration.page.js",
      "web/public/due.page.js",
    ],
    languageOptions: { sourceType: "module" },
  },
  // Browser environment for gateway site
  {
    files: ["web/www.diyaccounting.co.uk/public/**/*.js"],
    languageOptions: {
      globals: {
        ...globals.browser,
        dataLayer: "writable",
        gtag: "writable",
      },
    },
    rules: {
      "no-invalid-this": "off",
      "prefer-rest-params": "off",
    },
  },
  // Google Analytics gtag snippets use `arguments` by design
  {
    files: ["**/lib/analytics.js"],
    rules: {
      "prefer-rest-params": "off",
    },
  },
  // Guard against DOM XSS via unsanitized HTML, in the submit site's inline
  // page scripts and its shared JS (CodeQL alert 74: DOM text reinterpreted as HTML)
  {
    files: ["web/public/**/*.html"],
    plugins: { html, "no-unsanitized": noUnsanitized },
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
        dataLayer: "writable",
        gtag: "writable",
      },
    },
    rules: {
      "no-unsanitized/property": "error",
      "no-unsanitized/method": "error",
    },
  },
  {
    files: ["web/public/**/*.js"],
    plugins: { "no-unsanitized": noUnsanitized },
    rules: {
      "no-unsanitized/property": "error",
      "no-unsanitized/method": "error",
    },
  },
  {
    settings: {
      react: {
        version: "18",
      },
    },
  },
  {
    ignores: [
      "build/",
      "coverage/",
      "dist/",
      "exports/",
      "node_modules/",
      "eslint.config.js",
      "target/",
      "cdk.out/",
      // Project-specific: exclude tests and scripts from linting-fix
      "app/unit-tests/",
      "app/http-simulator/",
      "app/system-tests/",
      "web/unit-tests/",
      "scripts/",
      "behaviour-tests/",
      "web/browser-tests/",
      // Generated test reports (Playwright HTML reports contain bundled JS)
      "web/public/tests/",
      // Auto-generated CloudFront Function (built by scripts/build-gateway-redirects.cjs)
      "web/www.diyaccounting.co.uk/redirect-function.js",
      // Reference examples for UK Government form field standards
      "web/public/docs/hmrc-form-field-standards/",
      // Developer documentation and archive (not application code)
      "_developers/",
      "reference/",
      // Verbatim copies of the diya-gl tax modules
      "web/public/lib/diya-gl/",
      // Vendored minified library
      "web/public/lib/qrcode.min.js",
      "web/public/lib/books-bundle.js",
      "web/public/docs/api/vendor/",
      // Generated bundle (built from web/public/submit.js)
      "web/public/submit.bundle.js",
    ],
  },
];
