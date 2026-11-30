/*
 * SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
 * Copyright (C) 2006-2026 DIY Accounting Limited
 */

package co.uk.diyaccounting.submit;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;
import org.junitpioneer.jupiter.SetEnvironmentVariable;

/**
 * The filing fee settings a synth of the application or environment needs, as each deployed
 * environment's .env file sets them. Without them the synth fails.
 */
@Target({ElementType.TYPE, ElementType.METHOD})
@Retention(RetentionPolicy.RUNTIME)
@SetEnvironmentVariable(key = "FILING_FEE_COOLING_OFF_HOURS", value = "72")
@SetEnvironmentVariable(key = "FILING_FEE_SEASONED_DAYS", value = "90")
@SetEnvironmentVariable(key = "FILING_FEE_CAP_PENCE_PER_SUBSCRIBER", value = "15000")
@SetEnvironmentVariable(key = "FILING_FEE_CAP_PENCE_PER_ENVIRONMENT", value = "15000")
@SetEnvironmentVariable(key = "FILING_FEE_CAP_WINDOW_DAYS", value = "30")
public @interface WithFilingFeeSettings {}
