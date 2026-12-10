"use strict";

const spiralGeometry = (() => {
  const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
  const radians = Math.PI / 180;
  const turn = 2 * Math.PI;

  function smooth(value) {
    const t = clamp(value, 0, 1);
    return t * t * (3 - 2 * t);
  }

  const momentRadius = 1 / 15;
  const initialRadius = 1;
  const pitch = 2;

  function strengthAt(span, time) {
    if (span.point) return smooth(1 - Math.abs(time - span.start) / momentRadius);
    const duration = span.end - span.start;
    if (time < span.start || time > span.end || duration <= 0) return 0;
    const progress = (time - span.start) / duration;
    // Let the whole span build toward its strongest point rather than holding a thick plateau.
    return span.ongoing ? smooth(progress) : smooth(2 * Math.min(progress, 1 - progress));
  }

  function widthAt(entries, time) {
    let rating = 0;
    for (const { span, significance } of entries) {
      rating = Math.max(rating, strengthAt(span, time) * significance);
    }
    return lifeAnalysis.strokeWidth(rating);
  }

  function boundaries(time, birthAngle, width) {
    const angle = turn * (time + birthAngle);
    const radius = radiusAt(time);
    const sine = Math.sin(angle);
    const cosine = Math.cos(angle);
    const x = radius * sine;
    const y = -radius * cosine;
    const dx = pitch * sine + turn * radius * cosine;
    const dy = -pitch * cosine + turn * radius * sine;
    const scale = width / (2 * Math.hypot(dx, dy));
    return [[x - dy * scale, y + dx * scale], [x + dy * scale, y - dx * scale]];
  }

  function midpoint([x1, y1], [x2, y2]) {
    return [(x1 + x2) / 2, (y1 + y2) / 2];
  }

  function samplesFor(end, entries) {
    const count = Math.ceil(end * 72);
    const times = new Set(Array.from({ length: count + 1 }, (_, index) => end * index / count));
    for (const { span } of entries) {
      const edges = span.point ? [span.start - momentRadius, span.start, span.start + momentRadius]
        : [span.start, (span.start + span.end) / 2, span.end];
      for (const time of edges) {
        if (time > 0 && time < end) times.add(time);
      }
    }
    return [...times].sort((first, second) => first - second);
  }

  const radiusAt = (time) => initialRadius + pitch * time;
  const extentFor = (present) => Math.max(5, (radiusAt(present) + 1.8) / 0.74);

  function sample(clock, entries, extent = extentFor(clock.present)) {
    return samplesFor(clock.present, entries).map((time) => {
      const edges = boundaries(time, clock.birthAngle, widthAt(entries, time))
        .map(([x, y]) => [x / extent, y / extent]);
      return { height: time / clock.present - 0.5, edges, center: midpoint(...edges) };
    });
  }

  function projector(pitch, heading, magnification, depthScale) {
    const pitchCos = Math.cos(pitch * radians);
    const pitchSin = Math.sin(pitch * radians);
    const headingCos = Math.cos(heading * radians) * magnification;
    const headingSin = Math.sin(heading * radians) * magnification;
    return (x, y, height) => {
      const side = x * headingCos - y * headingSin;
      const forward = x * headingSin + y * headingCos;
      const vertical = height * magnification;
      const perspective = 1 / (1 - (forward * pitchSin + vertical * pitchCos) * depthScale);
      return [side * perspective, (forward * pitchCos - vertical * pitchSin) * perspective];
    };
  }

  function bandPaths(samples, project, rise, lift) {
    const outer = [];
    const inner = [];
    const centerline = [];
    const projectedPair = (point, z) => {
      const [x, y] = project(point[0], point[1], z);
      return `${x.toFixed(4)} ${y.toFixed(4)}`;
    };
    // Fan out the turns during the morph so they do not stack on one dark seam.
    const separation = 0.95 * lift * (1 - lift);
    for (const { height, edges, center } of samples) {
      const z = height * rise + separation * (height * height - 0.25);
      outer.push(projectedPair(edges[0], z));
      inner.push(projectedPair(edges[1], z));
      centerline.push(projectedPair(center, z));
    }
    return {
      band: outer.length ? `M${outer.join("L")}L${inner.reverse().join("L")}Z` : "",
      center: centerline.length ? `M${centerline.join("L")}` : "",
    };
  }

  return { radiusAt, extentFor, sample, projector, bandPaths };
})();
