/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit.stacks;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import co.uk.diyaccounting.submit.WithFilingFeeSettings;
import org.junit.jupiter.api.Test;
import org.junitpioneer.jupiter.ClearEnvironmentVariable;
import org.junitpioneer.jupiter.SetEnvironmentVariable;

class BillingStackFilingFeeSettingsTest {

    @Test
    @WithFilingFeeSettings
    void everySettingIsReadFromTheSynthEnvironment() {
        var settings = BillingStack.filingFeeSettingsFromEnvironment();

        assertEquals(
                BillingStack.FILING_FEE_SETTING_NAMES,
                settings.keySet().stream().toList());
        assertEquals("72", settings.get("FILING_FEE_COOLING_OFF_HOURS"));
    }

    @Test
    @SetEnvironmentVariable(key = "FILING_FEE_COOLING_OFF_HOURS", value = "72")
    @SetEnvironmentVariable(key = "FILING_FEE_SEASONED_DAYS", value = "90")
    @SetEnvironmentVariable(key = "FILING_FEE_CAP_PENCE_PER_SUBSCRIBER", value = "15000")
    @SetEnvironmentVariable(key = "FILING_FEE_CAP_PENCE_PER_ENVIRONMENT", value = "15000")
    @ClearEnvironmentVariable(key = "FILING_FEE_CAP_WINDOW_DAYS")
    void aMissingSettingFailsTheSynthAndNamesTheSetting() {
        var failure = assertThrows(IllegalStateException.class, BillingStack::filingFeeSettingsFromEnvironment);

        assertTrue(failure.getMessage().contains("FILING_FEE_CAP_WINDOW_DAYS"), failure.getMessage());
    }
}
