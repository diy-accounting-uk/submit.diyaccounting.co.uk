---
paths: app/functions/**/*.js
---

<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# Lambda Function Rules

## Structure Pattern

```javascript
export async function ingestHandler(event) {
  validateEnv(["REQUIRED_VARIABLE"]);
  const { request } = extractRequest(event);
  try {
    // validate the input, run the business logic, call AWS
    return http200OkResponse({ request, headers: {}, data: result });
  } catch (error) {
    logger.error({ message: "What failed", error: error.message });
    return http500ServerErrorResponse({ request, headers: {}, message: "Internal server error" });
  }
}
```

`app/lib/httpResponseHelper.js` holds a response function for each status code.

## Naming

- Files: `{feature}{Method}.js` (e.g., `hmrcVatReturnPost.js`)
- Handlers: `{feature}Handler` or `ingestHandler`

## Error Handling

- Use Pino logger with structured logging
- Include correlation IDs for tracing
- Return appropriate HTTP status codes
- Never add fallback paths that hide failures

## Security

- Validate all user input
- Use AWS Secrets Manager for secrets (via ARN env vars)
- Check JWT validation in `customAuthorizer.js`
- Verify bundle entitlements before feature access
