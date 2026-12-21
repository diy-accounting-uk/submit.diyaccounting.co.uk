---
paths: infra/**/*.java
---

<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# CDK Infrastructure Rules

## Stack Pattern

```java
public class ExampleStack extends Stack {
    public ExampleStack(final Construct scope, final String id, final ExampleStackProps props) {
        super(scope, id, props);
        // 1. Create IAM roles (least privilege)
        // 2. Create Lambda functions (Docker images from ECR)
        // 3. Create API Gateway routes
        // 4. Create CloudWatch alarms/dashboards
        // 5. Output ARNs/URLs via CfnOutput
    }
}
```

## CDK Applications

**Environment Stacks** (`cdk-environment/`): Long-lived shared resources
- ObservabilityStack, DataStack, IdentityStack, HoldingStack, EcrStack

**Application Stacks** (`cdk-application/`): Per-deployment resources
- AuthStack, HmrcStack, ApiStack, EdgeStack, etc.

## Entry Points

- `infra/main/java/co/uk/diyaccounting/submit/SubmitEnvironment.java`
- `infra/main/java/co/uk/diyaccounting/submit/SubmitApplication.java`
- `SubmitBackupAccount.java`, `SubmitCostReporting.java` and `SubmitLake.java` beside them, for `cdk-backup/`, `cdk-cost/` and `cdk-lake/`

## Formatting

- Spotless with Palantir Java Format
- Runs during Maven `install` phase
- Fix: `./mvnw spotless:apply` (only when asked)

## IAM Best Practices

- Follow least privilege principle
- Avoid `Resource: "*"` wildcards
- Use specific ARNs where possible
