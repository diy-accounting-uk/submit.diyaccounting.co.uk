/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.stacks;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import co.uk.diyaccounting.submit.SubmitSharedNames;
import co.uk.diyaccounting.submit.constructs.AbstractApiLambdaProps;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import software.amazon.awscdk.App;
import software.amazon.awscdk.CfnElement;
import software.amazon.awscdk.Environment;
import software.amazon.awscdk.assertions.Match;
import software.amazon.awscdk.assertions.Template;

class DiyaGlStackTest {

    private static final String DIYA_GL_BUCKET_NAME = "docs-env-diya-gl-111111111111";
    private static final String BOOKS_ALLOWED_ORIGINS =
            "https://ci-spreadsheets.diyaccounting.co.uk,http://localhost:3000";

    private static DiyaGlStack synthDiyaGlStack() {
        return synthDiyaGlStack(true);
    }

    private static DiyaGlStack synthDiyaGlStack(boolean residentTierEnabled) {
        App app = new App();
        SubmitSharedNames sharedNames = SubmitSharedNames.forDocs();

        return new DiyaGlStack(
                app,
                "TestDiyaGlStack",
                DiyaGlStack.DiyaGlStackProps.builder()
                        .env(Environment.builder()
                                .account("111111111111")
                                .region("eu-west-2")
                                .build())
                        .crossRegionReferences(false)
                        .envName("docs")
                        .deploymentName("docs")
                        .resourceNamePrefix(sharedNames.appResourceNamePrefix)
                        .cloudTrailEnabled("false")
                        .sharedNames(sharedNames)
                        .baseImageTag("latest")
                        .diyaGlBucketName(DIYA_GL_BUCKET_NAME)
                        .booksAllowedOrigins(BOOKS_ALLOWED_ORIGINS)
                        .residentTierEnabled(residentTierEnabled)
                        .build());
    }

    @Test
    void stackWiresEachApiLambda() {
        DiyaGlStack stack = synthDiyaGlStack();
        Template template = Template.fromStack(stack);

        String documentsLambda = stack.getLogicalId(
                (CfnElement) stack.diyaGlDocumentsLambda.getNode().getDefaultChild());
        assertTrue(template.findResources("AWS::Lambda::Function").containsKey(documentsLambda));
        for (String functionName : List.of(
                stack.diyaGlListGetLambdaProps.ingestFunctionName(),
                stack.diyaGlVersionGetLambdaProps.ingestFunctionName(),
                stack.diyaGlPutLambdaProps.ingestFunctionName(),
                stack.diyaGlDeleteLambdaProps.ingestFunctionName(),
                stack.diyaGlDownloadGetLambdaProps.ingestFunctionName(),
                stack.diyaGlLinkPostLambdaProps.ingestFunctionName(),
                stack.diyaGlBookLinkGetLambdaProps.ingestFunctionName(),
                stack.practiceClientBookMovePostLambdaProps.ingestFunctionName())) {
            template.hasResourceProperties(
                    "AWS::Lambda::Function", Match.objectLike(Map.of("FunctionName", functionName)));
        }
    }

    @Test
    void everyFunctionGetsTheBucketNameAllowedOriginsAndEnvironmentName() {
        DiyaGlStack stack = synthDiyaGlStack();
        Template template = Template.fromStack(stack);

        for (String functionName : List.of(
                stack.diyaGlListGetLambdaProps.ingestFunctionName(),
                stack.diyaGlVersionGetLambdaProps.ingestFunctionName(),
                stack.diyaGlPutLambdaProps.ingestFunctionName(),
                stack.diyaGlDeleteLambdaProps.ingestFunctionName())) {
            template.hasResourceProperties(
                    "AWS::Lambda::Function",
                    Match.objectLike(Map.of(
                            "FunctionName",
                            functionName,
                            "Environment",
                            Match.objectLike(Map.of(
                                    "Variables",
                                    Match.objectLike(Map.of(
                                            "DIYA_GL_BUCKET_NAME", DIYA_GL_BUCKET_NAME,
                                            "ENVIRONMENT_NAME", "docs",
                                            "DIYA_GL_ALLOWED_ORIGINS", BOOKS_ALLOWED_ORIGINS)))))));
        }
    }

