// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/lib/ecrImageTags.js
//
// The tags an application image carries in the ECR repositories, and the two writes that move a
// deployment's live tag. EcrStack's lifecycle rules select images by these prefixes: an image
// tagged live- is never expired, an image tagged app- is one of the newest ten application images.
// A deployment's live tag names the image its functions run; the deploy puts it on that image and
// the teardown takes it off, after which the image is an ordinary application image again.

export const APPLICATION_IMAGE_TAG_PREFIX = "app-";
export const LIVE_IMAGE_TAG_PREFIX = "live-";

export function applicationImageTag(commitSha) {
  if (!commitSha) throw new Error("An application image tag needs the commit it was built from");
  return `${APPLICATION_IMAGE_TAG_PREFIX}${commitSha}`;
}

export function liveImageTag(deploymentName) {
  if (!deploymentName) throw new Error("A live image tag needs the deployment's name");
  return `${LIVE_IMAGE_TAG_PREFIX}${deploymentName}`;
}

// ECR moves a mutable tag when the same tag is put on another manifest, so a redeploy of the same
// deployment leaves the tag on the new image only. Putting the tag where it already is answers
// ImageAlreadyExistsException, which is the state wanted.
export async function tagLiveImage({ ecrClient, repositoryName, imageTag, deploymentName }) {
  const { BatchGetImageCommand, PutImageCommand } = await import("@aws-sdk/client-ecr");
  const tag = liveImageTag(deploymentName);
  const found = await ecrClient.send(
    new BatchGetImageCommand({
      repositoryName,
      imageIds: [{ imageTag }],
      acceptedMediaTypes: [
        "application/vnd.docker.distribution.manifest.v2+json",
        "application/vnd.oci.image.manifest.v1+json",
        "application/vnd.docker.distribution.manifest.list.v2+json",
        "application/vnd.oci.image.index.v1+json",
      ],
    }),
  );
  const image = found.images?.[0];
  if (!image?.imageManifest) {
    const reason = found.failures?.[0]?.failureReason || "no image";
    throw new Error(`${repositoryName}:${imageTag} could not be read to tag it ${tag}: ${reason}`);
  }
  try {
    await ecrClient.send(
      new PutImageCommand({
        repositoryName,
        imageTag: tag,
        imageManifest: image.imageManifest,
        imageManifestMediaType: image.imageManifestMediaType,
      }),
    );
    return { repositoryName, tag, imageDigest: image.imageId?.imageDigest, status: "tagged" };
  } catch (error) {
    if (error.name === "ImageAlreadyExistsException") {
      return { repositoryName, tag, imageDigest: image.imageId?.imageDigest, status: "already-tagged" };
    }
    throw error;
  }
}

// BatchDeleteImage by tag removes only the tag when the image carries other tags, and the image
// when the tag was its last. Every application image also carries its app- tag, so this leaves the
// image to the application rule.
export async function removeLiveImageTag({ ecrClient, repositoryName, deploymentName }) {
  const { BatchDeleteImageCommand } = await import("@aws-sdk/client-ecr");
  const tag = liveImageTag(deploymentName);
  const result = await ecrClient.send(new BatchDeleteImageCommand({ repositoryName, imageIds: [{ imageTag: tag }] }));
  if (result.imageIds?.length) return { repositoryName, tag, status: "removed" };
  const failure = result.failures?.[0];
  if (!failure || failure.failureCode === "ImageNotFound" || failure.failureCode === "ImageTagDoesNotMatchDigest") {
    return { repositoryName, tag, status: "absent" };
  }
  throw new Error(`${repositoryName}:${tag} was not removed: ${failure.failureCode} ${failure.failureReason || ""}`.trim());
}
