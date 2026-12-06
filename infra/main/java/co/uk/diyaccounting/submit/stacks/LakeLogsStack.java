/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.stacks;

import static co.uk.diyaccounting.submit.utils.Kind.infof;
import static co.uk.diyaccounting.submit.utils.KindCdk.cfnOutput;

import java.util.List;
import java.util.Map;
import org.immutables.value.Value;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.Stack;
import software.amazon.awscdk.StackProps;
import software.amazon.awscdk.services.logs.CfnDeliveryDestination;
import software.constructs.Construct;

/**
 * The CloudWatch Logs delivery destination for CloudFront access logs, in the lake account's
 * us-east-1, where CloudFront's delivery sources live.
 *
 * <p>Each deployment's EdgeStack in the primary account creates its delivery source and a delivery
 * to this destination. The destination policy lets the primary account create those deliveries;
 * the lake bucket policy in {@link LakeStack} lets the delivery service write the objects.
 */
public class LakeLogsStack extends Stack {

    public final CfnDeliveryDestination cfAccessLogsDestination;

    @Value.Immutable
    public interface LakeLogsStackProps extends StackProps {

        @Override
        Environment getEnv();

        @Override
        @Value.Default
        default Boolean getCrossRegionReferences() {
            return false;
        }

        /** {@code sharedNames.envResourceNamePrefix}, e.g. {@code prod-env}. Used for logical ids. */
        String resourceNamePrefix();

        /** {@code sharedNames.analytics.analyticsLakeBucketName}. */
        String lakeBucketName();

        /** {@code sharedNames.analytics.cfAccessLogsDeliveryDestinationName}. */
        String deliveryDestinationName();

        /** The account whose CloudFront distributions deliver their logs here. */
        String primaryAccount();

        static ImmutableLakeLogsStackProps.Builder builder() {
            return ImmutableLakeLogsStackProps.builder();
        }
    }

    public LakeLogsStack(final Construct scope, final String id, final LakeLogsStackProps props) {
        super(scope, id, props);

        var destinationName = props.deliveryDestinationName();
        var destinationArn =
                "arn:aws:logs:%s:%s:delivery-destination:%s".formatted(getRegion(), getAccount(), destinationName);

        Map<String, Object> policy = Map.of(
                "Version",
                "2012-10-17",
                "Statement",
                List.of(Map.of(
                        "Sid",
                        "AllowPrimaryAccountToCreateDeliveries",
                        "Effect",
                        "Allow",
                        "Principal",
                        Map.of("AWS", "arn:aws:iam::%s:root".formatted(props.primaryAccount())),
                        "Action",
                        "logs:CreateDelivery",
                        "Resource",
                        destinationArn)));

        this.cfAccessLogsDestination = CfnDeliveryDestination.Builder.create(
                        this, props.resourceNamePrefix() + "-CfAccessLogsDestination")
                .name(destinationName)
                .deliveryDestinationType("S3")
                // A bare bucket ARN makes the service prepend AWSLogs/<account>/CloudFront/ to every
                // key; the prefix on the ARN keeps the objects under the lake's own path.
                .destinationResourceArn(
                        "arn:aws:s3:::%s/%s".formatted(props.lakeBucketName(), LakeStack.CLOUDFRONT_LOGS_PATH))
                .outputFormat("parquet")
                .deliveryDestinationPolicy(CfnDeliveryDestination.DestinationPolicyProperty.builder()
                        .deliveryDestinationName(destinationName)
                        .deliveryDestinationPolicy(policy)
                        .build())
                .build();

        cfnOutput(this, "CfAccessLogsDeliveryDestinationArn", this.cfAccessLogsDestination.getAttrArn());

        infof("LakeLogsStack %s created successfully for %s", this.getNode().getId(), props.resourceNamePrefix());
    }
}
