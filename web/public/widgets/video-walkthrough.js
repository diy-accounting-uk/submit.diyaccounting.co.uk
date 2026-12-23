// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// The walkthrough under an embedded video: a twistie of scene thumbnails, a lights-down overlay
// that shows one scene full size with its text, and a share action that carries the scene's
// text, a link to the scene on this site and the YouTube link at that moment. The data is the
// "walkthrough" array of the video's entry in videos/publish.json.

const YOUTUBE_SHORT_BASE = "https://youtu.be/";
const EMBED_BASE = "https://www.youtube-nocookie.com/embed/";
const COPIED_MS = 2500;

// The poster a facade shows, served by this site from the video's thumbnail
// (scripts/build-video-thumbnails.mjs writes it), so the page asks nothing of YouTube before play.
export const VIDEO_POSTER_DIR = "videos/posters";
export const VIDEO_POSTER_WIDTH = 640;
export const VIDEO_POSTER_HEIGHT = 360;

/** The poster of a video by its publish.json id, as a path relative to the site's root. */
export function videoPosterSrc(id) {
  return `${VIDEO_POSTER_DIR}/${encodeURIComponent(id)}.jpg`;
}

// The player of a video. A page shows a facade (the poster and a play button) and makes the player
// only when the reader presses play, so nothing loads from YouTube before then; autoplay makes
// that one press start the video.
export function videoEmbedIframe(videoId, title) {
  const iframe = document.createElement("iframe");
  iframe.src = `${EMBED_BASE}${encodeURIComponent(videoId)}?autoplay=1`;
  iframe.title = title;
  iframe.allow = "autoplay; accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";
  iframe.referrerPolicy = "strict-origin-when-cross-origin";
  iframe.allowFullscreen = true;
  return iframe;
}

// How long a pressed facade waits for the list before the reader goes to the video's own address.
const LIST_WAIT_MS = 8000;

const facadeOf = (event) => (event.target instanceof Element ? event.target.closest(".video-facade[data-video]") : null);

// Swaps each facade inside root for the player of its video's current recording when pressed. The facade names the
// video in data-video, and the list gives the recording; the list is read when the pointer or the focus comes to a
// facade. A video that the list does not give in time opens at its own address.
export function wireVideoFacades(root) {
  let list = null;
  const readList = () => {
    list ??= fetch("/videos/publish.json")
      .then((response) => (response.ok ? response.json() : null))
      .catch(() => null)
      .then((answer) => {
        if (!answer) list = null;
        return answer;
      });
    return list;
  };
  for (const approach of ["pointerover", "focusin"]) root.addEventListener(approach, (event) => facadeOf(event) && readList());

  root.addEventListener("click", async (event) => {
    const facade = facadeOf(event);
    if (!facade || facade.getAttribute("aria-busy") === "true") return;
    facade.setAttribute("aria-busy", "true");
    const late = new Promise((resolve) => setTimeout(resolve, LIST_WAIT_MS, null));
    const answer = await Promise.race([readList(), late]);
    const videoId = answer?.videos?.find((video) => video.id === facade.dataset.video)?.videoId;
    if (!videoId) {
      facade.removeAttribute("aria-busy");
      window.location.assign(`/watch/${encodeURIComponent(facade.dataset.video)}`);
      return;
    }
    const iframe = videoEmbedIframe(videoId, facade.dataset.videoTitle ?? "");
    // A reader who went on to another control in the wait keeps their place.
    const isReaderHere = [facade, document.body].includes(document.activeElement);
    facade.replaceWith(iframe);
    if (isReaderHere) iframe.focus();
  });
}

// A split scene's frames are told apart by step: `<scene id>-<step>`.
export function sceneKey(scene) {
  return scene.step === undefined ? scene.scene : `${scene.scene}-${scene.step}`;
}

export function sceneAnchor(video, scene) {
  return `${video.id}-${sceneKey(scene)}`;
}

export function youtubeLink(video, scene) {
  return `${YOUTUBE_SHORT_BASE}${encodeURIComponent(video.videoId)}?t=${Math.max(0, Math.floor(scene.startSeconds))}`;
}

export function hasWalkthrough(video) {
  return Array.isArray(video.walkthrough) && video.walkthrough.length > 0;
}

