<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# Swagger UI 5.36.0, built with DOMPurify 3.5.2

`swagger-ui-bundle.js` is built from the `swagger-ui` package. The prebuilt `swagger-ui-dist` 5.36.0
carries DOMPurify 3.4.17, which has published advisories. The stylesheet and the standalone preset are
the files of the `swagger-ui` package.

Run these commands from the repository root:

```bash
REPO="$PWD"
BUILD="$(mktemp -d)"
cd "$BUILD"
npm init -y
npm install --ignore-scripts --save-exact swagger-ui@5.36.0 dompurify@3.5.2 react@18.3.1 react-dom@18.3.1
printf 'import SwaggerUI from "swagger-ui";\n\nglobalThis.SwaggerUIBundle = SwaggerUI;\n' > entry.js
"$REPO/node_modules/.bin/esbuild" entry.js --bundle --minify --format=iife --platform=browser --target=es2020 \
  --define:process.env.NODE_ENV='"production"' --legal-comments=inline \
  --outfile="$REPO/web/public/docs/api/vendor/swagger-ui-bundle.js"
cp node_modules/swagger-ui/dist/swagger-ui-standalone-preset.js "$REPO/web/public/docs/api/vendor/"
sed '/^\/\*# sourceMappingURL=/d' node_modules/swagger-ui/dist/swagger-ui.css > "$REPO/web/public/docs/api/vendor/swagger-ui.css"
```

- React and React DOM are pinned to 18.3.1, the version in `swagger-ui-dist`. Without the pins, npm installs React DOM 19
  beside React 18 and the bundle holds two copies of React.
- `--legal-comments=inline` keeps the `/*! @license DOMPurify <version>` comment as retire.js reads it. With `eof`,
  retire.js finds no DOMPurify in the bundle and reports no advisory for any version of it.
- The build used esbuild 0.28.2.
- The `sed` line removes the reference to a source map that is not vendored.

Then run `npx retire --path web/public/docs/api/vendor --ignorefile .retireignore.json` and
`npx playwright test --project=browser-tests web/browser-tests/api-docs.browser.test.js`.
