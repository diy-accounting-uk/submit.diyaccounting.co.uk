<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# Operator keys

Each key holder has one file here, `<handle>.pub`, holding one OpenSSH ed25519 public key line. The
file name without `.pub` is the handle the holder signs with when they ask
`POST /api/v1/operator/token` for an operator token.

A key is added, replaced or removed by a pull request. The deploy reads these files into the token
Lambda, so a change reaches a deployment with its next deploy.
