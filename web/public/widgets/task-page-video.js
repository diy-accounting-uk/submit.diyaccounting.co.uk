// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// The embedded video of a task page: scripts/build-filing-pages.mjs writes its facade into the
// page, and this makes the player when the reader presses play.

import { wireVideoFacades } from "./video-walkthrough.js";

wireVideoFacades(document);
