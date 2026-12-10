"use strict";

(() => {
  const settings = Object.freeze({
    tilt: 54,
    distance: 2.35,
    perspective: 0.62,
    follow: 12,
    easing: 7,
    duration: 1250,
  });
  const byId = (id) => document.getElementById(id);
  const viewer = byId("map-viewer");
  const surface = byId("orbit-surface");
  const spiral = byId("spiral");
  const bandPath = byId("spiral-line");
  const centerPath = byId("spiral-center");
  const monthLabels = byId("month-labels");
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const fullTurn = 360;
  const standingTilt = 76;
  const referenceDistance = 2.6;
  const radians = Math.PI / 180;
  const bound = (value, min, max) => Math.min(max, Math.max(min, value));
  const centeredPointer = { x: 0, y: 0 };
  if (japaneseInterviewMenu) monthLabels.setAttribute("lang", "ja");
  const labels = months.map((month, index) => {
    const label = document.createElementNS(monthLabels.namespaceURI, "text");
    const angle = (index + 1) / 12 * 2 * Math.PI;
    label.textContent = japaneseInterviewMenu ? `${index + 1}月` : month;
    label.setAttribute("text-anchor", "middle");
    label.setAttribute("dominant-baseline", "central");
    monthLabels.append(label);
    return { label, x: 0.85 * Math.sin(angle), y: -0.85 * Math.cos(angle) };
  });
  let size = 0;
  let scrollAngle = 0;
  let scrollTarget = 0;
  let pageY = window.scrollY;
  let lastWheel = -Infinity;
  let pointer = centeredPointer;
  let eased = centeredPointer;
  let animationFrame = null;
  let lastFrame = null;
  let liftProgress = 0;
  let liftMotion = null;
  let lastDrawing = null;
  function drawCamera() {
    const lift = liftProgress ** 3 * (liftProgress * (6 * liftProgress - 15) + 10);
    const pitch = bound(settings.tilt + eased.y * settings.follow + lift * 17, 0, standingTilt);
    const heading = (scrollAngle + eased.x * settings.follow) % fullTurn;
    const magnification = referenceDistance / settings.distance;
    const depth = cameraDepth();
    if (!size) return;

    const project = spiralGeometry.projector(pitch, heading, magnification, size / (2 * depth));
    const rise = lift * 1.2;
    const samples = spiralSamples();
    const pose = `${pitch}|${heading}|${magnification}|${size / depth}|${rise}`;
    // The same paths and stroke are projected at every height, including the flat view.
    if (lastDrawing?.samples !== samples || lastDrawing.pose !== pose) {
      const paths = spiralGeometry.bandPaths(samples, project, rise, lift);
      bandPath.setAttribute("d", paths.band);
      centerPath.setAttribute("d", paths.center);
      lastDrawing = { samples, pose };
    }
    for (const { label, x, y } of labels) {
      const [left, top] = project(x, y, rise / 2);
      label.setAttribute("x", left.toFixed(5));
      label.setAttribute("y", top.toFixed(5));
    }
  }

  function cameraDepth() {
    return Math.max(size * 0.9, size * settings.distance / (2.5 * settings.perspective));
  }

  spiral.addEventListener("spiral-update", drawCamera);

  function measure() {
    const { width, height } = surface.getBoundingClientRect();
    size = Math.min(width, height);
    viewer.style.setProperty("--camera-size", `${size}px`);
    monthLabels.setAttribute("font-size", Math.max(0.035, 14 / Math.max(size, 1)));
    drawCamera();
  }
  new ResizeObserver(measure).observe(surface);

  function approach(current, target, fraction, threshold) {
    return Math.abs(target - current) < threshold ? target : current + (target - current) * fraction;
  }

  function animateCamera(time) {
    animationFrame = null;
    const elapsed = lastFrame === null ? 1 / 60 : Math.min(0.05, (time - lastFrame) / 1000);
    lastFrame = time;
    const fraction = 1 - Math.exp(-settings.easing * elapsed);
    eased = { x: approach(eased.x, pointer.x, fraction, 0.002), y: approach(eased.y, pointer.y, fraction, 0.002) };
    scrollAngle = approach(scrollAngle, scrollTarget, 1 - Math.exp(-4.2 * elapsed), 0.025);
    if (liftMotion) {
      const progress = timeFraction(liftMotion, time);
      liftProgress = liftMotion.from + (liftMotion.to - liftMotion.from) * progress;
      if (progress === 1) liftMotion = null;
    }
    drawCamera();
    if (liftMotion || eased.x !== pointer.x || eased.y !== pointer.y || scrollAngle !== scrollTarget) {
      animationFrame = requestAnimationFrame(animateCamera);
    } else {
      lastFrame = null;
    }
  }

  function queueCamera() {
    if (motion.matches) {
      cancelAnimationFrame(animationFrame);
      animationFrame = null;
      lastFrame = null;
      eased = pointer;
      scrollAngle = scrollTarget;
      if (liftMotion) {
        liftProgress = liftMotion.to;
        liftMotion = null;
      }
      drawCamera();
    } else if (animationFrame === null) {
      animationFrame = requestAnimationFrame(animateCamera);
    }
  }

  function followPointer(target = centeredPointer, immediately = false) {
    pointer = target;
    if (immediately) eased = pointer;
    queueCamera();
  }

  function glide(horizontal) {
    scrollTarget += bound(horizontal * 0.16, -42, 42);
    queueCamera();
  }

  function canHover(event) {
    return (event.pointerType === "mouse" || event.pointerType === "pen") && event.buttons === 0;
  }

  function overSpiral(clientX, clientY) {
    const radius = flatSpiralRadius();
    if (!radius || !size) return false;
    const { left, top, width, height } = surface.getBoundingClientRect();
    const x = (clientX - left - width / 2) * 2 / size;
    const y = (clientY - top - height / 2) * 2 / size;
    const pitch = settings.tilt * radians;
    const depthScale = Math.sin(pitch) * size / (2 * cameraDepth());

    // Use the flat outline as a stable hover target while the spiral rises under the pointer.
    const divisor = Math.cos(pitch) + y * depthScale;
    if (divisor <= 0) return false;
    const forward = y / divisor;
    const side = x * (1 - forward * depthScale);
    const magnification = referenceDistance / settings.distance;
    return Math.hypot(side, forward) <= (radius + 0.04) * magnification;
  }

  function moveLift(to, duration = settings.duration * Math.abs(to - liftProgress)) {
    if (motion.matches || !duration || to === liftProgress) {
      liftProgress = to;
      liftMotion = null;
    } else if (liftMotion?.to !== to) {
      liftMotion = { from: liftProgress, to, start: performance.now(), duration };
    }
    queueCamera();
  }

  function timeFraction({ start, duration }, time) {
    return bound((time - start) / duration, 0, 1);
  }

  function hoverSpiral(event) {
    if (motion.matches || !canHover(event)) return;
    moveLift(overSpiral(event.clientX, event.clientY) ? 1 : 0);
  }

  surface.addEventListener("pointerenter", hoverSpiral);
  surface.addEventListener("pointerleave", () => {
    moveLift(0);
    followPointer();
  });
  surface.addEventListener("pointermove", (event) => {
    if (motion.matches || !canHover(event)) return;
    hoverSpiral(event);
    const { left, top, width, height } = surface.getBoundingClientRect();
    followPointer({
      x: bound(2 * (event.clientX - left) / width - 1, -1, 1),
      y: bound(2 * (event.clientY - top) / height - 1, -1, 1),
    });
  });
  window.addEventListener("wheel", (event) => {
    if (motion.matches || event.ctrlKey || event.target.closest("textarea")) return;
    lastWheel = performance.now();
    glide((event.deltaX || event.deltaY) * (event.deltaMode === 0 ? 1 : event.deltaMode === 1 ? 16 : window.innerHeight));
  }, { passive: true });
  window.addEventListener("scroll", () => {
    const difference = window.scrollY - pageY;
    pageY = window.scrollY;
    if (!motion.matches && performance.now() - lastWheel > 180 && difference) glide(difference);
  }, { passive: true });
  motion.addEventListener("change", () => {
    moveLift(0);
    followPointer(centeredPointer, true);
  });
  drawCamera();
})();
