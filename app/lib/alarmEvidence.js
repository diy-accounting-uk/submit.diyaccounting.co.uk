// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability OPS-76 Gather alarm evidence for investigation
// - **Use when:** an operator investigating a firing alarm needs the right log groups, X-Ray filters and console links fast.
// - **Does:** alarmEvidence.js maps a CloudWatch alarm to the log groups, X-Ray filters, DynamoDB tables and console links an operator needs, via an ordered rule list with unconditional fallbacks so every alarm resolves to something. alarmWindow.js derives the absolute time window for those queries, floored at five minutes and capped at one hour to cover log delivery lag. resolve-alarm-evidence.mjs runs this mapping from the command line.
// - **Run:** `node scripts/resolve-alarm-evidence.mjs --alarm-name <name> --region <region> --from-alarm`; `node scripts/resolve-alarm-evidence.mjs --alarm-name <name> --deployment <deployment> --namespace <namespace> --metric-name <metric> --dimensions '<json>' --start <iso> --end <iso> --region <region>`
// - **Entry:** `app/lib/alarmEvidence.js:resolveAlarmEvidence`; `app/lib/alarmWindow.js:resolveAlarmWindow`; `scripts/resolve-alarm-evidence.mjs`
// - **Files:** app/lib/alarmEvidence.js, app/unit-tests/lib/alarmEvidence.test.js, app/lib/alarmWindow.js, app/unit-tests/lib/alarmWindow.test.js, scripts/resolve-alarm-evidence.mjs, app/unit-tests/scripts/resolveAlarmEvidence.test.js
// - **Keywords:** alarm evidence, log groups, x-ray, console links, investigation, triage, time window
// - **Related:** OPS-71, OPS-80
// @end-capability

// app/lib/alarmEvidence.js
//
// Maps a CloudWatch alarm to the evidence an operator needs: which log
// groups to query, which X-Ray filter to search, which DynamoDB tables are
// behind it, and any AWS or GitHub console page that carries evidence a
// log group cannot. Pure: no AWS calls, no I/O. The caller resolves the
// deployment slug and, for a stack error alarm, the stack's function names
// and the ones that logged the errors, and passes them in.
//
// The mapping is an ordered list of rules, not a row per alarm name: most
// rules key on the metric namespace and read the resource name out of the
// alarm's own dimensions, so a new Lambda alarm needs no new row. The last
// two rules are unconditional fallbacks, so every alarm resolves to some
// evidence, including one added tomorrow.

const FAMILY_KEY_PATTERN = /^(ci|prod)-(app|env)-(.+)$/;

// A stack error alarm is named "<prefix>-<stack>-stack-errors" (see
// infra/main/java/co/uk/diyaccounting/submit/constructs/Lambda.java). Its metric has no function
// dimension, so the caller resolves the stack's function names from the metric filters behind it
// and the functions that logged the errors from the breakdown record (app/lib/alarmBreakdown.js).
const STACK_ERRORS_SUFFIX = "-stack-errors";

const CUSTOMER_TABLE_SUFFIXES = ["receipts", "bundles", "passes", "subscriptions", "hmrc-api-requests"];

// Submit/Security metric names map to the CloudTrail event name behind
// them, so the Logs Insights query can filter on it directly.
const CLOUDTRAIL_EVENT_NAMES = {
  DynamoDbCustomerTableScan: "Scan",
  DynamoDbCustomerTableGetItem: "GetItem",
  SaltSecretUnexpectedRead: "GetSecretValue",
  EmailHashSecretUnexpectedRead: "GetSecretValue",
};

function parseFamilyParts(familyKey) {
  const match = (familyKey || "").match(FAMILY_KEY_PATTERN);
  if (!match) return null;
  const [, env, kind, suffix] = match;
  return { env, kind, suffix };
}

function lastArnSegment(value) {
  if (!value) return null;
  const parts = value.split(":");
  return parts[parts.length - 1] || null;
}

function genericInsightsQuery(logGroupNamePrefixes) {
  if (!logGroupNamePrefixes.length) return null;
  const source = logGroupNamePrefixes.map((prefix) => `'${prefix}'`).join(", ");
  return [
    `SOURCE logGroups(namePrefix: [${source}])`,
    "| fields @timestamp, @logStream, level, message, requestId",
    "| filter level >= 40 or @message like /(?i)error|fail|exception/",
    "| sort @timestamp desc",
    "| limit 200",
  ].join("\n");
}

