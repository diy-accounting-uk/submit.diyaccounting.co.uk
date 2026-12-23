// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// Renders one of the six video pages (the index, or one of the five area pages) from
// videos/publish.json. Each page's own inline script calls renderVideoPage() with its mode
// and, for an area page, its group — this module holds the one copy of the markup and the
// manifest handling that all six pages share.

import {
  walkthroughElement,
  wireWalkthrough,
  openSceneFromHash,
  sceneForHash,
  sceneAnchor,
  videoEmbedIframe,
  videoPosterSrc,
  VIDEO_POSTER_WIDTH,
  VIDEO_POSTER_HEIGHT,
} from "./video-walkthrough.js";
import { fetchActivityListing } from "../lib/services/content-listing.js";
import { videoHeading } from "../lib/guide-journeys.js";

const MANIFEST_URL = "videos/publish.json";

export const GROUP_LABELS = {
  "vat": "VAT",
  "itsa": "Self Assessment (sandbox)",
  "account": "Account and passes",
  "companies-house": "Companies House",
  "accounting": "How to do your accounts",
};

export const AREA_PAGES = {
  "vat": "videos-hmrc-vat.html",
  "itsa": "videos-hmrc-itsa.html",
  "account": "videos-account.html",
  "companies-house": "videos-ch.html",
  "accounting": "videos-accounting.html",
};

// The index shows only these, one per area, in this order; every other published video shows
// on its area page only.
export const FEATURED_IDS = ["submit-return", "itsa-quarterly-update", "sign-in", "file-confirmation-statement"];

function areaPageForGroup(group) {
  return AREA_PAGES[group] ?? "videos.html";
}

// Buckets videos by their publish.json "group", one bucket per group in the order the group
// first appears, videos within a bucket kept in publish.json order.
function groupVideos(videos) {
  const order = [];
  const byGroup = new Map();
  for (const video of videos) {
    const key = video.group ?? "";
    if (!byGroup.has(key)) {
      byGroup.set(key, []);
      order.push(key);
    }
    byGroup.get(key).push(video);
  }
  return order.map((key) => ({ key, label: GROUP_LABELS[key] ?? key, videos: byGroup.get(key) }));
}

// A group's own heading and link list, as real DOM elements (never innerHTML) so a title
// carrying markup-like characters can never be reinterpreted as markup.
function contentsGroupElements(group) {
  const heading = document.createElement("h3");
  heading.textContent = group.label;
  const list = document.createElement("ul");
  list.replaceChildren(
    ...group.videos.map((video) => {
      const link = document.createElement("a");
      link.href = areaLinkHref(video);
      link.textContent = videoHeading(video.title);
      const item = document.createElement("li");
      item.append(link);
      return item;
    }),
  );
  return [heading, list];
}

// A YouTube description opens with a line that sends the viewer to the video's page on this site.
const CALL_TO_ACTION_LINE = /^Do this now: \S+\s*/;

// The first two sentences of a description after its call to action, split on a full stop followed by whitespace.
function firstTwoSentences(description) {
  const sentences = String(description ?? "")
    .replace(CALL_TO_ACTION_LINE, "")
    .split(/(?<=\.)\s+/)
    .filter(Boolean);
  return sentences.slice(0, 2).join(" ");
}

// The text as nodes, with each web address in it a link whose text is the address. The full stop or
// comma that ends the sentence or the clause is not part of the address.
function textWithLinks(text) {
  return text.split(/(https:\/\/\S*[^\s.,;:)])/).map((part, index) => {
    if (index % 2 === 0) return document.createTextNode(part);
    const link = document.createElement("a");
    link.href = part;
    link.target = "_blank";
    link.rel = "noopener";
    link.textContent = part;
    return link;
  });
}

// A relative link to the video's own section, valid from any of the six pages.
function areaLinkHref(video) {
  return `${areaPageForGroup(video.group)}#${video.id}`;
}

// The absolute, shareable URL for one scene of a video's walkthrough, on the video's area page.
function sceneShareLink(video, scene) {
  return new URL(`${areaPageForGroup(video.group)}#${sceneAnchor(video, scene)}`, window.location.href).toString();
}

// The absolute, shareable URL for a video, always its area page even when read from the index
// or from another area page — so a copied link and a YouTube description link keep working.
function shareLink(video) {
  return new URL(areaLinkHref(video), window.location.href).toString();
}

