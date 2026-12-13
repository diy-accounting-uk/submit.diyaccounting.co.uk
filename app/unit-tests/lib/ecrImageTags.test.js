// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, test, expect } from "vitest";
import { applicationImageTag, liveImageTag, tagLiveImage, removeLiveImageTag } from "@app/lib/ecrImageTags.js";

const MANIFEST = '{"schemaVersion":2,"mediaType":"application/vnd.docker.distribution.manifest.v2+json"}';

function fakeEcr(answers) {
  const sent = [];
  return {
    sent,
    async send(command) {
      const name = command.constructor.name;
      sent.push({ name, input: command.input });
      const answer = answers[name];
      if (answer instanceof Error) throw answer;
      return typeof answer === "function" ? answer(command.input) : answer;
    },
  };
}

function awsError(name) {
  const error = new Error(name);
  error.name = name;
  return error;
}

const foundImage = {
  images: [
    {
      imageId: { imageTag: "app-abc123", imageDigest: "sha256:d1" },
      imageManifest: MANIFEST,
      imageManifestMediaType: "application/vnd.docker.distribution.manifest.v2+json",
    },
  ],
  failures: [],
};

describe("image tag names", () => {
  test("an application image is tagged app- and its commit", () => {
    expect(applicationImageTag("abc123")).toBe("app-abc123");
  });

  test("a deployment's image is tagged live- and the deployment's name", () => {
    expect(liveImageTag("prod-d683bd2")).toBe("live-prod-d683bd2");
  });

  test("a tag without its commit or deployment is refused", () => {
    expect(() => applicationImageTag("")).toThrow();
    expect(() => liveImageTag(undefined)).toThrow();
  });
});

describe("tagLiveImage", () => {
  test("puts the live tag on the same manifest the application tag names", async () => {
    const ecrClient = fakeEcr({ BatchGetImageCommand: foundImage, PutImageCommand: {} });

    const result = await tagLiveImage({
      ecrClient,
      repositoryName: "prod-env-ecr",
      imageTag: "app-abc123",
      deploymentName: "prod-abc123",
    });

    expect(ecrClient.sent[0].input.imageIds).toEqual([{ imageTag: "app-abc123" }]);
    expect(ecrClient.sent[1]).toEqual({
      name: "PutImageCommand",
      input: {
        repositoryName: "prod-env-ecr",
        imageTag: "live-prod-abc123",
        imageManifest: MANIFEST,
        imageManifestMediaType: "application/vnd.docker.distribution.manifest.v2+json",
      },
    });
    expect(result).toEqual({ repositoryName: "prod-env-ecr", tag: "live-prod-abc123", imageDigest: "sha256:d1", status: "tagged" });
  });

  test("a tag already on the image is the state wanted", async () => {
    const ecrClient = fakeEcr({ BatchGetImageCommand: foundImage, PutImageCommand: awsError("ImageAlreadyExistsException") });

    const result = await tagLiveImage({ ecrClient, repositoryName: "ci-env-ecr", imageTag: "app-abc123", deploymentName: "ci-set1" });

    expect(result.status).toBe("already-tagged");
  });

  test("an application tag that names no image fails the deploy", async () => {
    const ecrClient = fakeEcr({
      BatchGetImageCommand: { images: [], failures: [{ failureCode: "ImageNotFound", failureReason: "Requested image not found" }] },
    });

    await expect(
      tagLiveImage({ ecrClient, repositoryName: "ci-env-ecr", imageTag: "app-missing", deploymentName: "ci-set1" }),
    ).rejects.toThrow("Requested image not found");
    expect(ecrClient.sent.map((call) => call.name)).toEqual(["BatchGetImageCommand"]);
  });

  test("any other put failure fails the deploy", async () => {
    const ecrClient = fakeEcr({ BatchGetImageCommand: foundImage, PutImageCommand: awsError("AccessDeniedException") });

    await expect(
      tagLiveImage({ ecrClient, repositoryName: "ci-env-ecr", imageTag: "app-abc123", deploymentName: "ci-set1" }),
    ).rejects.toThrow("AccessDeniedException");
  });
});

describe("removeLiveImageTag", () => {
  test("deletes the live tag by tag, which leaves an image that has other tags", async () => {
    const ecrClient = fakeEcr({
      BatchDeleteImageCommand: { imageIds: [{ imageTag: "live-ci-set1", imageDigest: "sha256:d1" }], failures: [] },
    });

    const result = await removeLiveImageTag({ ecrClient, repositoryName: "ci-env-ecr-us-east-1", deploymentName: "ci-set1" });

    expect(ecrClient.sent).toEqual([
      { name: "BatchDeleteImageCommand", input: { repositoryName: "ci-env-ecr-us-east-1", imageIds: [{ imageTag: "live-ci-set1" }] } },
    ]);
    expect(result.status).toBe("removed");
  });

  test("a deployment whose image was never tagged has nothing to remove", async () => {
    const ecrClient = fakeEcr({
      BatchDeleteImageCommand: { imageIds: [], failures: [{ imageId: { imageTag: "live-ci-set1" }, failureCode: "ImageNotFound" }] },
    });

    const result = await removeLiveImageTag({ ecrClient, repositoryName: "ci-env-ecr", deploymentName: "ci-set1" });

    expect(result.status).toBe("absent");
  });

  test("any other failure is raised", async () => {
    const ecrClient = fakeEcr({
      BatchDeleteImageCommand: { imageIds: [], failures: [{ failureCode: "KmsError", failureReason: "key disabled" }] },
    });

    await expect(removeLiveImageTag({ ecrClient, repositoryName: "ci-env-ecr", deploymentName: "ci-set1" })).rejects.toThrow(
      "KmsError key disabled",
    );
  });
});
