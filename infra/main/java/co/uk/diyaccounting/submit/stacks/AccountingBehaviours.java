/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.stacks;

import java.nio.file.Paths;
import java.util.List;
import java.util.Map;
import software.amazon.awscdk.Duration;
import software.amazon.awscdk.interfaces.cloudfront.IResponseHeadersPolicyRef;
import software.amazon.awscdk.services.cloudfront.AllowedMethods;
import software.amazon.awscdk.services.cloudfront.BehaviorOptions;
import software.amazon.awscdk.services.cloudfront.CacheCookieBehavior;
import software.amazon.awscdk.services.cloudfront.CacheHeaderBehavior;
import software.amazon.awscdk.services.cloudfront.CachePolicy;
import software.amazon.awscdk.services.cloudfront.CacheQueryStringBehavior;
import software.amazon.awscdk.services.cloudfront.FileCodeOptions;
import software.amazon.awscdk.services.cloudfront.Function;
import software.amazon.awscdk.services.cloudfront.FunctionAssociation;
import software.amazon.awscdk.services.cloudfront.FunctionCode;
import software.amazon.awscdk.services.cloudfront.FunctionEventType;
import software.amazon.awscdk.services.cloudfront.FunctionRuntime;
import software.amazon.awscdk.services.cloudfront.OriginProtocolPolicy;
import software.amazon.awscdk.services.cloudfront.OriginRequestPolicy;
import software.amazon.awscdk.services.cloudfront.ViewerProtocolPolicy;
import software.amazon.awscdk.services.cloudfront.origins.HttpOrigin;
import software.constructs.Construct;

/**
 * The CloudFront behaviours under /accounting/. The Accounting page is Submit's own, and every
 * other path is the DIYA-GL site's.
 */
final class AccountingBehaviours {

    private AccountingBehaviours() {}

    /**
     * Adds the four behaviours in the order that CloudFront must match them. The caller adds them
     * before *.md, which would take a Markdown file of the DIYA-GL site. The Accounting page takes the
     * web behaviour and its Markdown copy the site's *.md behaviour, and the DIYA-GL site's paths take
     * the web behaviour's response headers policy.
     */
    static void addTo(
            Map<String, BehaviorOptions> orderedBehaviors,
            Construct scope,
            EdgeStack.EdgeStackProps props,
            BehaviorOptions webBehavior,
            Map<String, BehaviorOptions> siteBehaviors) {
        orderedBehaviors.put("/accounting/", webBehavior);
        orderedBehaviors.put("/accounting/index.html", webBehavior);
        orderedBehaviors.put("/accounting/index.html.md", siteBehaviors.get("*.md"));
        orderedBehaviors.put(
                "/accounting/*",
                diyaGlSiteBehavior(
                        props.envName(),
                        prefixFunction(scope, props.resourceNamePrefix(), props.edgeFunctionAssetPath()),
                        cachePolicy(scope, props.resourceNamePrefix()),
                        webBehavior.getResponseHeadersPolicy()));
    }

    // The DIYA-GL site is another CloudFront distribution, which answers only its own host name, so
    // the origin request policy must not forward the viewer's Host.
    private static BehaviorOptions diyaGlSiteBehavior(
            String envName,
            Function prefixFunction,
            CachePolicy cachePolicy,
            IResponseHeadersPolicyRef responseHeadersPolicy) {
        return BehaviorOptions.builder()
                .origin(HttpOrigin.Builder.create("prod".equals(envName) ? "diya-gl.co.uk" : "ci.diya-gl.co.uk")
                        .protocolPolicy(OriginProtocolPolicy.HTTPS_ONLY)
                        .build())
                .allowedMethods(AllowedMethods.ALLOW_GET_HEAD_OPTIONS)
                .cachePolicy(cachePolicy)
                .originRequestPolicy(OriginRequestPolicy.CORS_S3_ORIGIN)
                .viewerProtocolPolicy(ViewerProtocolPolicy.REDIRECT_TO_HTTPS)
                .responseHeadersPolicy(responseHeadersPolicy)
                .functionAssociations(List.of(FunctionAssociation.builder()
                        .function(prefixFunction)
                        .eventType(FunctionEventType.VIEWER_REQUEST)
                        .build()))
                .compress(true)
                .build();
    }

    // The DIYA-GL site keeps its pages at its root, so this function takes /accounting off the path.
    private static Function prefixFunction(Construct scope, String resourceNamePrefix, String edgeFunctionAssetPath) {
        return Function.Builder.create(scope, resourceNamePrefix + "-AccountingPrefix")
                .functionName(resourceNamePrefix + "-accounting-prefix")
                .comment("Removes /accounting from the path before the DIYA-GL origin")
                .runtime(FunctionRuntime.JS_2_0)
                .code(FunctionCode.fromFile(FileCodeOptions.builder()
                        .filePath(Paths.get(edgeFunctionAssetPath, "accountingPrefix.js")
                                .toAbsolutePath()
                                .normalize()
                                .toString())
                        .build()))
                .autoPublish(true)
                .build();
    }

    // The DIYA-GL site compresses only for a request that carries Accept-Encoding, and CloudFront
    // forwards that header when the cache policy has gzip or Brotli on, which needs a TTL above 0.
    // One second keeps a new release of that site visible at once. The site is static, and no
    // cookie, header or query string of the viewer is in the key or reaches it from this policy.
    private static CachePolicy cachePolicy(Construct scope, String resourceNamePrefix) {
        return CachePolicy.Builder.create(scope, resourceNamePrefix + "-AccountingCP")
                .cachePolicyName(resourceNamePrefix + "-accounting-cp")
                .comment("Forwards Accept-Encoding to the DIYA-GL site and keeps an answer for at most a second")
                .minTtl(Duration.seconds(0))
                .defaultTtl(Duration.seconds(0))
                .maxTtl(Duration.seconds(1))
                .queryStringBehavior(CacheQueryStringBehavior.none())
                .headerBehavior(CacheHeaderBehavior.none())
                .cookieBehavior(CacheCookieBehavior.none())
                .enableAcceptEncodingGzip(true)
                .enableAcceptEncodingBrotli(true)
                .build();
    }
}
