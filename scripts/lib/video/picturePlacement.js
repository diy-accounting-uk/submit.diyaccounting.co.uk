// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// scripts/lib/video/picturePlacement.js
//
// Pure placement arithmetic for a "picture" step: where the whole picture stands in the frame, and where it goes when the
// camera moves to one part of it. Boxes are in CSS pixels; a zoom rectangle is in the picture's own pixels.

// The strip above the picture that the chapter label and the headline tag stand in.
export const PICTURE_TOP_STRIP_PX = 120;
const ZOOM_MARGIN_PX = 28;

function fit(size, area) {
  const scale = Math.min(area.width / size.width, area.height / size.height);
  const width = size.width * scale;
  const height = size.height * scale;
  return { scale, width, height, left: area.left + (area.width - width) / 2, top: area.top + (area.height - height) / 2 };
}

/**
 * @param {{width: number, height: number}} size - the picture's own size
 * @param {{width: number, height: number}} viewport
 * @param {{x: number, y: number, width: number, height: number}} [zoom]
 * @returns {{whole: Object, target: Object, shown: Object}} boxes {left, top, width, height}: the picture when it is shown
 *   whole, the picture where the step leaves it, and the part of the frame that the step is about
 */
export function placePicture(size, viewport, zoom) {
  const boxOf = ({ left, top, width, height }) => ({ left, top, width, height });
  const centred = fit(size, { left: 0, top: 0, ...viewport });
  const strip = PICTURE_TOP_STRIP_PX;
  const belowStrip = { left: 0, top: strip, width: viewport.width, height: viewport.height - strip };
  const whole = boxOf(centred.top >= strip ? centred : fit(size, belowStrip));
  if (!zoom) return { whole, target: whole, shown: whole };
  if (zoom.x + zoom.width > size.width || zoom.y + zoom.height > size.height) {
    throw new Error(`the zoom rectangle ${JSON.stringify(zoom)} goes past the edge of the picture, which is ${size.width}x${size.height}`);
  }
  const shown = fit(zoom, {
    left: ZOOM_MARGIN_PX,
    top: strip,
    width: viewport.width - 2 * ZOOM_MARGIN_PX,
    height: viewport.height - strip - ZOOM_MARGIN_PX,
  });
  const { scale } = shown;
  const target = {
    left: shown.left - zoom.x * scale,
    top: shown.top - zoom.y * scale,
    width: size.width * scale,
    height: size.height * scale,
  };
  return { whole, target, shown: boxOf(shown) };
}
