/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.stacks;

import java.util.List;
import software.amazon.awscdk.services.wafv2.CfnWebACL;

/** The routes of the forms that the WAF's oversized-body rule lets through. */
final class LargeFormRoutes {

    private LargeFormRoutes() {}

    /**
     * The POST routes whose form can hold more than the 8KB the oversized-body rule allows. Each is
     * authenticated before its handler reads it, and each handler refuses a body over a limit of its
     * own (app/lib/requestBodyLimit.js). A route joins by its whole path, so no path under or beside
     * it is exempt.
     */
    static final List<String> POST_PATHS = List.of(
            "/api/v1/hmrc/ct/return",
            "/api/v1/hmrc/ct/return/preview",
            "/api/v1/companies-house/accounts",
            "/api/v1/companies-house/accounts/render",
            "/api/v1/companies-house/confirmation-statement",
            "/api/v1/companies-house/confirmation-statement/render",
            "/api/v1/companies-house/allotment-of-shares",
            "/api/v1/companies-house/change-of-name",
            "/api/v1/hmrc/itsa/foreign-property/period",
            "/api/v1/hmrc/itsa/bsas/foreign-property/adjust",
            "/api/v1/due-list/rows");

    /** The PUT routes of the same kind as {@link #POST_PATHS}. */
    static final List<String> PUT_PATHS = List.of(
            "/api/v1/hmrc/itsa/foreign-property/period",
            "/api/v1/hmrc/itsa/foreign-property/annual",
            "/api/v1/hmrc/itsa/self-employment/annual",
            "/api/v1/hmrc/itsa/uk-property/annual",
            "/api/v1/hmrc/itsa/pensions-income");

    /** Matches a request that is not one by the given method to any of the given paths, each matched whole. */
    static CfnWebACL.StatementProperty notALargeForm(List<String> paths, String method) {
        CfnWebACL.StatementProperty anyPath = CfnWebACL.StatementProperty.builder()
                .orStatement(CfnWebACL.OrStatementProperty.builder()
                        .statements(paths.stream()
                                .map(EdgeStack::uriPathExactlyStatement)
                                .toList())
                        .build())
                .build();
        CfnWebACL.StatementProperty largeForm = CfnWebACL.StatementProperty.builder()
                .andStatement(CfnWebACL.AndStatementProperty.builder()
                        .statements(List.of(anyPath, EdgeStack.methodStatement(method)))
                        .build())
                .build();
        return CfnWebACL.StatementProperty.builder()
                .notStatement(CfnWebACL.NotStatementProperty.builder()
                        .statement(largeForm)
                        .build())
                .build();
    }
}
