/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.names;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import org.junit.jupiter.api.Test;
import org.junitpioneer.jupiter.ClearEnvironmentVariable;
import org.junitpioneer.jupiter.SetEnvironmentVariable;

class AnalyticsNamesTest {

    private static SubmitSharedNames names(String envName, String awsAccount, String lakeAccount) {
        var props = new SubmitSharedNames.SubmitSharedNamesProps();
        props.hostedZoneName = "diyaccounting.co.uk";
        props.envName = envName;
        props.subDomainName = "submit";
        props.deploymentName = envName;
        props.regionName = "eu-west-2";
        props.awsAccount = awsAccount;
        props.lakeAccount = lakeAccount;
        return new SubmitSharedNames(props);
    }

    @Test
    void theLakeAndResultsBucketsAreNamedForTheLakeAccount() {
        var analytics = names("prod", "972912397388", "240256170924").analytics;

        assertEquals("prod-env-analytics-lake-240256170924", analytics.analyticsLakeBucketName);
        assertEquals("prod-env-analytics-results-240256170924", analytics.analyticsResultsBucketName);
    }

    @Test
    void theRetiredLakeBucketKeepsThePrimaryAccountsName() {
        var analytics = names("prod", "972912397388", "240256170924").analytics;

        assertEquals("prod-env-analytics-lake-972912397388", analytics.retiredLakeBucketName);
    }

    @Test
    void whenTheLakeAccountIsThePrimaryAccountTheLakeBucketIsTheRetiredBucket() {
        var analytics = names("ci", "367191799875", "367191799875").analytics;

        assertEquals("ci-env-analytics-lake-367191799875", analytics.analyticsLakeBucketName);
        assertEquals(analytics.retiredLakeBucketName, analytics.analyticsLakeBucketName);
    }

    @Test
    void theDeliveryDestinationIsNamedForTheEnvironment() {
        assertEquals(
                "prod-env-cf-access-logs-dest",
                names("prod", "972912397388", "240256170924").analytics.cfAccessLogsDeliveryDestinationName);
    }

    @Test
    @SetEnvironmentVariable(key = "LAKE_ACCOUNT_ID", value = " 240256170924 ")
    void theLakeAccountIsReadFromTheEnvironment() {
        assertEquals("240256170924", SubmitSharedNames.lakeAccountFromEnvironment());
    }

    @Test
    @ClearEnvironmentVariable(key = "LAKE_ACCOUNT_ID")
    void withoutTheLakeAccountTheAppRefusesToNameTheLake() {
        var refused = assertThrows(IllegalStateException.class, SubmitSharedNames::lakeAccountFromEnvironment);
        assertTrue(refused.getMessage().contains("LAKE_ACCOUNT_ID"));
    }

    @Test
    @SetEnvironmentVariable(key = "LAKE_ACCOUNT_ID", value = " ")
    void aBlankLakeAccountIsRefused() {
        assertThrows(IllegalStateException.class, SubmitSharedNames::lakeAccountFromEnvironment);
    }
}
