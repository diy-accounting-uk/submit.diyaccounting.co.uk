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
 * A Glue table over the spreadsheets site's package downloads that {@code spreadsheetsDownloadsPull.js}
 * writes nightly to {@code curated/spreadsheets/spreadsheets_zip_downloads/dt=YYYY-MM-DD/}:
 * {@code spreadsheets_zip_downloads}, one row per UTC day, file name, caller class and referrer
 * class with its download count.
 *
 * <p>Same shape as {@link AdsCostTables}: gzipped NDJSON, one {@code dt} partition-projection
 * column. The caller owns the Glue database and must add a dependency from the table field onto
 * it.
 */
public class SpreadsheetsDownloadsTables {

    private static final String CURATED_SPREADSHEETS_PREFIX = "curated/spreadsheets/";
    private static final String DOWNLOADS_TABLE_NAME = "spreadsheets_zip_downloads";

    public final CfnTable downloadsTable;

    @Value.Immutable
    public interface SpreadsheetsDownloadsTablesProps {

        /** Construct id prefix, unique within the parent scope, e.g. {@code envResourceNamePrefix}. */
        String idPrefix();

        /** The Glue database this table belongs to. */
        String databaseName();

        /** The analytics lake bucket name, used to build the table's S3 location. */
        String lakeBucketName();

        static ImmutableSpreadsheetsDownloadsTablesProps.Builder builder() {
            return ImmutableSpreadsheetsDownloadsTablesProps.builder();
        }
    }

    public SpreadsheetsDownloadsTables(final Construct scope, final SpreadsheetsDownloadsTablesProps props) {
        var catalogId = Stack.of(scope).getAccount();
        var location =
                "s3://%s/%s%s/".formatted(props.lakeBucketName(), CURATED_SPREADSHEETS_PREFIX, DOWNLOADS_TABLE_NAME);

        var parameters = new LinkedHashMap<String, String>();
        parameters.put("classification", "json");
        parameters.put("compressionType", "gzip");
        parameters.put("has_encrypted_data", "false");
        parameters.put("projection.enabled", "true");
        parameters.put("projection.dt.type", "date");
        parameters.put("projection.dt.format", "yyyy-MM-dd");
        parameters.put("projection.dt.range", "2025-01-01,NOW");
        parameters.put("projection.dt.interval", "1");
        parameters.put("projection.dt.interval.unit", "DAYS");
        parameters.put("storage.location.template", location + "dt=${dt}/");

        this.downloadsTable = CfnTable.Builder.create(scope, props.idPrefix() + "-SpreadsheetsZipDownloads-Table")
                .catalogId(catalogId)
                .databaseName(props.databaseName())
                .tableInput(CfnTable.TableInputProperty.builder()
                        .name(DOWNLOADS_TABLE_NAME)
                        .description(
                                "Spreadsheet package downloads by UTC day, file name, caller class and referrer class, one JSON object per line")
                        .tableType("EXTERNAL_TABLE")
                        .parameters(parameters)
                        .partitionKeys(List.of(CfnTable.ColumnProperty.builder()
                                .name("dt")
                                .type("date")
                                .build()))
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
                                        column("day", "string"),
                                        column("file_name", "string"),
                                        column("caller_class", "string"),
                                        column("referrer_class", "string"),
                                        column("downloads", "bigint")))
                                .build())
                        .build())
                .build();
    }

    private static CfnTable.ColumnProperty column(String name, String type) {
        return CfnTable.ColumnProperty.builder().name(name).type(type).build();
    }
}
