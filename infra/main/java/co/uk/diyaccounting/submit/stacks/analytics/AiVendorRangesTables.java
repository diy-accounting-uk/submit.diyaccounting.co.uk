/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.stacks.analytics;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.immutables.value.Value;
import software.amazon.awscdk.Stack;
import software.amazon.awscdk.services.glue.CfnTable;
import software.constructs.Construct;

/**
 * A Glue table over the AI vendors' published address ranges that {@code aiVendorRangesPull.js}
 * writes each day as one object under {@code reference/ai_vendor_ranges/}: {@code
 * ai_vendor_ranges}, one row per agent and range. Reference data, not a daily series, so the
 * table has no partition. Before the first run the prefix is empty and the table answers no rows.
 *
 * <p>The caller owns the Glue database and must add a dependency from the table field onto it.
 */
public class AiVendorRangesTables {

    private static final String REFERENCE_PREFIX = "reference/";
    public static final String RANGES_TABLE_NAME = "ai_vendor_ranges";

    public final CfnTable rangesTable;

    @Value.Immutable
    public interface AiVendorRangesTablesProps {

        /** Construct id prefix, unique within the parent scope, e.g. {@code envResourceNamePrefix}. */
        String idPrefix();

        /** The Glue database this table belongs to. */
        String databaseName();

        /** The analytics lake bucket name, used to build the table's S3 location. */
        String lakeBucketName();

        static ImmutableAiVendorRangesTablesProps.Builder builder() {
            return ImmutableAiVendorRangesTablesProps.builder();
        }
    }

    public AiVendorRangesTables(final Construct scope, final AiVendorRangesTablesProps props) {
        var catalogId = Stack.of(scope).getAccount();
        var location = "s3://%s/%s%s/".formatted(props.lakeBucketName(), REFERENCE_PREFIX, RANGES_TABLE_NAME);

        var parameters = new LinkedHashMap<String, String>();
        parameters.put("classification", "json");
        parameters.put("compressionType", "gzip");
        parameters.put("has_encrypted_data", "false");

        this.rangesTable = CfnTable.Builder.create(scope, props.idPrefix() + "-AiVendorRanges-Table")
                .catalogId(catalogId)
                .databaseName(props.databaseName())
                .tableInput(CfnTable.TableInputProperty.builder()
                        .name(RANGES_TABLE_NAME)
                        .description(
                                "The address ranges each AI vendor publishes for its agents, one JSON object per line: agent, cidr, source, fetched_at")
                        .tableType("EXTERNAL_TABLE")
                        .parameters(parameters)
                        .storageDescriptor(CfnTable.StorageDescriptorProperty.builder()
                                .location(location)
                                .inputFormat("org.apache.hadoop.mapred.TextInputFormat")
                                .outputFormat("org.apache.hadoop.hive.ql.io.HiveIgnoreKeyTextOutputFormat")
                                .compressed(true)
                                .serdeInfo(CfnTable.SerdeInfoProperty.builder()
                                        .serializationLibrary("org.openx.data.jsonserde.JsonSerDe")
                                        .parameters(Map.of("ignore.malformed.json", "true"))
                                        .build())
                                .columns(List.of(
                                        column("agent", "string"),
                                        column("cidr", "string"),
                                        column("source", "string"),
                                        column("fetched_at", "string")))
                                .build())
                        .build())
                .build();
    }

    private static CfnTable.ColumnProperty column(String name, String type) {
        return CfnTable.ColumnProperty.builder().name(name).type(type).build();
    }
}
