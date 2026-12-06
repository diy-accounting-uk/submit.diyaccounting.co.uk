/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.stacks;

import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import software.amazon.awscdk.App;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.assertions.Template;

class LakeLogsStackTest {

    private static Template synth() {
        App app = new App();
        var stack = new LakeLogsStack(
                app,
                "TestLakeLogsStack",
                LakeLogsStack.LakeLogsStackProps.builder()
                        .env(Environment.builder()
                                .account("240256170924")
                                .region("us-east-1")
                                .build())
                        .resourceNamePrefix("prod-env")
                        .lakeBucketName("prod-env-analytics-lake-240256170924")
                        .deliveryDestinationName("prod-env-cf-access-logs-dest")
                        .primaryAccount("972912397388")
                        .build());
        return Template.fromStack(stack);
    }

    @Test
    void oneParquetDestinationWritesUnderTheLakesCloudFrontPath() {
        var template = synth();
        template.resourceCountIs("AWS::Logs::DeliveryDestination", 1);
        template.hasResourceProperties(
                "AWS::Logs::DeliveryDestination",
                Map.of(
                        "Name", "prod-env-cf-access-logs-dest",
                        "DeliveryDestinationType", "S3",
                        "OutputFormat", "parquet",
                        "DestinationResourceArn", "arn:aws:s3:::prod-env-analytics-lake-240256170924/raw/cloudfront"));
    }

    @Test
    void theDestinationPolicyLetsThePrimaryAccountCreateDeliveries() {
        synth().hasResourceProperties(
                        "AWS::Logs::DeliveryDestination",
                        Map.of(
                                "DeliveryDestinationPolicy",
                                Map.of(
                                        "DeliveryDestinationName",
                                        "prod-env-cf-access-logs-dest",
                                        "DeliveryDestinationPolicy",
                                        Map.of(
                                                "Version",
                                                "2012-10-17",
                                                "Statement",
                                                List.of(Map.of(
                                                        "Sid",
                                                        "AllowPrimaryAccountToCreateDeliveries",
                                                        "Effect",
                                                        "Allow",
                                                        "Principal",
                                                        Map.of("AWS", "arn:aws:iam::972912397388:root"),
                                                        "Action",
                                                        "logs:CreateDelivery",
                                                        "Resource",
                                                        "arn:aws:logs:us-east-1:240256170924:delivery-destination:"
                                                                + "prod-env-cf-access-logs-dest"))))));
    }
}
