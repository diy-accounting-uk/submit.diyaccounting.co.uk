/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.utils;

import java.util.List;
import java.util.stream.Stream;
import software.amazon.awscdk.services.iam.Effect;
import software.amazon.awscdk.services.iam.PolicyStatement;
import software.amazon.awscdk.services.lambda.IFunction;

/**
 * Lets an alarm handler read which functions behind a stack's error alarm logged the errors
 * (app/lib/alarmBreakdown.js): the metric filters that feed the alarm's metric name the log
 * groups, a Logs Insights query over those groups for the alarm's window reads the error lines,
 * and the alarm metric's Sum for the window says how many lines the query should find.
 */
public final class AlarmBreakdownAccess {

    private static final String EDGE_REGION = "us-east-1";

    private AlarmBreakdownAccess() {}

    public static void grant(IFunction function, String region, String account, String envName) {
        // DescribeMetricFilters is called with a metric name and no log group, and GetQueryResults
        // and StopQuery take a query id, so none of the three can be scoped to a log group ARN.
        function.addToRolePolicy(PolicyStatement.Builder.create()
                .sid("ReadAlarmMetricFiltersAndQueryResults")
                .effect(Effect.ALLOW)
                .actions(List.of("logs:DescribeMetricFilters", "logs:GetQueryResults", "logs:StopQuery"))
                .resources(List.of("*"))
                .build());
        // The breakdown reads the alarm window's error count, the Sum of the alarm's metric, and
        // queries again until the logs hold that many lines. GetMetricData takes no resource ARN.
        function.addToRolePolicy(PolicyStatement.Builder.create()
                .sid("ReadAlarmWindowErrorCount")
                .effect(Effect.ALLOW)
                .actions(List.of("cloudwatch:GetMetricData"))
                .resources(List.of("*"))
                .build());
        // EdgeStack's functions log in us-east-1 and its alarm events are forwarded to this region
        // with their own region kept, so the query reads that region's log groups too.
        List<String> queryRegions = region.equals(EDGE_REGION) ? List.of(region) : List.of(region, EDGE_REGION);
        function.addToRolePolicy(PolicyStatement.Builder.create()
                .sid("QueryEnvironmentLambdaLogs")
                .effect(Effect.ALLOW)
                .actions(List.of("logs:StartQuery"))
                .resources(queryRegions.stream()
                        .flatMap(queryRegion -> Stream.of(
                                "arn:aws:logs:%s:%s:log-group:/aws/lambda/%s-*"
                                        .formatted(queryRegion, account, envName),
                                "arn:aws:logs:%s:%s:log-group:/aws/lambda/%s-*:*"
                                        .formatted(queryRegion, account, envName)))
                        .toList())
                .build());
    }
}