// A web ACL log record holds the request that a rule acted on, so the rows that explain a WAF
// alarm are counts of the blocked requests by rule, client address and country.
function wafBlockedRequestsInsightsQuery(logGroupNamePrefixes) {
  if (!logGroupNamePrefixes.length) return null;
  const source = logGroupNamePrefixes.map((prefix) => `'${prefix}'`).join(", ");
  return [
    `SOURCE logGroups(namePrefix: [${source}])`,
    '| filter action = "BLOCK"',
    "| stats count() by terminatingRuleId, httpRequest.clientIp, httpRequest.country",
    "| sort count() desc",
    "| limit 200",
  ].join("\n");
}

// The detections log group holds EventBridge copies of the CloudTrail events each security
// detector counts, with the CloudTrail record under "detail".
function securityDetectionsInsightsQuery(logGroupNamePrefixes, eventName) {
  const source = logGroupNamePrefixes.map((prefix) => `'${prefix}'`).join(", ");
  const lines = [
    `SOURCE logGroups(namePrefix: [${source}])`,
    "| fields @timestamp, detail.eventName, detail.eventSource, detail.errorCode, detail.userIdentity.arn, detail.requestParameters.tableName, detail.requestParameters.secretId",
  ];
  if (eventName) lines.push(`| filter detail.eventName = "${eventName}"`);
  lines.push("| sort @timestamp desc", "| limit 200");
  return lines.join("\n");
}

