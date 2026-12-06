/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junitpioneer.jupiter.ClearEnvironmentVariable;
import org.junitpioneer.jupiter.SetEnvironmentVariable;
import software.amazon.awscdk.App;
import software.amazon.awscdk.assertions.Match;
import software.amazon.awscdk.assertions.Template;

@SetEnvironmentVariable.SetEnvironmentVariables({
    @SetEnvironmentVariable(key = "CDK_DEFAULT_ACCOUNT", value = "240256170924"),
    @SetEnvironmentVariable(key = "CDK_DEFAULT_REGION", value = "eu-west-2"),
    @SetEnvironmentVariable(key = "ENVIRONMENT_NAME", value = "prod"),
    @SetEnvironmentVariable(key = "LAKE_ACCOUNT_ID", value = "240256170924"),
    @SetEnvironmentVariable(key = "PRIMARY_ACCOUNT_ID", value = "972912397388"),
})
class SubmitLakeTest {

    @Test
    void buildsTheLakeStackInEuWest2AndTheLogsStackInUsEast1OfTheLakeAccount() {
        App app = new App();
        var lake = new SubmitLake(app);
        app.synth();

        assertEquals("prod-env-LakeStack", lake.lakeStack.getStackName());
        assertEquals("240256170924", lake.lakeStack.getAccount());
        assertEquals("eu-west-2", lake.lakeStack.getRegion());
        assertEquals("prod-env-LakeLogsStack", lake.lakeLogsStack.getStackName());
        assertEquals("240256170924", lake.lakeLogsStack.getAccount());
        assertEquals("us-east-1", lake.lakeLogsStack.getRegion());
    }

    @Test
    void namesTheBucketsForTheLakeAccountAndAdmitsThePrimaryAccount() {
        App app = new App();
        var lake = new SubmitLake(app);

        Template template = Template.fromStack(lake.lakeStack);
        template.hasResourceProperties("AWS::S3::Bucket", Map.of("BucketName", "prod-env-analytics-lake-240256170924"));
        template.hasResourceProperties(
                "AWS::S3::Bucket", Map.of("BucketName", "prod-env-analytics-results-240256170924"));
        template.hasResourceProperties(
                "AWS::S3::BucketPolicy",
                Match.objectLike(Map.of(
                        "PolicyDocument",
                        Match.objectLike(Map.of(
                                "Statement",
                                Match.arrayWith(List.of(Match.objectLike(Map.of(
                                        "Sid",
                                        "AllowPrimaryAccount",
                                        "Principal",
                                        Map.of(
                                                "AWS",
                                                Map.of(
                                                        "Fn::Join",
                                                        List.of(
                                                                "",
                                                                List.of(
                                                                        "arn:",
                                                                        Map.of("Ref", "AWS::Partition"),
                                                                        ":iam::972912397388:root")))))))))))));
    }

    @Test
    void theDeliveryDestinationTakesTheNameTheEdgeStackNames() {
        App app = new App();
        var lake = new SubmitLake(app);

        Template.fromStack(lake.lakeLogsStack)
                .hasResourceProperties(
                        "AWS::Logs::DeliveryDestination",
                        Map.of(
                                "Name",
                                "prod-env-cf-access-logs-dest",
                                "DestinationResourceArn",
                                "arn:aws:s3:::prod-env-analytics-lake-240256170924/raw/cloudfront"));
    }

    @Test
    void appliesTheStandardCostAllocationTags() {
        App app = new App();
        var lake = new SubmitLake(app);

        Template.fromStack(lake.lakeStack)
                .hasResourceProperties(
                        "AWS::S3::Bucket",
                        Match.objectLike(Map.of(
                                "Tags",
                                Match.arrayWith(List.of(
                                        Match.objectLike(Map.of("Key", "DeploymentName", "Value", "lake")),
                                        Match.objectLike(Map.of("Key", "Environment", "Value", "prod")))))));
    }

    @Test
    @SetEnvironmentVariable(key = "CDK_DEFAULT_ACCOUNT", value = "972912397388")
    void refusesToDeployTheLakeIntoAnAccountOtherThanTheLakeAccount() {
        var refused = assertThrows(IllegalStateException.class, () -> new SubmitLake(new App()));
        assertTrue(refused.getMessage().contains("LAKE_ACCOUNT_ID"));
    }

    @Test
    @SetEnvironmentVariable(key = "PRIMARY_ACCOUNT_ID", value = "240256170924")
    void refusesToBuildWhenTheLakeSharesThePrimaryAccount() {
        var refused = assertThrows(IllegalStateException.class, () -> new SubmitLake(new App()));
        assertTrue(refused.getMessage().contains("AnalyticsStack builds the buckets"));
    }

    @Test
    @ClearEnvironmentVariable(key = "PRIMARY_ACCOUNT_ID")
    void refusesToBuildWithoutThePrimaryAccount() {
        var refused = assertThrows(IllegalStateException.class, () -> new SubmitLake(new App()));
        assertTrue(refused.getMessage().contains("PRIMARY_ACCOUNT_ID"));
    }

    @Test
    @ClearEnvironmentVariable(key = "LAKE_ACCOUNT_ID")
    void refusesToBuildWithoutTheLakeAccount() {
        var refused = assertThrows(IllegalStateException.class, () -> new SubmitLake(new App()));
        assertTrue(refused.getMessage().contains("LAKE_ACCOUNT_ID"));
    }
}
