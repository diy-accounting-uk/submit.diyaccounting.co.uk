/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.names;

import static org.junit.jupiter.api.Assertions.assertEquals;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import org.junit.jupiter.api.Test;

class EcrNamesTest {

    private static EcrNames ecr(String envName) {
        var props = new SubmitSharedNames.SubmitSharedNamesProps();
        props.hostedZoneName = "diyaccounting.co.uk";
        props.envName = envName;
        props.subDomainName = "submit";
        props.deploymentName = envName;
        props.regionName = "eu-west-2";
        props.awsAccount = "972912397388";
        props.lakeAccount = "240256170924";
        return new SubmitSharedNames(props).ecr;
    }

    @Test
    void eachRegionsRepositoryArnNamesThatRegionsRepository() {
        var ecr = ecr("prod");

        assertEquals("prod-env-ecr", ecr.ecrRepositoryName);
        assertEquals("arn:aws:ecr:eu-west-2:972912397388:repository/prod-env-ecr", ecr.ecrRepositoryArn);
        assertEquals("prod-env-ecr-us-east-1", ecr.ue1EcrRepositoryName);
        assertEquals("arn:aws:ecr:us-east-1:972912397388:repository/prod-env-ecr-us-east-1", ecr.ue1EcrRepositoryArn);
    }

    @Test
    void theUsEast1ArnEndsInTheEnvironmentsUsEast1Repository() {
        for (var envName : new String[] {"ci", "prod"}) {
            var ecr = ecr(envName);
            assertEquals(
                    "repository/%s-env-ecr-us-east-1".formatted(envName),
                    ecr.ue1EcrRepositoryArn.substring(ecr.ue1EcrRepositoryArn.indexOf("repository/")));
        }
    }
}