    @Test
    void thePutFunctionGetsQuotaAndResidentTierEnvironmentVariables() {
        DiyaGlStack stack = synthDiyaGlStack();
        Template template = Template.fromStack(stack);

        template.hasResourceProperties(
                "AWS::Lambda::Function",
                Match.objectLike(Map.of(
                        "FunctionName",
                        stack.diyaGlPutLambdaProps.ingestFunctionName(),
                        "Environment",
                        Match.objectLike(Map.of(
                                "Variables",
                                Match.objectLike(Map.of(
                                        "DIYA_GL_MAX_BYTES", "2097152",
                                        "DIYA_GL_MAX_PER_USER", "20",
                                        "DIYA_GL_VERSIONS_KEPT", "30",
                                        "DIYA_GL_RESIDENT_TIER", "true",
                                        "BUNDLE_DYNAMODB_TABLE_NAME", "docs-env-bundles")))))));
    }

    @Test
    void theListFunctionGetsBundleAccessForItsEntitlementResponse() {
        DiyaGlStack stack = synthDiyaGlStack();
        Template template = Template.fromStack(stack);
        String functionName = stack.diyaGlListGetLambdaProps.ingestFunctionName();

        template.hasResourceProperties(
                "AWS::Lambda::Function",
                Match.objectLike(Map.of(
                        "FunctionName",
                        functionName,
                        "Environment",
                        Match.objectLike(Map.of(
                                "Variables",
                                Match.objectLike(Map.of(
                                        "DIYA_GL_RESIDENT_TIER", "true",
                                        "BUNDLE_DYNAMODB_TABLE_NAME", "docs-env-bundles")))))));
        assertTrue(
                iamStatementsForFunction(template, functionName).stream()
                        .anyMatch(statement -> actionsOf(statement).contains("dynamodb:Query")),
                "expected " + functionName + " to have dynamodb:Query on the bundles table");
    }

    @Test
    @SuppressWarnings("unchecked")
    void theDocumentsFunctionGetsBundleAccessToRefuseACallerWithoutResidentPro() {
        DiyaGlStack stack = synthDiyaGlStack();
        Template template = Template.fromStack(stack);
        String functionName = (String) ((Map<String, Object>) template.findResources("AWS::Lambda::Function")
                        .get(stack.getLogicalId((CfnElement)
                                stack.diyaGlDocumentsLambda.getNode().getDefaultChild()))
                        .get("Properties"))
                .get("FunctionName");

        template.hasResourceProperties(
                "AWS::Lambda::Function",
                Match.objectLike(Map.of(
                        "FunctionName",
                        functionName,
                        "Environment",
                        Match.objectLike(Map.of(
                                "Variables",
                                Match.objectLike(Map.of(
                                        "DIYA_GL_RESIDENT_TIER", "true",
                                        "BUNDLE_DYNAMODB_TABLE_NAME", "docs-env-bundles")))))));
        assertTrue(
                iamStatementsForFunction(template, functionName).stream()
                        .anyMatch(statement -> actionsOf(statement).contains("dynamodb:Query")),
                "expected " + functionName + " to have dynamodb:Query on the bundles table");
    }

    @Test
    void theBookMoveFunctionGetsTheResidentTierFlagForItsResidentTaxAgentCheck() {
        DiyaGlStack stack = synthDiyaGlStack();
        Template template = Template.fromStack(stack);
        String functionName = stack.practiceClientBookMovePostLambdaProps.ingestFunctionName();

        template.hasResourceProperties(
                "AWS::Lambda::Function",
                Match.objectLike(Map.of(
                        "FunctionName",
                        functionName,
                        "Environment",
                        Match.objectLike(Map.of(
                                "Variables",
                                Match.objectLike(Map.of(
                                        "DIYA_GL_RESIDENT_TIER", "true",
                                        "BUNDLE_DYNAMODB_TABLE_NAME", "docs-env-bundles")))))));
    }

    @Test
    void theVersionFunctionGetsNoBundleAccessSinceTheBookMetadataCarriesItsOwnTier() {
        DiyaGlStack stack = synthDiyaGlStack();
        Template template = Template.fromStack(stack);
        String functionName = stack.diyaGlVersionGetLambdaProps.ingestFunctionName();

        template.hasResourceProperties(
                "AWS::Lambda::Function",
                Match.objectLike(Map.of(
                        "FunctionName",
                        functionName,
                        "Environment",
                        Match.objectLike(Map.of(
                                "Variables",
                                Match.objectLike(Map.of(
                                        "DIYA_GL_BUCKET_NAME", DIYA_GL_BUCKET_NAME, "ENVIRONMENT_NAME", "docs")))))));
        assertTrue(
                iamStatementsForFunction(template, functionName).stream()
                        .noneMatch(statement -> actionsOf(statement).contains("dynamodb:Query")),
                "expected " + functionName + " to have no bundles-table access");
    }

