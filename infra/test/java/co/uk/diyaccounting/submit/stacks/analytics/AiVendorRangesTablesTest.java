/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.stacks.analytics;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import software.amazon.awscdk.App;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.Stack;
import software.amazon.awscdk.StackProps;
import software.amazon.awscdk.assertions.Template;

class AiVendorRangesTablesTest {

    private static Template synthTemplate() {
        App app = new App();
        Stack stack = new Stack(
                app,
                "TestStack",
                StackProps.builder()
                        .env(Environment.builder()
                                .account("111111111111")
                                .region("eu-west-2")
                                .build())
                        .build());

        new AiVendorRangesTables(
                stack,
                AiVendorRangesTables.AiVendorRangesTablesProps.builder()
                        .idPrefix("docs-env")
                        .databaseName("docs_env_analytics")
                        .lakeBucketName("docs-env-analytics-lake-111111111111")
                        .build());

        return Template.fromStack(stack);
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> tableInput(Template template) {
        var table =
                template.findResources("AWS::Glue::Table").values().iterator().next();
        return (Map<String, Object>) ((Map<String, Object>) table.get("Properties")).get("TableInput");
    }

    @Test
    void createsOneUnpartitionedGzippedJsonTableNamedForTheView() {
        Template template = synthTemplate();

        template.resourceCountIs("AWS::Glue::Table", 1);
        var input = tableInput(template);
        assertEquals("ai_vendor_ranges", input.get("Name"));
        assertFalse(input.containsKey("PartitionKeys"), "reference data has no partition");
        @SuppressWarnings("unchecked")
        var parameters = (Map<String, String>) input.get("Parameters");
        assertEquals("json", parameters.get("classification"));
        assertEquals("gzip", parameters.get("compressionType"));
        assertFalse(parameters.containsKey("projection.enabled"), "reference data has no partition projection");
    }

    @Test
    void locationSitsUnderReferenceAndColumnsMatchWhatThePullJobWrites() {
        @SuppressWarnings("unchecked")
        var storage = (Map<String, Object>) tableInput(synthTemplate()).get("StorageDescriptor");
        assertEquals("s3://docs-env-analytics-lake-111111111111/reference/ai_vendor_ranges/", storage.get("Location"));

        @SuppressWarnings("unchecked")
        var columns = (List<Map<String, String>>) storage.get("Columns");
        assertEquals(
                List.of("agent:string", "cidr:string", "source:string", "fetched_at:string"),
                columns.stream().map(c -> c.get("Name") + ":" + c.get("Type")).toList());
    }
}