// The video and scene a location hash names (`<video id>-<scene id>`), or null.
export function sceneForHash(hash, videos) {
  const anchor = String(hash ?? "").replace(/^#/, "");
  for (const video of videos) {
    if (!hasWalkthrough(video)) continue;
    const scene = video.walkthrough.find((s) => sceneAnchor(video, s) === anchor);
    if (scene) return { video, scene };
  }
  return null;
}

function el(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function button(className, label) {
  const element = el("button", className, label);
  element.type = "button";
  return element;
}

function thumbButton(video, scene) {
  const open = button("walkthrough-thumb", "");
  open.dataset.videoId = video.id;
  open.dataset.scene = sceneKey(scene);
  open.setAttribute("aria-label", `View full size: ${scene.headline}`);
  const image = document.createElement("img");
  image.dataset.src = scene.thumb;
  image.alt = "";
  image.loading = "lazy";
  image.width = 480;
  image.height = 270;
  open.append(image);
  return open;
}

// A video waiting for its recording lists its scene script's steps as text: it has no frame and
// no second of the new recording to share.
function textSceneItem(video, scene) {
  const item = el("li", "walkthrough-item");
  item.id = sceneAnchor(video, scene);
  item.append(el("h3", "walkthrough-headline", scene.headline), el("p", "walkthrough-caption", scene.instruction ?? scene.caption));
  return item;
}

function sceneItem(video, scene) {
  if (video.awaitingRecording) return textSceneItem(video, scene);
  const item = el("li", "walkthrough-item");
  item.id = sceneAnchor(video, scene);

  // A scene whose picture repeats the scene before it has no thumbnail of its own.
  const thumbnail = scene.thumb ? [thumbButton(video, scene)] : [];

  const heading = el("h3", "walkthrough-headline", scene.headline);
  const caption = el("p", "walkthrough-caption", scene.caption);

  const actions = el("div", "walkthrough-actions");
  const share = button("btn btn-small walkthrough-share", "Share");
  share.dataset.videoId = video.id;
  share.dataset.scene = sceneKey(scene);
  share.setAttribute("aria-label", `Share: ${scene.headline}`);
  const status = el("span", "walkthrough-status");
  status.setAttribute("role", "status");
  actions.append(share, status);

  item.append(...thumbnail, heading, caption, actions);
  return item;
}

// The twistie for one video; null when the video has no walkthrough data.
export function walkthroughElement(video) {
  if (!hasWalkthrough(video)) return null;
  const details = el("details", "walkthrough");
  details.id = `${video.id}-walkthrough`;
  const count = video.walkthrough.length;
  const pictures = video.awaitingRecording ? "" : ", with screenshots";
  details.append(el("summary", "", `Walkthrough: ${count} ${count === 1 ? "step" : "steps"}${pictures}`));
  const list = el("ol", "walkthrough-list");
  list.append(...video.walkthrough.map((scene) => sceneItem(video, scene)));
  details.append(list);
  // The thumbnails download when the twistie first opens, so a closed twistie adds no image weight.
  details.addEventListener("toggle", () => {
    if (!details.open) return;
    for (const image of list.querySelectorAll("img[data-src]")) {
      image.src = image.dataset.src;
      image.removeAttribute("data-src");
    }
  });
  return details;
}

function overlayElement() {
  const dialog = document.createElement("dialog");
  dialog.className = "walkthrough-overlay";
  dialog.setAttribute("aria-labelledby", "walkthroughOverlayHeading");

  const bar = el("div", "walkthrough-overlay-bar");
  const position = el("span", "walkthrough-overlay-position");
  const close = button("btn btn-small walkthrough-close", "Close");
  close.autofocus = true;
  bar.append(position, close);

  const image = document.createElement("img");
  image.className = "walkthrough-overlay-image";
  image.alt = "";
  const heading = el("h2", "walkthrough-overlay-heading");
  heading.id = "walkthroughOverlayHeading";
  const caption = el("p", "walkthrough-overlay-caption");

  const actions = el("div", "walkthrough-overlay-actions");
  const previous = button("btn btn-small walkthrough-previous", "Previous");
  const next = button("btn btn-small walkthrough-next", "Next");
  const share = button("btn btn-small walkthrough-share-overlay", "Share");
  const status = el("span", "walkthrough-status");
  status.setAttribute("role", "status");
  actions.append(previous, next, share, status);

  dialog.append(bar, image, heading, caption, actions);
  return dialog;
}

function flashStatus(statusElement, text) {
  statusElement.textContent = text;
  setTimeout(() => {
    if (statusElement.textContent === text) statusElement.textContent = "";
  }, COPIED_MS);
}

// Shares through the device's share sheet when there is one, otherwise copies the same text to
// the clipboard and says "Copied" in the given live region.
async function shareScene({ video, scene, siteUrl, statusElement }) {
  const youtubeUrl = youtubeLink(video, scene);
  const title = `${video.title}: ${scene.headline}`;
  const text = `${scene.caption}\nWatch this moment: ${youtubeUrl}`;
  if (typeof navigator.share === "function") {
    try {
      await navigator.share({ title, text, url: siteUrl });
    } catch (error) {
      if (error?.name !== "AbortError") flashStatus(statusElement, "Could not share");
    }
    return;
  }
  const clipboardText = `${title}\n${scene.caption}\n${siteUrl}\nWatch this moment: ${youtubeUrl}`;
  try {
    await navigator.clipboard.writeText(clipboardText);
    flashStatus(statusElement, "Copied");
  } catch {
    window.prompt("Copy this link", clipboardText);
  }
}

// Wires the twisties already rendered inside container. siteUrlFor(video, scene) gives the
// absolute link to a scene on this site. Returns { openScene(videoId, sceneId) }.
export function wireWalkthrough(container, videosById, siteUrlFor) {
  const overlay = overlayElement();
  document.body.append(overlay);
  const parts = {
    position: overlay.querySelector(".walkthrough-overlay-position"),
    image: overlay.querySelector(".walkthrough-overlay-image"),
    heading: overlay.querySelector(".walkthrough-overlay-heading"),
    caption: overlay.querySelector(".walkthrough-overlay-caption"),
    previous: overlay.querySelector(".walkthrough-previous"),
    next: overlay.querySelector(".walkthrough-next"),
    share: overlay.querySelector(".walkthrough-share-overlay"),
    close: overlay.querySelector(".walkthrough-close"),
    status: overlay.querySelector(".walkthrough-status"),
  };
  let current = null;
  let opener = null;

  function show(video, index) {
    const scene = video.walkthrough[index];
    current = { video, index };
    parts.image.src = scene.full;
    parts.heading.textContent = scene.headline;
    parts.caption.textContent = scene.caption;
    parts.position.textContent = `${video.title}: step ${index + 1} of ${video.walkthrough.length}`;
    parts.previous.disabled = index === 0;
    parts.next.disabled = index === video.walkthrough.length - 1;
    parts.status.textContent = "";
  }

  function step(delta) {
    if (!current) return;
    const index = current.index + delta;
    if (index < 0 || index >= current.video.walkthrough.length) return;
    const focused = document.activeElement;
    show(current.video, index);
    if ((focused === parts.previous || focused === parts.next) && focused.disabled) {
      (focused === parts.previous ? parts.next : parts.previous).focus();
    }
  }

  function openScene(videoId, sceneId, openerElement = null) {
    const video = videosById.get(videoId);
    const index = video?.walkthrough?.findIndex((s) => sceneKey(s) === sceneId) ?? -1;
    if (index < 0) return false;
    const itemId = CSS.escape(`${video.id}-${sceneId}`);
    opener = openerElement ?? container.querySelector(`#${itemId} .walkthrough-thumb`);
    show(video, index);
    if (!overlay.open) overlay.showModal();
    return true;
  }

  container.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    const thumb = target?.closest(".walkthrough-thumb");
    if (thumb) {
      openScene(thumb.dataset.videoId, thumb.dataset.scene, thumb);
      return;
    }
    const share = target?.closest(".walkthrough-share");
    if (share) {
      const video = videosById.get(share.dataset.videoId);
      const scene = video?.walkthrough?.find((s) => sceneKey(s) === share.dataset.scene);
      if (scene) shareScene({ video, scene, siteUrl: siteUrlFor(video, scene), statusElement: share.nextElementSibling });
    }
  });

  parts.close.addEventListener("click", () => overlay.close());
  parts.previous.addEventListener("click", () => step(-1));
  parts.next.addEventListener("click", () => step(1));
  parts.share.addEventListener("click", () => {
    if (!current) return;
    const scene = current.video.walkthrough[current.index];
    shareScene({ video: current.video, scene, siteUrl: siteUrlFor(current.video, scene), statusElement: parts.status });
  });
  overlay.addEventListener("keydown", (event) => {
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      step(-1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      step(1);
    }
  });
  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) overlay.close();
  });
  overlay.addEventListener("close", () => {
    if (opener?.isConnected) opener.focus();
    opener = null;
    current = null;
  });

  return { openScene };
}

// Opens the twistie of the video a scene hash names, scrolls to the scene and opens it in the
// overlay. Returns true when the hash named a scene on this page.
export function openSceneFromHash(hash, videos, controller) {
  const found = sceneForHash(hash, videos);
  if (!found) return false;
  const details = document.getElementById(`${found.video.id}-walkthrough`);
  if (!details) return false;
  details.open = true;
  document.getElementById(sceneAnchor(found.video, found.scene))?.scrollIntoView();
  return controller.openScene(found.video.id, sceneKey(found.scene));
}