    @Test
    void onlyThePutFunctionGetsObjectTaggingAccess() {
        DiyaGlStack stack = synthDiyaGlStack();
        Template template = Template.fromStack(stack);

        assertTrue(
                iamStatementsForFunction(template, stack.diyaGlPutLambdaProps.ingestFunctionName()).stream()
                        .anyMatch(statement -> actionsOf(statement).contains("s3:PutObjectTagging")),
                "expected the put function to have s3:PutObjectTagging");

        for (String functionName : List.of(
                stack.diyaGlListGetLambdaProps.ingestFunctionName(),
                stack.diyaGlVersionGetLambdaProps.ingestFunctionName(),
                stack.diyaGlDeleteLambdaProps.ingestFunctionName())) {
            assertTrue(
                    iamStatementsForFunction(template, functionName).stream()
                            .noneMatch(statement -> actionsOf(statement).contains("s3:PutObjectTagging")),
                    "expected " + functionName + " to have no s3:PutObjectTagging");
        }
    }

    @Test
    void onlyThePutFunctionGetsWriteAccessToTheBucket() {
        DiyaGlStack stack = synthDiyaGlStack();
        Template template = Template.fromStack(stack);

        assertTrue(
                iamStatementsForFunction(template, stack.diyaGlPutLambdaProps.ingestFunctionName()).stream()
                        .anyMatch(statement -> actionsOf(statement).contains("s3:PutObject")),
                "expected the put function to have s3:PutObject");

        for (String functionName : List.of(
                stack.diyaGlListGetLambdaProps.ingestFunctionName(),
                stack.diyaGlVersionGetLambdaProps.ingestFunctionName(),
                stack.diyaGlDeleteLambdaProps.ingestFunctionName())) {
            assertTrue(
                    iamStatementsForFunction(template, functionName).stream()
                            .noneMatch(statement -> actionsOf(statement).contains("s3:PutObject")),
                    "expected " + functionName + " to have no s3:PutObject");
        }
    }

    @Test
    void noFunctionGetsWildcardS3Access() {
        DiyaGlStack stack = synthDiyaGlStack();
        Template template = Template.fromStack(stack);

        for (String functionName : List.of(
                stack.diyaGlListGetLambdaProps.ingestFunctionName(),
                stack.diyaGlVersionGetLambdaProps.ingestFunctionName(),
                stack.diyaGlPutLambdaProps.ingestFunctionName(),
                stack.diyaGlDeleteLambdaProps.ingestFunctionName())) {
            assertTrue(
                    iamStatementsForFunction(template, functionName).stream()
                            .noneMatch(statement -> actionsOf(statement).contains("s3:*")),
                    functionName + " has a wildcard s3 action");
        }
    }

    @Test
    void everyFunctionHasSaltSecretAccess() {
        DiyaGlStack stack = synthDiyaGlStack();
        Template template = Template.fromStack(stack);

        for (String functionName : List.of(
                stack.diyaGlListGetLambdaProps.ingestFunctionName(),
                stack.diyaGlVersionGetLambdaProps.ingestFunctionName(),
                stack.diyaGlPutLambdaProps.ingestFunctionName(),
                stack.diyaGlDeleteLambdaProps.ingestFunctionName())) {
            assertTrue(
                    iamStatementsForFunction(template, functionName).stream()
                            .anyMatch(statement -> actionsOf(statement).contains("secretsmanager:GetSecretValue")),
                    "expected " + functionName + " to have salt secret access");
        }
    }

    @Test
    void everyFunctionCanReadTheOperatorList() {
        DiyaGlStack stack = synthDiyaGlStack();
        Template template = Template.fromStack(stack);

        for (String functionName : List.of(
                stack.diyaGlListGetLambdaProps.ingestFunctionName(),
                stack.diyaGlVersionGetLambdaProps.ingestFunctionName(),
                stack.diyaGlPutLambdaProps.ingestFunctionName(),
                stack.diyaGlDeleteLambdaProps.ingestFunctionName(),
                stack.practiceClientBookMovePostLambdaProps.ingestFunctionName())) {
            assertTrue(
                    iamStatementsForFunction(template, functionName).stream()
                            .anyMatch(statement -> actionsOf(statement).contains("secretsmanager:GetSecretValue")
                                    && String.valueOf(statement.get("Resource")).contains("/submit/operator-emails")),
                    "expected " + functionName + " to read the operator emails secret");
        }
    }

