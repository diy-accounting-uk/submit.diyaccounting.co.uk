/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.stacks;

import java.util.List;
import java.util.Map;
import software.amazon.awscdk.services.wafv2.CfnWebACL;

/** The web ACL's rate rules for requests to the hosted MCP server that carry no Authorization header. */
final class McpAnonymousRateRules {

    /**
     * Requests in five minutes from one address to the MCP paths with no Authorization header: the
     * tool list, the discovery documents and the OAuth facade before a token exists. Every Claude
     * user reaches these from the same address block, so the allowance equals the site-wide rule.
     */
    static final long REQUESTS_PER_FIVE_MINUTES = 2000L;

    /**
     * Tool calls in five minutes from one address to the MCP endpoint with no Authorization header.
     * Every user of one assistant calls from its vendor's address block, so this is one call a
     * second for all of them together.
     */
    static final long TOOL_CALLS_PER_FIVE_MINUTES = 300L;

    private McpAnonymousRateRules() {}

    /** Matches a request with no Authorization header, or with an empty one. */
    private static CfnWebACL.StatementProperty noAuthorizationHeaderStatement() {
        CfnWebACL.StatementProperty hasAuthorizationHeader = CfnWebACL.StatementProperty.builder()
                .sizeConstraintStatement(CfnWebACL.SizeConstraintStatementProperty.builder()
                        .fieldToMatch(CfnWebACL.FieldToMatchProperty.builder()
                                .singleHeader(Map.of("Name", "authorization"))
                                .build())
                        .comparisonOperator("GT")
                        .size(0)
                        .textTransformations(List.of(CfnWebACL.TextTransformationProperty.builder()
                                .priority(0)
                                .type("NONE")
                                .build()))
                        .build())
                .build();
        return CfnWebACL.StatementProperty.builder()
                .notStatement(CfnWebACL.NotStatementProperty.builder()
                        .statement(hasAuthorizationHeader)
                        .build())
                .build();
    }

    /**
     * Counts the requests to the MCP paths that carry no Authorization header, per address. The
     * bearer-keyed McpRateLimitRule cannot count a request without its key, and the per-IP
     * RateLimitRule leaves the MCP paths out, so without this rule the tool list, the discovery
     * documents and the OAuth facade answer an anonymous caller with no limit.
     */
    static CfnWebACL.RuleProperty everyRequest() {
        return CfnWebACL.RuleProperty.builder()
                .name("McpAnonymousRateLimitRule")
                .priority(10)
                .statement(CfnWebACL.StatementProperty.builder()
                        .rateBasedStatement(CfnWebACL.RateBasedStatementProperty.builder()
                                .limit(REQUESTS_PER_FIVE_MINUTES)
                                .evaluationWindowSec(300)
                                .aggregateKeyType("IP")
                                .scopeDownStatement(CfnWebACL.StatementProperty.builder()
                                        .andStatement(CfnWebACL.AndStatementProperty.builder()
                                                .statements(List.of(
                                                        EdgeStack.mcpRouteUriPrefixStatement(),
                                                        noAuthorizationHeaderStatement()))
                                                .build())
                                        .build())
                                .build())
                        .build())
                .action(CfnWebACL.RuleActionProperty.builder()
                        .block(CfnWebACL.BlockActionProperty.builder().build())
                        .build())
                .visibilityConfig(CfnWebACL.VisibilityConfigProperty.builder()
                        .cloudWatchMetricsEnabled(true)
                        .metricName("McpAnonymousRateLimitRule")
                        .sampledRequestsEnabled(true)
                        .build())
                .build();
    }

    /**
     * Matches a body that names the JSON-RPC method tools/call. JSON also lets a client write it as
     * tools\/call or with unicode escapes, so WAF decodes the body first. JS_DECODE_EXT is the
     * decoder that AWS documents for both forms; JS_DECODE names only the unicode one. WAF sees the
     * first 16 KB of a body here. A longer one matches whatever it holds, so padding before the
     * method hides no call: no anonymous message to the MCP endpoint is near that size.
     */
    private static CfnWebACL.StatementProperty toolCallBodyStatement() {
        return CfnWebACL.StatementProperty.builder()
                .byteMatchStatement(CfnWebACL.ByteMatchStatementProperty.builder()
                        .fieldToMatch(CfnWebACL.FieldToMatchProperty.builder()
                                .body(CfnWebACL.BodyProperty.builder()
                                        .oversizeHandling("MATCH")
                                        .build())
                                .build())
                        .positionalConstraint("CONTAINS")
                        .searchString("\"tools/call\"")
                        .textTransformations(List.of(CfnWebACL.TextTransformationProperty.builder()
                                .priority(0)
                                .type("JS_DECODE_EXT")
                                .build()))
                        .build())
                .build();
    }

    /**
     * Counts the tool calls to the MCP endpoint that carry no Authorization header, per address. A
     * tool call costs more to answer than the tool list and the sign-in, which keep the wider
     * allowance of McpAnonymousRateLimitRule.
     */
    static CfnWebACL.RuleProperty toolCalls() {
        return CfnWebACL.RuleProperty.builder()
                .name("McpAnonymousToolCallRateLimitRule")
                .priority(12)
                .statement(CfnWebACL.StatementProperty.builder()
                        .rateBasedStatement(CfnWebACL.RateBasedStatementProperty.builder()
                                .limit(TOOL_CALLS_PER_FIVE_MINUTES)
                                .evaluationWindowSec(300)
                                .aggregateKeyType("IP")
                                .scopeDownStatement(CfnWebACL.StatementProperty.builder()
                                        .andStatement(CfnWebACL.AndStatementProperty.builder()
                                                .statements(List.of(
                                                        EdgeStack.mcpEndpointUriStatement(),
                                                        noAuthorizationHeaderStatement(),
                                                        toolCallBodyStatement()))
                                                .build())
                                        .build())
                                .build())
                        .build())
                .action(CfnWebACL.RuleActionProperty.builder()
                        .block(CfnWebACL.BlockActionProperty.builder().build())
                        .build())
                .visibilityConfig(CfnWebACL.VisibilityConfigProperty.builder()
                        .cloudWatchMetricsEnabled(true)
                        .metricName("McpAnonymousToolCallRateLimitRule")
                        .sampledRequestsEnabled(true)
                        .build())
                .build();
    }
}