function sectionElement(video) {
  const section = document.createElement("section");
  section.className = "video-section";
  section.id = video.id;
  section.dataset.videoId = video.videoId;

  const heading = document.createElement("h2");
  heading.textContent = videoHeading(video.title);
  const summary = document.createElement("p");
  summary.append(...textWithLinks(firstTwoSentences(video.description)));

  const frame = document.createElement("div");
  frame.className = "video-frame";
  const facade = document.createElement("button");
  facade.type = "button";
  facade.className = "video-facade";
  facade.dataset.videoId = video.videoId;
  facade.setAttribute("aria-label", `Play video: ${videoHeading(video.title)}`);
  const poster = document.createElement("img");
  poster.src = videoPosterSrc(video.id);
  poster.alt = "";
  poster.loading = "lazy";
  poster.width = VIDEO_POSTER_WIDTH;
  poster.height = VIDEO_POSTER_HEIGHT;
  const playIcon = document.createElement("span");
  playIcon.className = "video-facade-play";
  playIcon.setAttribute("aria-hidden", "true");
  facade.append(poster, playIcon);
  facade.addEventListener("click", () => {
    const iframe = videoEmbedIframe(video.videoId, videoHeading(video.title));
    facade.replaceWith(iframe);
    iframe.focus();
  });
  frame.append(facade);

  const share = document.createElement("div");
  share.className = "video-share";
  const link = document.createElement("a");
  link.className = "video-link";
  link.href = areaLinkHref(video);
  link.textContent = "Link to this video";
  link.setAttribute("aria-label", `Link to this video: ${videoHeading(video.title)}`);
  const button = document.createElement("button");
  button.type = "button";
  button.className = "btn btn-small copy-link";
  button.dataset.target = video.id;
  button.textContent = "Copy link";
  button.setAttribute("aria-label", `Copy link: ${videoHeading(video.title)}`);
  const copied = document.createElement("span");
  copied.className = "copied";
  copied.hidden = true;
  copied.textContent = "Copied";
  share.append(link, button, copied);

  section.append(heading, summary, frame, share);
  const walkthrough = walkthroughElement(video);
  if (walkthrough) section.append(walkthrough);
  return section;
}

function messageElement(text) {
  const message = document.createElement("p");
  message.className = "service-description";
  message.textContent = text;
  return message;
}

function wireCopyButtons(container, videosById) {
  container.querySelectorAll("button.copy-link").forEach((button) => {
    button.addEventListener("click", async () => {
      const id = button.getAttribute("data-target");
      const video = videosById.get(id);
      const link = video ? shareLink(video) : window.location.href;
      const copied = button.parentElement.querySelector(".copied");
      try {
        await navigator.clipboard.writeText(link);
        copied.hidden = false;
        setTimeout(() => {
          copied.hidden = true;
        }, 2000);
      } catch {
        window.prompt("Copy this link", link);
      }
    });
  });
}

// A hash naming a video on this page scrolls to it; a hash naming one of its walkthrough scenes
// opens the walkthrough and that scene. On the index, a hash naming a video (or a scene of a
// video) that is published but not featured there has no section to scroll to, so it redirects
// to the video's own area page instead of landing on an empty page.
function handleHash(mode, videos, pageVideos, walkthrough) {
  if (!window.location.hash) return;
  const id = window.location.hash.slice(1);
  if (openSceneFromHash(window.location.hash, pageVideos, walkthrough)) return;
  if (pageVideos.some((video) => video.id === id)) {
    const target = document.getElementById(id);
    if (target) target.scrollIntoView();
    return;
  }
  if (mode !== "index") return;
  const video = videos.find((v) => v.id === id) ?? sceneForHash(window.location.hash, videos)?.video;
  if (video) window.location.replace(`${areaPageForGroup(video.group)}#${id}`);
}

export async function renderVideoPage({ mode, group }) {
  const container = document.getElementById("videoList");
  const navContents = document.getElementById("videoContents");
  let manifest;
  try {
    const response = await fetch(MANIFEST_URL);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    manifest = await response.json();
  } catch (err) {
    if (navContents) navContents.hidden = true;
    container.replaceChildren(messageElement("The video list could not be loaded."));
    console.error("[video-pages.js] manifest load failed:", err);
    return;
  }
  const isListed = await fetchActivityListing();
  const videos = (manifest.videos || []).filter((v) => v && v.videoId).filter((v) => isListed(v.catalogueActivity));
  if (videos.length === 0) {
    if (navContents) navContents.hidden = true;
    container.replaceChildren(messageElement("No videos are published yet."));
    return;
  }

  if (navContents) {
    const groupsContainer = navContents.querySelector(".video-contents-groups");
    groupsContainer.replaceChildren(...groupVideos(videos).flatMap(contentsGroupElements));
  }

  const pageVideos = mode === "area" ? videos.filter((v) => v.group === group) : videos.filter((v) => FEATURED_IDS.includes(v.id));

  if (pageVideos.length === 0) {
    container.replaceChildren(messageElement("No videos are published yet."));
  } else {
    container.replaceChildren(...pageVideos.map(sectionElement));
  }

  const videosById = new Map(videos.map((video) => [video.id, video]));
  wireCopyButtons(container, videosById);

  const walkthrough = wireWalkthrough(container, videosById, sceneShareLink);
  // A hash arriving before the sections existed has nothing to scroll to; act on it now.
  handleHash(mode, videos, pageVideos, walkthrough);
}