    @Test
    void everyFunctionGetsReadAccessToThePracticeClientsTable() {
        DiyaGlStack stack = synthDiyaGlStack();
        Template template = Template.fromStack(stack);

        for (String functionName : List.of(
                stack.diyaGlListGetLambdaProps.ingestFunctionName(),
                stack.diyaGlVersionGetLambdaProps.ingestFunctionName(),
                stack.diyaGlPutLambdaProps.ingestFunctionName(),
                stack.diyaGlDeleteLambdaProps.ingestFunctionName(),
                stack.practiceClientBookMovePostLambdaProps.ingestFunctionName())) {
            template.hasResourceProperties(
                    "AWS::Lambda::Function",
                    Match.objectLike(Map.of(
                            "FunctionName",
                            functionName,
                            "Environment",
                            Match.objectLike(Map.of(
                                    "Variables",
                                    Match.objectLike(Map.of(
                                            "PRACTICE_CLIENTS_DYNAMODB_TABLE_NAME", "docs-env-practice-clients")))))));
            assertTrue(
                    iamStatementsForFunction(template, functionName).stream()
                            .anyMatch(statement -> actionsOf(statement).contains("dynamodb:GetItem")),
                    "expected " + functionName + " to have dynamodb:GetItem on the practice clients table");
        }
    }

    @Test
    void theBookMoveFunctionGetsReadWriteAndDeleteAccessToTheBucket() {
        DiyaGlStack stack = synthDiyaGlStack();
        Template template = Template.fromStack(stack);
        String functionName = stack.practiceClientBookMovePostLambdaProps.ingestFunctionName();

        var statements = iamStatementsForFunction(template, functionName);
        assertTrue(
                statements.stream().anyMatch(statement -> actionsOf(statement).contains("s3:GetObject")));
        assertTrue(
                statements.stream().anyMatch(statement -> actionsOf(statement).contains("s3:PutObject")));
        assertTrue(
                statements.stream().anyMatch(statement -> actionsOf(statement).contains("s3:DeleteObject")));
        assertTrue(
                statements.stream().noneMatch(statement -> actionsOf(statement).contains("s3:*")));
    }

    @Test
    void outputsCarryTheApiBaseUrl() {
        DiyaGlStack stack = synthDiyaGlStack();
        Template template = Template.fromStack(stack);
        String expectedBaseUrl = SubmitSharedNames.forDocs().publicBaseUrl + "api/v1/diya-gl";

        template.hasOutput("DiyaGlApiBaseUrl", Match.objectLike(Map.of("Value", expectedBaseUrl)));
    }

    @Test
    void lambdaFunctionPropsCarryBothTheDiyaGlAndTheBooksPathForEveryRoutePermanently() {
        DiyaGlStack stack = synthDiyaGlStack();

        assertEquals(
                10,
                stack.lambdaFunctionProps.size(),
                "expected four routes doubled (/api/v1/diya-gl and /api/v1/books both served permanently) "
                        + "plus the download and the practice client book move routes, which have no second path");

        var urlPaths = stack.lambdaFunctionProps.stream()
                .map(AbstractApiLambdaProps::urlPath)
                .toList();
        assertTrue(urlPaths.contains("/api/v1/diya-gl"));
        assertTrue(urlPaths.contains("/api/v1/books"));
        assertTrue(urlPaths.contains("/api/v1/diya-gl/{bookId}/versions/{version}"));
        assertTrue(urlPaths.contains("/api/v1/books/{bookId}/versions/{version}"));
        assertTrue(urlPaths.contains("/api/v1/diya-gl/{bookId}"));
        assertTrue(urlPaths.contains("/api/v1/books/{bookId}"));
        assertTrue(urlPaths.contains("/api/v1/practice/clients/{clientId}/books/{bookId}/move"));
        assertTrue(urlPaths.contains("/api/v1/books/{bookId}/versions/{version}/download"));

        // Every diya-gl route resolves to the same underlying Lambda under both its paths, so
        // each is one implementation published twice, not two drifting copies. The move route has
        // only ever had the one path, so it is excluded from that pairing check.
        var singlePathFunctions = List.of(
                stack.practiceClientBookMovePostLambdaProps.ingestFunctionName(),
                stack.diyaGlDownloadGetLambdaProps.ingestFunctionName());
        var byFunctionName = stack.lambdaFunctionProps.stream()
                .filter(props -> !singlePathFunctions.contains(props.ingestFunctionName()))
                .collect(java.util.stream.Collectors.groupingBy(AbstractApiLambdaProps::ingestFunctionName));
        for (var entry : byFunctionName.entrySet()) {
            assertEquals(
                    2,
                    entry.getValue().size(),
                    "expected exactly a diya-gl-path and a books-path route for " + entry.getKey());
        }
    }

