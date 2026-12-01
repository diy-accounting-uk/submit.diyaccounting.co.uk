<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# syn1

## Runtime

AWS's Synthetics runtime pages:

| Runtime | Lambda runtime |
| --- | --- |
| syn-nodejs-puppeteer-11.0 | Node.js 20.x |
| syn-nodejs-puppeteer-12.0 | Node.js 22.x |
| syn-nodejs-puppeteer-13.0 | Node.js 22.x |
| syn-nodejs-puppeteer-19.0 (newest listed) | Node.js 22.x |
| syn-nodejs-playwright-5.0, 5.1, 6.0 | Node.js 22.x |
| syn-nodejs-playwright-9.0 (newest listed) | Node.js 22.x |

Pages:
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch_Synthetics_Library_nodejs_puppeteer.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch_Synthetics_Library_nodejs_playwright.html
- https://docs.aws.amazon.com/AmazonCloudWatch/latest/monitoring/CloudWatch_Synthetics_Runtime_Support_Policy.md

No Synthetics Node.js runtime runs on Node.js 24. aws-cdk-lib 2.275.0 has
`SYNTHETICS_NODEJS_PUPPETEER_*` up to 13_0 and `SYNTHETICS_NODEJS_PLAYWRIGHT_*` up to 6_0, all on
Node.js 22. Moving to 13.0 keeps Node.js 22, so it would not clear the AWS Health notice; the
canaries stay on 12.0. The move waits for AWS to publish a Node.js 24 Synthetics runtime and for a
CDK release with its constant.

## Cleanup

`Canary` in 2.275.0 has `cleanup(Cleanup.LAMBDA)` (deprecated) and `provisionedResourceCleanup(true)`.
Both canaries now set `provisionedResourceCleanup(true)`, which synthesises
`ProvisionedResourceCleanup: AUTOMATIC`: CloudFormation deletes the canary's Lambda function and
layers with the canary.