// Ordered: the first matching rule wins. Rules are tried in this order; the first match
// determines the evidence triage path.
const EVIDENCE_RULES = [
  {
    id: 1,
    match: (ctx) => ctx.familyParts?.kind === "env" && ctx.familyParts.suffix === "hmrc-submission-failure",
    build: (ctx) => {
      const prefixes = [`/aws/lambda/${ctx.deployment}-app-hmrc-vat-return-post`];
      return {
        logGroupNamePrefixes: prefixes,
        tableNames: [`${ctx.env}-env-hmrc-api-requests`],
        xrayFilterExpression: `service("${ctx.deployment}-app-hmrc-vat-return-post-worker") { fault = true OR error = true }`,
        insightsQuery: genericInsightsQuery(prefixes),
      };
    },
  },
  {
    id: 2,
    match: (ctx) => ctx.familyParts?.kind === "env" && ctx.familyParts.suffix === "bundle-cap-reached",
    build: (ctx) => {
      const prefixes = [`/aws/lambda/${ctx.deployment}-app-bundle-post`];
      return {
        logGroupNamePrefixes: prefixes,
        tableNames: [`${ctx.env}-env-bundle-capacity`, `${ctx.env}-env-bundles`],
        xrayFilterExpression: `service("${ctx.deployment}-app-bundle-post-worker") { fault = true OR error = true }`,
        insightsQuery: genericInsightsQuery(prefixes),
      };
    },
  },
  {
    id: 3,
    match: (ctx) => ctx.namespace === "Submit/Security",
    build: (ctx) => {
      const prefixes = [`/aws/events/${ctx.env}-env-security-detections`];
      const isCustomerTableMetric = ctx.metricName === "DynamoDbCustomerTableScan" || ctx.metricName === "DynamoDbCustomerTableGetItem";
      return {
        logGroupNamePrefixes: prefixes,
        tableNames: isCustomerTableMetric ? CUSTOMER_TABLE_SUFFIXES.map((suffix) => `${ctx.env}-env-${suffix}`) : [],
        insightsQuery: securityDetectionsInsightsQuery(prefixes, CLOUDTRAIL_EVENT_NAMES[ctx.metricName]),
      };
    },
  },
  {
    id: 4,
    match: (ctx) => ctx.familyParts?.kind === "app" && ctx.familyParts.suffix === "api-5xx",
    build: (ctx) => {
      const prefixes = [`/aws/apigw/${ctx.env}-env/access`, `/aws/lambda/${ctx.deployment}-app-`];
      return {
        logGroupNamePrefixes: prefixes,
        xrayFilterExpression: "fault = true OR error = true",
        insightsQuery: genericInsightsQuery(prefixes),
      };
    },
  },
  {
    id: 5,
    match: (ctx) => ctx.namespace === "CloudWatchSynthetics",
    build: (ctx) => {
      const canaryName = ctx.dimensions.CanaryName;
      const prefixes = [`/aws/lambda/cwsyn-${canaryName}-`, `/aws/apigw/${ctx.env}-env/access`];
      return {
        logGroupNamePrefixes: prefixes,
        xrayFilterExpression: "fault = true OR error = true",
        insightsQuery: genericInsightsQuery(prefixes),
      };
    },
  },
  {
    id: 6,
    match: (ctx) => ctx.namespace === "AWS/Lambda",
    build: (ctx) => {
      const functionName = ctx.dimensions.FunctionName;
      const prefixes = [`/aws/lambda/${functionName}`];
      return {
        logGroupNamePrefixes: prefixes,
        xrayFilterExpression: `service("${functionName}") { fault = true OR error = true }`,
        insightsQuery: genericInsightsQuery(prefixes),
      };
    },
  },
  {
    id: 7,
    match: (ctx) => ctx.namespace === "AWS/States",
    build: (ctx) => {
      const stateMachineArn = ctx.dimensions.StateMachineArn;
      const name = lastArnSegment(stateMachineArn);
      const prefixes = name ? [`/aws/vendedlogs/states/${name}`] : [];
      return {
        logGroupNamePrefixes: prefixes,
        insightsQuery: genericInsightsQuery(prefixes),
        extraLinks: stateMachineArn
          ? [
              {
                label: "State machine executions",
                url: `https://eu-west-2.console.aws.amazon.com/states/home?region=eu-west-2#/statemachines/view/${encodeURIComponent(stateMachineArn)}`,
              },
            ]
          : [],
      };
    },
  },
  {
    id: 8,
    match: (ctx) => ctx.namespace === "AWS/Firehose",
    build: (ctx) => {
      const prefixes = [`/aws/kinesisfirehose/${ctx.dimensions.DeliveryStreamName}`];
      return { logGroupNamePrefixes: prefixes, insightsQuery: genericInsightsQuery(prefixes) };
    },
  },
  {
    id: 9,
    match: (ctx) => ctx.namespace === "Glue Data Quality",
    build: (ctx) => {
      const prefixes = [`/aws/lambda/${ctx.env}-env-data-quality-run`];
      return {
        logGroupNamePrefixes: prefixes,
        insightsQuery: genericInsightsQuery(prefixes),
        extraLinks: [
          {
            label: "Glue Data Quality ruleset",
            url: "https://eu-west-2.console.aws.amazon.com/glue/home?region=eu-west-2#/v2/data-quality",
          },
        ],
      };
    },
  },
  {
    id: 10,
    match: (ctx) => ctx.namespace === "AWS/RUM",
    build: () => ({
      xrayFilterExpression: "fault = true OR error = true",
      noEvidenceReason: "RUM events are not written to CloudWatch Logs.",
      extraLinks: [
        {
          label: "RUM app monitor",
          url: "https://eu-west-2.console.aws.amazon.com/rum/home?region=eu-west-2#/",
        },
      ],
    }),
  },
  {
    id: 11,
    match: (ctx) => ctx.namespace === "AWS/WAFV2",
    build: (ctx) => {
      const prefixes = [`aws-waf-logs-${ctx.deployment}-app`, `/aws/lambda/${ctx.deployment}-app-waf-scan-detect`];
      return {
        logGroupNamePrefixes: prefixes,
        insightsQuery: wafBlockedRequestsInsightsQuery([prefixes[0]]),
        extraLinks: [
          {
            label: "Web ACL sampled requests",
            url: "https://us-east-1.console.aws.amazon.com/wafv2/homev2/web-acls?region=global",
          },
        ],
      };
    },
  },
  {
    id: 12,
    match: (ctx) => ctx.namespace === "AWS/CertificateManager",
    build: () => ({
      noEvidenceReason: "Certificates are managed in ACM; there is no log group to query.",
      extraLinks: [
        { label: "Certificate in ACM", url: "https://us-east-1.console.aws.amazon.com/acm/home?region=us-east-1" },
        {
          label: "certificate-check.yml runs",
          url: "https://github.com/diy-accounting-uk/submit.diyaccounting.co.uk/actions/workflows/certificate-check.yml",
        },
      ],
    }),
  },
  {
    id: 13,
    // Namespace is "<env>-submit.diyaccounting.co.uk" (e.g. "prod-submit.diyaccounting.co.uk"),
    // where <env> is one of this file's known environment names (see FAMILY_KEY_PATTERN).
    // Anchored at both ends so an unrelated namespace that merely ends with the domain
    // (e.g. "evilsubmit.diyaccounting.co.uk") cannot match.
    match: (ctx) => {
      const namespace = ctx.namespace || "";
      return namespace === "submit.diyaccounting.co.uk" || /^(ci|prod)-submit\.diyaccounting\.co\.uk$/.test(namespace);
    },
    build: () => ({
      noEvidenceReason: "The evidence is a GitHub Actions run, not an AWS resource.",
      extraLinks: [
        {
          label: "probe-test.yml runs",
          url: "https://github.com/diy-accounting-uk/submit.diyaccounting.co.uk/actions/workflows/probe-test.yml",
        },
      ],
    }),
  },
  {
    id: 14,
    match: (ctx) => Boolean(ctx.familyParts?.suffix.endsWith(STACK_ERRORS_SUFFIX)) && ctx.stackFunctionNames.length > 0,
    build: (ctx) => {
      const prefixes = ctx.stackFunctionNames.map((name) => `/aws/lambda/${name}`);
      return {
        logGroupNamePrefixes: prefixes,
        xrayFilterExpression: "fault = true OR error = true",
        insightsQuery: genericInsightsQuery(prefixes),
      };
    },
  },
  {
    id: 15,
    match: (ctx) => ctx.familyParts?.kind === "app",
    build: (ctx) => {
      const prefixes = [`/aws/lambda/${ctx.deployment}-app-`];
      return {
        logGroupNamePrefixes: prefixes,
        xrayFilterExpression: "fault = true OR error = true",
        insightsQuery: genericInsightsQuery(prefixes),
        noEvidenceReason: ctx.stackWidened
          ? "The stack alarm's functions could not be resolved; widened to the deployment's Lambda log group prefix."
          : null,
      };
    },
  },
  {
    id: 16,
    match: () => true,
    build: (ctx) => {
      const prefixes = [`/aws/lambda/${ctx.env}-env-`];
      return {
        logGroupNamePrefixes: prefixes,
        xrayFilterExpression: "fault = true OR error = true",
        insightsQuery: genericInsightsQuery(prefixes),
        noEvidenceReason: ctx.stackWidened
          ? "The stack alarm's functions could not be resolved; widened to the environment's Lambda log group prefix."
          : null,
      };
    },
  },
];