    @Test
    void noScheduledRuleAndNoDeleteAccessOutsideTheDeleteAndMoveRoutes() {
        DiyaGlStack stack = synthDiyaGlStack();
        Template template = Template.fromStack(stack);

        template.resourceCountIs("AWS::Events::Rule", 0);
        for (String functionName : List.of(
                stack.diyaGlListGetLambdaProps.ingestFunctionName(),
                stack.diyaGlVersionGetLambdaProps.ingestFunctionName())) {
            assertTrue(
                    iamStatementsForFunction(template, functionName).stream()
                            .noneMatch(statement -> actionsOf(statement).contains("s3:DeleteObject")),
                    functionName + " should have no s3:DeleteObject: only PUT (pruning old versions), DELETE "
                            + "and the book move route remove diya-gl objects, plus the bucket's own lifecycle rules");
        }
    }

    @Test
    void sameLambdaCountRegardlessOfTheResidentTierFlag() {
        assertEquals(
                Template.fromStack(synthDiyaGlStack(true))
                        .findResources("AWS::Lambda::Function")
                        .size(),
                Template.fromStack(synthDiyaGlStack(false))
                        .findResources("AWS::Lambda::Function")
                        .size());
    }

    @Test
    void theBookLinkRoutesAreTheSignedLinkBehindTheBooksAuthoriserAndTheOpenLinkWithNone() {
        DiyaGlStack stack = synthDiyaGlStack();

        assertEquals(
                List.of(
                        "/api/v1/books/{bookId}/versions/{version}/link",
                        "/api/v1/book-links/{token}",
                        "/api/v1/books/{bookId}/documents",
                        "/api/v1/books/{bookId}/documents",
                        "/api/v1/books/{bookId}/inbox",
                        "/api/v1/books/{bookId}/inbox"),
                stack.bookLinkLambdaFunctionProps.stream()
                        .map(AbstractApiLambdaProps::urlPath)
                        .toList());
        assertTrue(stack.diyaGlLinkPostLambdaProps.booksJwtAuthorizer());
        assertTrue(stack.diyaGlLinkPostLambdaProps.optionsPreflightRoute());
        var openLink = stack.diyaGlBookLinkGetLambdaProps;
        assertFalse(openLink.booksJwtAuthorizer() || openLink.jwtAuthorizer() || openLink.customAuthorizer());
        assertFalse(openLink.optionsPreflightRoute());
        assertTrue(stack.lambdaFunctionProps.stream().noneMatch(stack.bookLinkLambdaFunctionProps::contains));
    }

    @Test
    void theBookLinkFunctionsReadTheSealKeyAndKnowBothSitesAndOnlyTheOpenLinkReadsTheZips() {
        DiyaGlStack stack = synthDiyaGlStack();
        Template template = Template.fromStack(stack);

        for (String functionName : List.of(
                stack.diyaGlLinkPostLambdaProps.ingestFunctionName(),
                stack.diyaGlBookLinkGetLambdaProps.ingestFunctionName())) {
            template.hasResourceProperties(
                    "AWS::Lambda::Function",
                    Match.objectLike(Map.of(
                            "FunctionName",
                            functionName,
                            "Environment",
                            Match.objectLike(Map.of(
                                    "Variables",
                                    Match.objectLike(Map.of(
                                            "MCP_OAUTH_BLOB_KEY_SECRET_ARN",
                                            Match.anyValue(),
                                            "DIY_SUBMIT_BASE_URL",
                                            SubmitSharedNames.forDocs().publicBaseUrl,
                                            "DIYA_GL_BASE_URL",
                                            "https://ci.diya-gl.co.uk/")))))));
        }
        var linkStatements = iamStatementsForFunction(template, stack.diyaGlLinkPostLambdaProps.ingestFunctionName());
        assertTrue(linkStatements.stream()
                .filter(statement -> actionsOf(statement).contains("s3:GetObject"))
                .allMatch(statement -> String.valueOf(statement.get("Resource")).contains("metadata.json")));
        var openStatements =
                iamStatementsForFunction(template, stack.diyaGlBookLinkGetLambdaProps.ingestFunctionName());
        assertTrue(openStatements.stream()
                .noneMatch(statement -> actionsOf(statement).contains("s3:PutObject")));
        assertTrue(openStatements.stream()
                .noneMatch(statement -> actionsOf(statement).contains("dynamodb:GetItem")));
    }

