// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect, beforeEach, vi } from "vitest";
import { hmrcGrantHeader } from "../../test-helpers/hmrcGrantTestDouble.js";
import { buildJwtAuthorizerContext, buildLambdaEvent } from "../../test-helpers/eventBuilders.js";

vi.mock("@app/lib/mcpHmrcGrantAccess.js", async (importOriginal) =>
  (await import("@app/test-helpers/hmrcGrantTestDouble.js")).hmrcGrantAccessDouble(await importOriginal()),
);

vi.mock("@app/services/bundleManagement.js", async (importOriginal) => ({
  ...(await importOriginal()),
  enforceBundles: vi.fn().mockResolvedValue({ userSub: "practice-sub", bundleIds: ["default"], client: null }),
}));

vi.mock("@app/data/dynamoDbPracticeClientRepository.js", () => ({
  getClient: vi.fn(),
  getPracticeArn: vi.fn(),
  setPracticeArn: vi.fn(),
  setClientAuthorisation: vi.fn(),
}));

vi.mock("@app/lib/hmrcAgentAuthorisation.js", () => ({
  createInvitation: vi.fn(),
  getInvitationStatus: vi.fn(),
  agentAuthorisationErrorResponse: vi.fn(() => ({ statusCode: 500, body: JSON.stringify({ message: "mapped error" }) })),
}));

const { getClient, getPracticeArn, setPracticeArn, setClientAuthorisation } = await import("@app/data/dynamoDbPracticeClientRepository.js");
const { createInvitation, getInvitationStatus, agentAuthorisationErrorResponse } = await import("@app/lib/hmrcAgentAuthorisation.js");
const { ingestHandler, openInvitation } = await import("../../functions/practice/practiceClientAuthorisationInvitePost.js");
const { _setTestSalt } = await import("../../services/subHasher.js");

function buildAuthenticatedEvent({ sub = "practice-sub", clientId = "c1", body, accessToken = "hmrc-token" } = {}) {
  return buildLambdaEvent({
    method: "POST",
    path: `/api/v1/practice/clients/${clientId}/authorisation/invitations`,
    authorizer: buildJwtAuthorizerContext(sub),
    pathParameters: { clientId },
    body,
    headers: accessToken ? hmrcGrantHeader(accessToken) : {},
  });
}

