// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/bin/simulatorPracticeRoutes.js
//
// A route for the simulator lane only. It gives a practice three made-up clients: two that HMRC holds an authority
// for, and one that has an invitation to answer. The lane's server registers it only when ENVIRONMENT_NAME is
// "simulator".

import { PRACTICE_CLIENT_IDS } from "../http-simulator/routes/agent-authorisation.js";
import { createLogger } from "../lib/logger.js";
import { createInvitation } from "../lib/hmrcAgentAuthorisation.js";
import { initializeSalt } from "../services/subHasher.js";
import { createClient, listClients, setClientAuthorisation, setPracticeArn } from "../data/dynamoDbPracticeClientRepository.js";

const logger = createLogger({ source: "app/bin/simulatorPracticeRoutes.js" });

const ARN = "XARN0000067";

// The agent-authorisation routes of the HTTP simulator answer that the first two clients have given their authority.
const CLIENTS = [
  { displayName: "Harbour Lane Joinery Ltd", vrn: PRACTICE_CLIENT_IDS.harbourLaneJoinery, authorised: { "MTD-VAT": "2019-04-01" } },
  {
    displayName: "Priya Nair Ceramics",
    vrn: PRACTICE_CLIENT_IDS.priyaNairCeramics,
    nino: "AB123456C",
    authorised: { "MTD-VAT": "2021-10-01", "MTD-IT": "YO1 7HH" },
  },
  { displayName: "Fernhill Garden Design", vrn: PRACTICE_CLIENT_IDS.fernhillGardenDesign, invited: { "MTD-VAT": "2024-07-01" } },
];

async function addClient(practiceSub, { displayName, vrn, nino, authorised = {}, invited = {} }) {
  const { clientId } = await createClient(practiceSub, { displayName, vrn, nino });
  for (const [service, knownFact] of Object.entries(authorised)) {
    await setClientAuthorisation(practiceSub, clientId, service, { status: "authorised", invitationId: null, knownFact });
  }
  for (const [service, knownFact] of Object.entries(invited)) {
    const { ok, status, invitationId } = await createInvitation({
      arn: ARN,
      service,
      clientIdType: "vrn",
      clientId: vrn,
      knownFact,
      accessToken: "simulator",
      auditForUserSub: practiceSub,
    });
    if (!ok) throw new Error(`The simulator refused the invitation of ${displayName}: ${status}`);
    await setClientAuthorisation(practiceSub, clientId, service, { status: "pending", invitationId, knownFact });
  }
}

export function registerSimulatorPracticeRoutes(app) {
  app.post("/api/v1/simulator/practice", async (req, res) => {
    const { practiceSub } = req.body ?? {};
    if (!practiceSub) {
      res.status(400).json({ message: "practiceSub is required" });
      return;
    }
    try {
      await initializeSalt();
      await setPracticeArn(practiceSub, ARN);
      for (const client of CLIENTS) await addClient(practiceSub, client);
      res.json({ clients: await listClients(practiceSub) });
    } catch (error) {
      logger.error({ message: "The simulator's practice could not be made", error: error.message });
      res.status(500).json({ message: error.message });
    }
  });

  logger.info({ message: "Simulator practice route registered" });
}