export function resolveAlarmEvidence({
  alarmName,
  familyKey,
  env,
  deployment,
  namespace,
  metricName,
  dimensions,
  stackFunctionNames,
  triggeringFunctionNames,
}) {
  const familyParts = parseFamilyParts(familyKey);
  const rawStackNames = Array.isArray(stackFunctionNames) ? stackFunctionNames : [];
  const rawTriggeringNames = Array.isArray(triggeringFunctionNames) ? triggeringFunctionNames : [];
  const stackWidened = Boolean(familyParts?.suffix.endsWith(STACK_ERRORS_SUFFIX)) && rawStackNames.length === 0;

  // The functions that logged the errors come first, so rule 14's log group prefixes and
  // Insights query name them first and never repeat a log group.
  const triggeringNamesPresent = [...new Set(rawTriggeringNames.filter((name) => rawStackNames.includes(name)))];
  const orderedStackNames = [...new Set([...triggeringNamesPresent, ...rawStackNames])];

  const ctx = {
    alarmName,
    familyKey,
    familyParts,
    env,
    deployment,
    namespace: namespace || null,
    metricName: metricName || null,
    dimensions: dimensions || {},
    stackFunctionNames: orderedStackNames,
    triggeringFunctionNames: triggeringNamesPresent,
    stackWidened,
  };

  const rule = EVIDENCE_RULES.find((candidate) => candidate.match(ctx));
  const built = rule.build(ctx);

  const logGroupNamePrefixes = built.logGroupNamePrefixes || [];
  const triggeringLogGroupNamePrefixes = ctx.triggeringFunctionNames.map((name) => `/aws/lambda/${name}`);
  let noEvidenceReason;
  if (built.noEvidenceReason !== undefined) {
    noEvidenceReason = built.noEvidenceReason;
  } else if (logGroupNamePrefixes.length === 0) {
    noEvidenceReason = "No log group applies to this alarm.";
  } else {
    noEvidenceReason = null;
  }

  return {
    ruleId: rule.id,
    logGroupNamePrefixes,
    triggeringLogGroupNamePrefixes,
    tableNames: built.tableNames || [],
    xrayFilterExpression: built.xrayFilterExpression || null,
    insightsQuery: built.insightsQuery || null,
    noEvidenceReason,
    extraLinks: built.extraLinks || [],
  };
}