    @Test
    void theDownloadLambdaHasRoomToComposeAPackageAndWritesOnlyUnderDownloads() {
        DiyaGlStack stack = synthDiyaGlStack();
        Template template = Template.fromStack(stack);
        String functionName = stack.diyaGlDownloadGetLambdaProps.ingestFunctionName();

        template.hasResourceProperties(
                "AWS::Lambda::Function",
                Match.objectLike(Map.of("FunctionName", functionName, "MemorySize", 2048, "Timeout", 60)));
        var putStatements = iamStatementsForFunction(template, functionName).stream()
                .filter(statement -> actionsOf(statement).contains("s3:PutObject"))
                .toList();
        assertEquals(1, putStatements.size());
        assertEquals(
                "arn:aws:s3:::" + DIYA_GL_BUCKET_NAME + "/downloads/*",
                String.valueOf(putStatements.get(0).get("Resource")));
        assertTrue(iamStatementsForFunction(template, functionName).stream()
                .noneMatch(statement -> actionsOf(statement).contains("s3:DeleteObject")));
    }

    @Test
    void eachOfTheFourAppClientIdReaderFunctionsGetsAccessToExactlyTheThreeAppClientIdParameters() {
        DiyaGlStack stack = synthDiyaGlStack();
        Template template = Template.fromStack(stack);

        for (String functionName : List.of(
                stack.diyaGlPutLambdaProps.ingestFunctionName(),
                stack.diyaGlDeleteLambdaProps.ingestFunctionName(),
                stack.diyaGlVersionGetLambdaProps.ingestFunctionName(),
                stack.practiceClientBookMovePostLambdaProps.ingestFunctionName())) {
            var statements = iamStatementsForFunction(template, functionName);
            var appClientIdStatements = statements.stream()
                    .filter(statement -> actionsOf(statement).contains("ssm:GetParameter"))
                    .filter(statement -> {
                        Object resource = statement.get("Resource");
                        return resource instanceof List<?> resources
                                && resources.stream()
                                        .anyMatch(r -> String.valueOf(r).contains("app-client-id"));
                    })
                    .toList();

            assertEquals(
                    1,
                    appClientIdStatements.size(),
                    functionName + " should have exactly one statement for app-client-id parameters");

            var resources = (List<?>) appClientIdStatements.get(0).get("Resource");
            assertEquals(
                    3,
                    resources.size(),
                    functionName + " should have access to exactly three app-client-id parameters");

            var resourceStrings = resources.stream().map(String::valueOf).toList();
            assertTrue(
                    resourceStrings.stream().anyMatch(r -> r.contains("submit-app-client-id")),
                    functionName + " should have access to submit-app-client-id");
            assertTrue(
                    resourceStrings.stream().anyMatch(r -> r.contains("spreadsheets-diya-gl-app-client-id")),
                    functionName + " should have access to spreadsheets-diya-gl-app-client-id");
            assertTrue(
                    resourceStrings.stream().anyMatch(r -> r.contains("mcp-app-client-id")),
                    functionName + " should have access to mcp-app-client-id");
        }
    }

    @SuppressWarnings("unchecked")
    private static List<String> actionsOf(Map<String, Object> statement) {
        Object action = statement.get("Action");
        return action instanceof List<?> list ? (List<String>) list : List.of(String.valueOf(action));
    }

