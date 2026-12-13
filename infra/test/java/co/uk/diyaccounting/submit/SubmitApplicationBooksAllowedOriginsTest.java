/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.util.List;
import org.junit.jupiter.api.Test;

class SubmitApplicationBooksAllowedOriginsTest {

    @Test
    void prodAllowsTheDiyaGlAndLedgerProdAndCiHosts() {
        assertEquals(
                List.of(
                        "https://diya-gl.co.uk",
                        "https://ci.diya-gl.co.uk",
                        "https://ledger.diyaccounting.co.uk",
                        "https://ci-ledger.diyaccounting.co.uk"),
                List.of(SubmitApplication.booksAllowedOrigins("prod").split(",")));
    }

    @Test
    void ciAllowsTheDiyaGlAndLedgerCiHostsAndLocalhost() {
        assertEquals(
                List.of("https://ci.diya-gl.co.uk", "https://ci-ledger.diyaccounting.co.uk", "http://localhost:3001"),
                List.of(SubmitApplication.booksAllowedOrigins("ci").split(",")));
    }
}
