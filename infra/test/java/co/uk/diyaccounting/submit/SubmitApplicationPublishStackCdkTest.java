/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit;

import static co.uk.diyaccounting.submit.SubmitApplicationCdkSupport.*;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junitpioneer.jupiter.SetEnvironmentVariable;
import software.amazon.awscdk.App;
import software.amazon.awscdk.AppProps;
import software.amazon.awscdk.assertions.Match;
import software.amazon.awscdk.assertions.Template;

@WithFilingFeeSettings
class SubmitApplicationPublishStackCdkTest extends SubmitApplicationCdkTestEnvironment {

    @Test
    void publishOntoAnExistingSetInvalidatesOneWildcardPath() throws IOException {
        Path cdkJsonPath = Path.of("cdk-application/cdk.json").toAbsolutePath();
        Map<String, Object> ctx = buildContextPropertyMapFromCdkJsonPath(cdkJsonPath);
        App app = new App(AppProps.builder().context(ctx).build());
        SubmitApplication.SubmitApplicationProps appProps = SubmitApplication.loadAppProps(app, "cdk-application/");

        var submitApplication = new SubmitApplication(app, appProps);
        Template.fromStack(submitApplication.publishStack)
                .hasResourceProperties(
                        "Custom::CDKBucketDeployment",
                        Match.objectLike(
                                Map.of("DistributionId", Match.anyValue(), "DistributionPaths", List.of("/*"))));
    }

    @Test
    @SetEnvironmentVariable(key = "PUBLISH_INVALIDATES_DISTRIBUTION", value = "false")
    void firstPublishOfANewSetInvalidatesNothing() throws IOException {
        Path cdkJsonPath = Path.of("cdk-application/cdk.json").toAbsolutePath();
        Map<String, Object> ctx = buildContextPropertyMapFromCdkJsonPath(cdkJsonPath);
        App app = new App(AppProps.builder().context(ctx).build());
        SubmitApplication.SubmitApplicationProps appProps = SubmitApplication.loadAppProps(app, "cdk-application/");

        var submitApplication = new SubmitApplication(app, appProps);
        Template.fromStack(submitApplication.publishStack)
                .allResourcesProperties(
                        "Custom::CDKBucketDeployment",
                        Match.objectLike(
                                Map.of("DistributionId", Match.absent(), "DistributionPaths", Match.absent())));
    }

    @Test
    void theListOfVideosAndTheDiyaGlFilingsAloneAreServedWithACacheTimeOfFiveMinutes() throws IOException {
        Path cdkJsonPath = Path.of("cdk-application/cdk.json").toAbsolutePath();
        Map<String, Object> ctx = buildContextPropertyMapFromCdkJsonPath(cdkJsonPath);
        App app = new App(AppProps.builder().context(ctx).build());
        SubmitApplication.SubmitApplicationProps appProps = SubmitApplication.loadAppProps(app, "cdk-application/");

        Template template = Template.fromStack(new SubmitApplication(app, appProps).publishStack);
        Map<String, Object> withCacheTime =
                Map.of("Properties", Map.of("SystemMetadata", Map.of("cache-control", "max-age=300")));
        var shortLived = template.findResources("Custom::CDKBucketDeployment", withCacheTime);
        assertEquals(1, shortLived.size());
        @SuppressWarnings("unchecked")
        var properties =
                (Map<String, Object>) shortLived.values().iterator().next().get("Properties");
        assertEquals(2, ((List<?>) properties.get("SourceObjectKeys")).size());
        // The web deployment invalidates the distribution, so it waits for them, and both use one Lambda.
        template.hasResource(
                "Custom::CDKBucketDeployment",
                Match.objectLike(Map.of(
                        "Properties",
                        Match.objectLike(Map.of("DistributionId", Match.anyValue())),
                        "DependsOn",
                        Match.arrayWith(List.of(Match.stringLikeRegexp(".*ShortLivedFilesToWebOriginDeployment.*"))))));
        assertEquals(
                1,
                template.findResources("AWS::Lambda::Function").values().stream()
                        .filter(function -> function.toString().contains("index.handler")
                                && function.toString().contains("python"))
                        .count());
    }

    @Test
    void theFilesOfTheSiteLeaveOutTheTwoFilesWithACacheTimeOfTheirOwn() throws IOException {
        Path cdkJsonPath = Path.of("cdk-application/cdk.json").toAbsolutePath();
        Map<String, Object> ctx = buildContextPropertyMapFromCdkJsonPath(cdkJsonPath);
        App app = new App(AppProps.builder().context(ctx).build());
        SubmitApplication.SubmitApplicationProps appProps = SubmitApplication.loadAppProps(app, "cdk-application/");
        new SubmitApplication(app, appProps);

        // Either file in the site's own files would go up again without its cache time.
        List<Path> siteAssets;
        List<Path> filingsAssets;
        try (var staged = Files.list(Path.of(app.getOutdir()))) {
            siteAssets = staged.filter(folder -> Files.exists(folder.resolve("videos.html")))
                    .toList();
        }
        try (var staged = Files.list(Path.of(app.getOutdir()))) {
            filingsAssets = staged.filter(folder -> Files.exists(folder.resolve("diya-gl-filings.json")))
                    .toList();
        }
        assertEquals(1, siteAssets.size());
        assertEquals(1, filingsAssets.size());
        assertEquals(
                Files.readString(Path.of("web/public/diya-gl-filings.json")),
                Files.readString(filingsAssets.get(0).resolve("diya-gl-filings.json")));
        assertTrue(Files.isDirectory(siteAssets.get(0).resolve("videos/posters")));
        assertFalse(Files.exists(siteAssets.get(0).resolve("videos/publish.json")));
        assertFalse(Files.exists(siteAssets.get(0).resolve("diya-gl-filings.json")));
    }
}