    @Test
    void everyFunctionThatReadsABookThatMayBeGoneCanListTheBucketSoAMissingKeyIsNotAccessDenied() {
        DiyaGlStack stack = synthDiyaGlStack();
        Template template = Template.fromStack(stack);
        String bucketArn = "arn:aws:s3:::" + DIYA_GL_BUCKET_NAME;

        for (String functionName : List.of(
                stack.diyaGlListGetLambdaProps.ingestFunctionName(),
                stack.diyaGlVersionGetLambdaProps.ingestFunctionName(),
                stack.diyaGlPutLambdaProps.ingestFunctionName(),
                stack.diyaGlDeleteLambdaProps.ingestFunctionName(),
                stack.diyaGlDownloadGetLambdaProps.ingestFunctionName(),
                stack.diyaGlLinkPostLambdaProps.ingestFunctionName(),
                stack.diyaGlBookLinkGetLambdaProps.ingestFunctionName(),
                stack.practiceClientBookMovePostLambdaProps.ingestFunctionName())) {
            assertTrue(
                    iamStatementsForFunction(template, functionName).stream()
                            .anyMatch(statement -> actionsOf(statement).contains("s3:ListBucket")
                                    && bucketArn.equals(statement.get("Resource"))),
                    "expected " + functionName + " to have s3:ListBucket on " + bucketArn);
        }
    }

    @Test
    @SuppressWarnings("unchecked")
    void theInboundAddressRecordIsDeletedWithABookPointedAtAMovedOneAndDeletedWhenReplaced() {
        DiyaGlStack stack = synthDiyaGlStack();
        Template template = Template.fromStack(stack);

        assertInboxGrant(
                iamStatementsForFunction(template, stack.diyaGlDeleteLambdaProps.ingestFunctionName()),
                "DeleteBookInboxRecord",
                "s3:DeleteObject");
        assertInboxGrant(
                iamStatementsForFunction(template, stack.practiceClientBookMovePostLambdaProps.ingestFunctionName()),
                "RepointBookInboxRecord",
                List.of("s3:PutObject", "s3:PutObjectTagging"));
        String documentsFunctionName = (String) ((Map<String, Object>) template.findResources("AWS::Lambda::Function")
                        .get(stack.getLogicalId((CfnElement)
                                stack.diyaGlDocumentsLambda.getNode().getDefaultChild()))
                        .get("Properties"))
                .get("FunctionName");
        assertInboxGrant(
                iamStatementsForFunction(template, documentsFunctionName), "ReplaceBookInbox", "s3:DeleteObject");
    }

    private static void assertInboxGrant(List<Map<String, Object>> statements, String sid, Object actions) {
        var statement = statements.stream()
                .filter(one -> sid.equals(one.get("Sid")))
                .findFirst()
                .orElseThrow(() -> new AssertionError("no statement " + sid));
        assertEquals(actions, statement.get("Action"));
        assertTrue(String.valueOf(statement.get("Resource")).contains("/inbox/*"), sid);
    }

    /**
     * Finds every IAM policy statement attached (directly or via an inline role policy) to the
     * given Lambda function's role, by matching the policy's role reference back to the
     * function's own role.
     */
    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> iamStatementsForFunction(Template template, String functionName) {
        var functions = template.findResources(
                "AWS::Lambda::Function", Map.of("Properties", Map.of("FunctionName", functionName)));
        assertEquals(1, functions.size(), "expected exactly one function named " + functionName);
        var functionResource = functions.values().iterator().next();
        var functionProperties = (Map<String, Object>) functionResource.get("Properties");
        var roleRef = (Map<String, Object>) functionProperties.get("Role");
        // Role is {"Fn::GetAtt": ["<RoleLogicalId>", "Arn"]}
        var roleGetAtt = (List<Object>) roleRef.get("Fn::GetAtt");
        String roleLogicalId = (String) roleGetAtt.get(0);

        var statements = new java.util.ArrayList<Map<String, Object>>();
        template.findResources("AWS::IAM::Policy").forEach((id, policy) -> {
            var properties = (Map<String, Object>) policy.get("Properties");
            var roles = (List<Object>) properties.get("Roles");
            boolean attachedToThisRole = roles.stream().anyMatch(role -> {
                if (!(role instanceof Map)) {
                    return false;
                }
                var refMap = (Map<String, Object>) role;
                return roleLogicalId.equals(refMap.get("Ref"));
            });
            if (!attachedToThisRole) {
                return;
            }
            var document = (Map<String, Object>) properties.get("PolicyDocument");
            var docStatements = (List<Map<String, Object>>) document.get("Statement");
            statements.addAll(docStatements);
        });
        return statements;
    }
}
