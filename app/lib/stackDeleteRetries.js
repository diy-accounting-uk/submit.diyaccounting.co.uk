// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// How many times a destroy deletes a stack again plainly when its delete failed on HTTP API
// authorizers alone, before it force-deletes the stack. scripts/delete-deployment-stacks.sh reads
// this line, so it stays a plain integer.
export const AUTHORIZER_DELETE_RETRIES = 3;