describe("practiceClientAuthorisationInvitePost", () => {
  beforeEach(() => {
    process.env.PRACTICE_CLIENTS_DYNAMODB_TABLE_NAME = "test-practice-clients-table";
    process.env.HMRC_AGENT_AUTHORISATION_BASE_URI = "https://test-api.service.hmrc.gov.uk";
    getClient.mockReset();
    getPracticeArn.mockReset();
    setPracticeArn.mockReset();
    setClientAuthorisation.mockReset();
    createInvitation.mockReset();
    getInvitationStatus.mockReset();
    agentAuthorisationErrorResponse.mockClear();
    _setTestSalt("test-salt");
  });

  test("invites a client using the practice's stored ARN", async () => {
    getClient.mockResolvedValue({ clientId: "c1", identifiers: { vrn: "123456789" }, archivedAt: null });
    getPracticeArn.mockResolvedValue("TARN0000001");
    createInvitation.mockResolvedValue({ ok: true, status: 204, invitationId: "inv-1" });
    setClientAuthorisation.mockResolvedValue({
      clientId: "c1",
      authorisations: { "MTD-VAT": { status: "pending", invitationId: "inv-1" } },
    });

    const result = await ingestHandler(buildAuthenticatedEvent({ body: { service: "MTD-VAT", knownFact: "2020-01-01" } }));

    expect(result.statusCode).toBe(201);
    expect(JSON.parse(result.body)).toMatchObject({ invitationId: "inv-1", status: "pending" });
    expect(createInvitation).toHaveBeenCalledWith(
      expect.objectContaining({
        arn: "TARN0000001",
        service: "MTD-VAT",
        clientIdType: "vrn",
        clientId: "123456789",
        knownFact: "2020-01-01",
      }),
    );
    expect(setPracticeArn).not.toHaveBeenCalled();
    expect(setClientAuthorisation).toHaveBeenCalledWith("practice-sub", "c1", "MTD-VAT", {
      status: "pending",
      invitationId: "inv-1",
      knownFact: "2020-01-01",
    });
  });

  test("stores a newly supplied ARN before inviting", async () => {
    getClient.mockResolvedValue({ clientId: "c1", identifiers: { vrn: "123456789" }, archivedAt: null });
    createInvitation.mockResolvedValue({ ok: true, status: 204, invitationId: "inv-1" });
    setClientAuthorisation.mockResolvedValue({ clientId: "c1" });

    await ingestHandler(
      buildAuthenticatedEvent({
        body: { service: "MTD-VAT", knownFact: "2020-01-01", arn: "TARN0000002" },
      }),
    );

    expect(setPracticeArn).toHaveBeenCalledWith("practice-sub", "TARN0000002");
    expect(getPracticeArn).not.toHaveBeenCalled();
    expect(createInvitation).toHaveBeenCalledWith(expect.objectContaining({ arn: "TARN0000002" }));
  });

  test("rejects an unsupported service", async () => {
    const result = await ingestHandler(buildAuthenticatedEvent({ body: { service: "MTD-CT", knownFact: "2020-01-01" } }));

    expect(result.statusCode).toBe(400);
    expect(createInvitation).not.toHaveBeenCalled();
  });

  test("rejects a missing knownFact", async () => {
    const result = await ingestHandler(buildAuthenticatedEvent({ body: { service: "MTD-VAT" } }));

    expect(result.statusCode).toBe(400);
    expect(createInvitation).not.toHaveBeenCalled();
  });

  test("rejects a request that names no HMRC grant, and ignores a token in the body", async () => {
    const result = await ingestHandler(
      buildAuthenticatedEvent({ accessToken: null, body: { service: "MTD-VAT", knownFact: "2020-01-01", accessToken: "hmrc-token" } }),
    );

    expect(result.statusCode).toBe(400);
    expect(createInvitation).not.toHaveBeenCalled();
  });

  const waitingClient = () => ({
    clientId: "c1",
    identifiers: { vrn: "123456789" },
    archivedAt: null,
    authorisations: {
      "MTD-VAT": { status: "pending", invitationId: "inv-1", knownFact: "2020-01-01", checkedAt: new Date().toISOString() },
    },
  });

  test("refuses a second invitation while HMRC says the first for the same client and service still waits", async () => {
    getClient.mockResolvedValue(waitingClient());
    getPracticeArn.mockResolvedValue("TARN0000001");
    getInvitationStatus.mockResolvedValue({ ok: true, status: 200, data: { status: "Pending" } });

    const result = await ingestHandler(buildAuthenticatedEvent({ body: { service: "MTD-VAT", knownFact: "2020-01-01" } }));

    expect(result.statusCode).toBe(409);
    expect(JSON.parse(result.body)).toMatchObject({
      message: "An invitation for MTD-VAT is already waiting for the client to answer",
      invitationId: "inv-1",
    });
    expect(getInvitationStatus).toHaveBeenCalledWith(expect.objectContaining({ arn: "TARN0000001", invitationId: "inv-1" }));
    expect(createInvitation).not.toHaveBeenCalled();
    expect(setClientAuthorisation).not.toHaveBeenCalled();
  });

  for (const answer of ["Rejected", "Expired", "Cancelled"]) {
    test(`invites again when the stored invitation still reads pending but HMRC answers ${answer}`, async () => {
      getClient.mockResolvedValue(waitingClient());
      getPracticeArn.mockResolvedValue("TARN0000001");
      getInvitationStatus.mockResolvedValue({ ok: true, status: 200, data: { status: answer } });
      createInvitation.mockResolvedValue({ ok: true, status: 204, invitationId: "inv-2" });
      setClientAuthorisation.mockResolvedValue({ clientId: "c1" });

      const result = await ingestHandler(buildAuthenticatedEvent({ body: { service: "MTD-VAT", knownFact: "2020-01-01" } }));

      expect(result.statusCode).toBe(201);
      expect(createInvitation).toHaveBeenCalledTimes(1);
      expect(setClientAuthorisation).toHaveBeenNthCalledWith(1, "practice-sub", "c1", "MTD-VAT", {
        status: answer.toLowerCase(),
        invitationId: "inv-1",
        knownFact: "2020-01-01",
      });
      expect(setClientAuthorisation).toHaveBeenLastCalledWith(
        "practice-sub",
        "c1",
        "MTD-VAT",
        expect.objectContaining({ status: "pending", invitationId: "inv-2" }),
      );
    });
  }

  test("sends no invitation when HMRC cannot say whether the earlier one still waits", async () => {
    getClient.mockResolvedValue(waitingClient());
    getPracticeArn.mockResolvedValue("TARN0000001");
    getInvitationStatus.mockResolvedValue({ ok: false, status: 503, data: {} });

    const result = await ingestHandler(buildAuthenticatedEvent({ body: { service: "MTD-VAT", knownFact: "2020-01-01" } }));

    expect(result.statusCode).toBe(500);
    expect(agentAuthorisationErrorResponse).toHaveBeenCalled();
    expect(createInvitation).not.toHaveBeenCalled();
  });

  test("an invitation stands in the way only while it waits for an answer and HMRC still holds it open", () => {
    const now = new Date("2026-12-06T12:00:00.000Z");
    const withVat = (authorisation) => ({ authorisations: { "MTD-VAT": authorisation } });
    const pending = { status: "pending", invitationId: "inv-1", checkedAt: "2026-12-01T12:00:00.000Z" };
    expect(openInvitation(withVat(pending), "MTD-VAT", now)).toEqual(pending);
    expect(openInvitation(withVat(pending), "MTD-IT", now)).toBeNull();
    expect(openInvitation(withVat({ ...pending, status: "authorised" }), "MTD-VAT", now)).toBeNull();
    expect(openInvitation(withVat({ ...pending, checkedAt: "2026-11-15T12:00:00.000Z" }), "MTD-VAT", now)).toBeNull();
    expect(openInvitation({}, "MTD-VAT", now)).toBeNull();
  });

  test("answers 404 for a client that does not belong to this practice", async () => {
    getClient.mockResolvedValue(null);

    const result = await ingestHandler(buildAuthenticatedEvent({ body: { service: "MTD-VAT", knownFact: "2020-01-01" } }));

    expect(result.statusCode).toBe(404);
    expect(createInvitation).not.toHaveBeenCalled();
  });

  test("answers 404 for an archived client", async () => {
    getClient.mockResolvedValue({ clientId: "c1", identifiers: { vrn: "123456789" }, archivedAt: "2026-01-01T00:00:00.000Z" });

    const result = await ingestHandler(buildAuthenticatedEvent({ body: { service: "MTD-VAT", knownFact: "2020-01-01" } }));

    expect(result.statusCode).toBe(404);
    expect(createInvitation).not.toHaveBeenCalled();
  });

  test("rejects a client with no vrn on file for MTD-VAT", async () => {
    getClient.mockResolvedValue({ clientId: "c1", identifiers: {}, archivedAt: null });
    getPracticeArn.mockResolvedValue("TARN0000001");

    const result = await ingestHandler(buildAuthenticatedEvent({ body: { service: "MTD-VAT", knownFact: "2020-01-01" } }));

    expect(result.statusCode).toBe(400);
    expect(createInvitation).not.toHaveBeenCalled();
  });

  test("rejects when the practice has no ARN stored or supplied", async () => {
    getClient.mockResolvedValue({ clientId: "c1", identifiers: { vrn: "123456789" }, archivedAt: null });
    getPracticeArn.mockResolvedValue(null);

    const result = await ingestHandler(buildAuthenticatedEvent({ body: { service: "MTD-VAT", knownFact: "2020-01-01" } }));

    expect(result.statusCode).toBe(400);
    expect(createInvitation).not.toHaveBeenCalled();
  });

  test("maps a failed HMRC call through agentAuthorisationErrorResponse", async () => {
    getClient.mockResolvedValue({ clientId: "c1", identifiers: { vrn: "123456789" }, archivedAt: null });
    getPracticeArn.mockResolvedValue("TARN0000001");
    createInvitation.mockResolvedValue({ ok: false, status: 403, data: {} });

    const result = await ingestHandler(buildAuthenticatedEvent({ body: { service: "MTD-VAT", knownFact: "2020-01-01" } }));

    expect(agentAuthorisationErrorResponse).toHaveBeenCalled();
    expect(result.statusCode).toBe(500);
    expect(setClientAuthorisation).not.toHaveBeenCalled();
  });

  test("rejects an unauthenticated call", async () => {
    const event = buildLambdaEvent({
      method: "POST",
      path: "/api/v1/practice/clients/c1/authorisation/invitations",
      authorizer: {},
      pathParameters: { clientId: "c1" },
      body: { service: "MTD-VAT", knownFact: "2020-01-01" },
    });

    const result = await ingestHandler(event);

    expect(result.statusCode).toBe(401);
    expect(createInvitation).not.toHaveBeenCalled();
  });
});
