"use strict";

(() => {
  const defaults = Object.freeze({
    tilt: 54,
    orbit: 0,
    distance: 2.35,
    perspective: 0.62,
    follow: 12,
    easing: 7,
    duration: 1250,
    months: true,
  });
  const settings = { ...defaults };
  const byId = (id) => document.getElementById(id);
  const slot = byId("viewer-slot");
  const viewer = byId("map-viewer");
  const surface = byId("orbit-surface");
  const frame = byId("camera-frame");
  const spiral = byId("spiral");
  const bandPath = byId("spiral-line");
  const centerPath = byId("spiral-center");
  const dialog = byId("expanded-view");
  const expand = byId("expand-view");
  const close = byId("close-view");
  const reset = byId("reset-view");
  const overhead = byId("overhead-view");
  const pinLift = byId("pin-lift");
  const stand = byId("stand-view");
  const monthLabels = byId("month-labels");
  const hint = byId("orbit-hint");
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const fullTurn = 360;
  const standingTilt = 76;
  const referenceDistance = 2.6;
  const radians = Math.PI / 180;
  const bound = (value, min, max) => Math.min(max, Math.max(min, value));
  const centeredPointer = { x: 0, y: 0 };
  const labels = months.map((month, index) => {
    const label = document.createElementNS(monthLabels.namespaceURI, "text");
    const angle = (index + 1) / 12 * 2 * Math.PI;
    label.textContent = month;
    label.setAttribute("text-anchor", "middle");
    label.setAttribute("dominant-baseline", "central");
    monthLabels.append(label);
    return { label, x: 0.85 * Math.sin(angle), y: -0.85 * Math.cos(angle) };
  });
  const rim = Array.from({ length: 16 }, (_, index) => {
    const angle = index * 2 * Math.PI / 16;
    return [Math.cos(angle), Math.sin(angle)];
  });

  let size = 0;
  let orbit = 0;
  let tilt = 0;
  let tiltTarget = 0;
  let standing = false;
  let baseTilt = settings.tilt;
  let scrollAngle = 0;
  let scrollTarget = 0;
  let pageY = window.scrollY;
  let lastWheel = -Infinity;
  let pointer = centeredPointer;
  let eased = centeredPointer;
  let animationFrame = null;
  let lastFrame = null;
  let hoverBlocked = false;
  let lastPointer = null;
  let drag = null;
  let returnTo = null;
  let panelAnimations = [];
  let expansion = 0;
  let transition = null;
  let liftProgress = 0;
  let liftMotion = null;
  let liftPinned = false;
  let lastDrawing = null;
  let raisedFootprint = null;
  const panelTimeline = 1000;

  function drawCamera() {
    const lift = liftProgress ** 3 * (liftProgress * (6 * liftProgress - 15) + 10);
    const pitch = bound(baseTilt + tilt + eased.y * settings.follow + lift * 17, 0, standingTilt);
    const heading = (settings.orbit + orbit + scrollAngle + eased.x * settings.follow) % fullTurn;
    const magnification = referenceDistance / settings.distance;
    const depth = cameraDepth();
    monthLabels.style.display = settings.months ? "" : "none";
    if (!size) return;

    const project = projector(pitch, heading, magnification, depth);
    const rise = lift * 1.2;
    const samples = spiralSamples();
    const pose = `${pitch}|${heading}|${magnification}|${size / depth}|${rise}`;
    // The same paths and stroke are projected at every height, including the flat view.
    if (lastDrawing?.samples !== samples || lastDrawing.pose !== pose) {
      drawBand(samples, project, rise, lift);
      lastDrawing = { samples, pose };
      const radius = flatSpiralRadius();
      raisedFootprint = rise > 0 && radius > 0 ? {
        base: project(0, 0, -rise / 2),
        rim: rim.map(([x, y]) => project(x * radius, y * radius, rise / 2)),
      } : null;
    }
    if (settings.months) {
      for (const { label, x, y } of labels) {
        const [left, top] = project(x, y, rise / 2);
        label.setAttribute("x", left.toFixed(5));
        label.setAttribute("y", top.toFixed(5));
      }
    }
  }

  function cameraDepth() {
    return settings.perspective > 0
      ? Math.max(size * 0.9, size * settings.distance / (2.5 * settings.perspective))
      : Infinity;
  }

  function projector(pitch, heading, magnification, depth) {
    const pitchCos = Math.cos(pitch * radians);
    const pitchSin = Math.sin(pitch * radians);
    const headingCos = Math.cos(heading * radians) * magnification;
    const headingSin = Math.sin(heading * radians) * magnification;
    const depthScale = size / (2 * depth);
    return (x, y, height) => {
      const side = x * headingCos - y * headingSin;
      const forward = x * headingSin + y * headingCos;
      const vertical = height * magnification;
      const perspective = 1 / (1 - (forward * pitchSin + vertical * pitchCos) * depthScale);
      return [side * perspective, (forward * pitchCos - vertical * pitchSin) * perspective];
    };
  }

  function drawBand(samples, project, rise, lift) {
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
    bandPath.setAttribute("d", outer.length ? `M${outer.join("L")}L${inner.reverse().join("L")}Z` : "");
    centerPath.setAttribute("d", centerline.length ? `M${centerline.join("L")}` : "");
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

  const targetTilt = () => standing ? standingTilt : settings.tilt;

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
    tilt = approach(tilt, tiltTarget, 1 - Math.exp(-4.2 * elapsed), 0.025);
    baseTilt = approach(baseTilt, targetTilt(), fraction, 0.025);
    if (liftMotion) {
      const progress = timeFraction(liftMotion, time);
      liftProgress = liftMotion.from + (liftMotion.to - liftMotion.from) * progress;
      if (progress === 1) liftMotion = null;
    }
    advanceExpansion(time);
    drawCamera();
    if (transition || liftMotion || eased.x !== pointer.x || eased.y !== pointer.y ||
        scrollAngle !== scrollTarget || tilt !== tiltTarget || baseTilt !== targetTilt()) {
      animationFrame = requestAnimationFrame(animateCamera);
    }
    else lastFrame = null;
  }

  function queueCamera() {
    if (motion.matches) {
      cancelAnimationFrame(animationFrame);
      animationFrame = null;
      lastFrame = null;
      eased = pointer;
      scrollAngle = scrollTarget;
      tilt = tiltTarget;
      baseTilt = targetTilt();
      if (liftMotion) {
        liftProgress = liftMotion.to;
        liftMotion = null;
      }
      if (transition) finishExpansion(transition.to);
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

  function glide(horizontal, vertical = 0) {
    scrollTarget += bound(horizontal * 0.16, -42, 42);
    const base = targetTilt();
    tiltTarget = bound(tiltTarget + bound(vertical * 0.10, -24, 24), -base, standingTilt - base);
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
    if (dialog.open && liftMotion?.to !== 0 && overRaisedSpiral([x, y])) return true;
    const pitch = bound(baseTilt + tilt, 0, standingTilt) * radians;
    const depthScale = Math.sin(pitch) * size / (2 * cameraDepth());

    // Use the flat outline as a stable hover target while the spiral rises under the pointer.
    const divisor = Math.cos(pitch) + y * depthScale;
    if (divisor <= 0) return false;
    const forward = y / divisor;
    const side = x * (1 - forward * depthScale);
    const magnification = referenceDistance / settings.distance;
    return Math.hypot(side, forward) <= (radius + 0.04) * magnification;
  }

  function overRaisedSpiral(point) {
    if (!raisedFootprint) return false;
    const { base, rim } = raisedFootprint;
    const cross = ([x1, y1], [x2, y2]) => (x2 - x1) * (point[1] - y1) - (y2 - y1) * (point[0] - x1);
    return rim.some((a, index) => {
      const b = rim[(index + 1) % rim.length];
      const sides = [cross(base, a), cross(a, b), cross(b, base)];
      return sides.every((side) => side >= 0) || sides.every((side) => side <= 0);
    });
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

  function hoverSpiral(event) {
    if (motion.matches || drag || transition?.to === 0 || !canHover(event)) return;
    const inside = overSpiral(event.clientX, event.clientY);
    if (!inside) hoverBlocked = false;
    if (!liftPinned) moveLift(inside && !hoverBlocked ? 1 : 0);
  }

  function setExpandedUI(open) {
    expand.hidden = open;
    close.hidden = reset.hidden = overhead.hidden = pinLift.hidden = hint.hidden = !open;
    surface.tabIndex = open ? 0 : -1;
    if (open) surface.setAttribute("aria-describedby", hint.id);
    else surface.removeAttribute("aria-describedby");
  }

  function showExpanded() {
    if (dialog.open) return;
    const start = surface.getBoundingClientRect();
    returnTo = {
      focus: document.activeElement,
      x: window.scrollX,
      y: window.scrollY,
      overflow: document.documentElement.style.overflow,
    };
    dialog.append(viewer);
    setExpandedUI(true);
    dialog.showModal();
    document.documentElement.style.overflow = "hidden";
    measure();
    moveExpansion(1, start);
    followPointer(centeredPointer, true);
    close.focus({ preventScroll: true });
  }

  function preparePanelAnimation(start) {
    const end = surface.getBoundingClientRect();
    const inset = `inset(${Math.max(0, start.top)}px ${Math.max(0, end.right - start.right)}px ${Math.max(0, end.bottom - start.bottom)}px ${Math.max(0, start.left)}px)`;
    const x = (start.left + start.right - end.left - end.right) / 2;
    const y = (start.top + start.bottom - end.top - end.bottom) / 2;
    const scale = bound(Math.min(start.width, start.height) / size, 0.1, 1);
    const timing = { duration: panelTimeline, fill: "both", easing: "cubic-bezier(.2,.7,.2,1)" };
    panelAnimations = [
      viewer.animate([{ clipPath: inset }, { clipPath: "inset(0px)" }], timing),
      frame.animate([{ transform: `translate(${x}px, ${y}px) scale(${scale})` }, { transform: "none" }], timing),
    ];
    for (const animation of panelAnimations) {
      animation.pause();
      animation.currentTime = expansion * panelTimeline;
    }
  }

  function clearPanelAnimation() {
    for (const animation of panelAnimations) animation.cancel();
    panelAnimations = [];
  }

  function moveExpansion(to, panel = slot.getBoundingClientRect()) {
    const duration = settings.duration * Math.max(Math.abs(to - expansion), to === 0 ? liftProgress : 0);
    if (to === 0) moveLift(0, duration);
    if (motion.matches || !duration) {
      finishExpansion(to);
      drawCamera();
      return;
    }
    if (!panelAnimations.length) preparePanelAnimation(panel);
    transition = { from: expansion, to, start: performance.now(), duration };
    queueCamera();
  }

  function advanceExpansion(time) {
    if (!transition) return;
    const { from, to } = transition;
    const progress = timeFraction(transition, time);
    if (progress === 1) {
      finishExpansion(to);
      return;
    }
    expansion = from + (to - from) * progress;
    for (const animation of panelAnimations) animation.currentTime = expansion * panelTimeline;
  }

  function timeFraction({ start, duration }, time) {
    return bound((time - start) / duration, 0, 1);
  }

  function finishExpansion(to) {
    expansion = to;
    transition = null;
    clearPanelAnimation();
    if (to === 0 && dialog.open) {
      dialog.close();
      restoreInterview();
    }
  }

  function closeExpanded() {
    if (!dialog.open || transition?.to === 0) return;
    endDrag();
    moveExpansion(0);
  }

  function restoreInterview() {
    if (!returnTo) return;
    clearPanelAnimation();
    endDrag();
    expansion = 0;
    transition = null;
    liftProgress = 0;
    liftMotion = null;
    liftPinned = false;
    pinLift.setAttribute("aria-pressed", "false");
    hoverBlocked = true;
    slot.append(viewer);
    setExpandedUI(false);
    document.documentElement.style.overflow = returnTo.overflow;
    const previous = returnTo.focus;
    const focus = previous?.isConnected && previous !== document.body && !previous.closest("[hidden]") ? previous : expand;
    focus.focus({ preventScroll: true });
    window.scrollTo({ left: returnTo.x, top: returnTo.y, behavior: "instant" });
    pageY = window.scrollY;
    returnTo = null;
    measure();
    if (lastPointer) {
      hoverBlocked = overSpiral(lastPointer.x, lastPointer.y);
    }
  }

  function resetCamera() {
    orbit = tilt = tiltTarget = 0;
    scrollAngle = scrollTarget = 0;
    setStanding(false);
    if (dialog.open) setLiftPinned(false);
    baseTilt = settings.tilt;
    followPointer(centeredPointer, true);
    drawCamera();
  }

  function setStanding(value) {
    standing = value;
    tilt = tiltTarget = 0;
    stand.setAttribute("aria-pressed", String(standing));
    queueCamera();
  }

  function rotate(x, y) {
    orbit = (orbit + x) % fullTurn;
    tilt = tiltTarget = bound(baseTilt + tilt + y, 0, standingTilt) - baseTilt;
    drawCamera();
  }

  function setLiftPinned(value) {
    liftPinned = value;
    pinLift.setAttribute("aria-pressed", String(value));
    if (!value && lastPointer) hoverBlocked = overSpiral(lastPointer.x, lastPointer.y);
    moveLift(Number(value));
  }

  function setOverhead() {
    setStanding(false);
    setLiftPinned(false);
    baseTilt = settings.tilt;
    tiltTarget = -baseTilt;
    followPointer(centeredPointer, true);
  }

  function endDrag(event) {
    if (!drag || (event && drag.id !== event.pointerId)) return;
    const { id } = drag;
    drag = null;
    surface.removeAttribute("data-dragging");
    if (surface.hasPointerCapture(id)) surface.releasePointerCapture(id);
    if (event?.type === "pointerup") hoverSpiral(event);
  }

  expand.addEventListener("click", showExpanded);
  close.addEventListener("click", closeExpanded);
  reset.addEventListener("click", resetCamera);
  overhead.addEventListener("click", setOverhead);
  pinLift.addEventListener("click", () => setLiftPinned(!liftPinned));
  stand.addEventListener("click", () => setStanding(!standing));
  dialog.addEventListener("close", restoreInterview);
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    closeExpanded();
  });

  surface.addEventListener("pointerenter", hoverSpiral);
  surface.addEventListener("pointerleave", () => {
    hoverBlocked = false;
    if (!drag && !liftPinned && transition?.to !== 0) moveLift(0);
    if (!dialog.open) followPointer();
  });
  document.addEventListener("pointermove", (event) => {
    if (canHover(event)) lastPointer = { x: event.clientX, y: event.clientY };
    if (hoverBlocked && !event.composedPath().includes(surface)) hoverBlocked = false;
  });
  document.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse") lastPointer = { x: event.clientX, y: event.clientY };
  }, { capture: true });

  surface.addEventListener("pointerdown", (event) => {
    if (!dialog.open || transition?.to === 0 || drag || event.button !== 0) return;
    scrollTarget = scrollAngle;
    tiltTarget = tilt;
    followPointer(centeredPointer, true);
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
    surface.setAttribute("data-dragging", "");
    surface.setPointerCapture(event.pointerId);
    surface.focus({ preventScroll: true });
  });
  surface.addEventListener("pointermove", (event) => {
    if (drag?.id === event.pointerId) {
      rotate((event.clientX - drag.x) * 0.34, (event.clientY - drag.y) * 0.23);
      drag.x = event.clientX;
      drag.y = event.clientY;
    } else if (canHover(event) && !motion.matches) {
      hoverSpiral(event);
      if (dialog.open) return;
      const { left, top, width, height } = surface.getBoundingClientRect();
      followPointer({
        x: bound(2 * (event.clientX - left) / width - 1, -1, 1),
        y: bound(2 * (event.clientY - top) / height - 1, -1, 1),
      });
    }
  });
  for (const event of ["pointerup", "pointercancel", "lostpointercapture"]) {
    surface.addEventListener(event, endDrag);
  }
  surface.addEventListener("wheel", (event) => {
    if (!dialog.open || event.ctrlKey) return;
    event.preventDefault();
    if (!drag && transition?.to !== 0) {
      const unit = event.deltaMode === 0 ? 1 : event.deltaMode === 1 ? 16 : size;
      glide((event.shiftKey ? event.deltaX || event.deltaY : event.deltaX) * unit,
        event.shiftKey ? 0 : event.deltaY * unit);
    }
  }, { passive: false });
  window.addEventListener("wheel", (event) => {
    if (dialog.open || motion.matches || event.ctrlKey || event.target.closest("#view-settings, textarea")) return;
    lastWheel = performance.now();
    glide((event.deltaX || event.deltaY) * (event.deltaMode === 0 ? 1 : event.deltaMode === 1 ? 16 : window.innerHeight));
  }, { passive: true });
  window.addEventListener("scroll", () => {
    const difference = window.scrollY - pageY;
    pageY = window.scrollY;
    if (!dialog.open && !motion.matches && performance.now() - lastWheel > 180 && difference) glide(difference);
  }, { passive: true });
  surface.addEventListener("keydown", (event) => {
    if (!dialog.open || transition?.to === 0) return;
    const keys = {
      ArrowLeft: () => rotate(-7, 0),
      ArrowRight: () => rotate(7, 0),
      ArrowUp: () => rotate(0, -5),
      ArrowDown: () => rotate(0, 5),
    };
    if (!Object.hasOwn(keys, event.key)) return;
    event.preventDefault();
    keys[event.key]();
  });

  motion.addEventListener("change", () => {
    if (!liftPinned && transition?.to !== 0) moveLift(0);
    followPointer(centeredPointer, true);
  });
  const pane = new Tweakpane.Pane({ title: "View settings", expanded: false, container: byId("view-settings") });
  for (const [key, label, min, max, step] of [
    ["tilt", "Default tilt", 0, 72, 1],
    ["orbit", "Horizontal angle", -180, 180, 1],
    ["distance", "Camera distance", 1.8, 4.2, 0.05],
    ["perspective", "Perspective", 0, 1, 0.05],
    ["follow", "Cursor follow", 0, 12, 0.25],
    ["easing", "Easing speed", 2, 16, 0.5],
    ["duration", "Lift duration (ms)", 0, 2400, 50],
  ]) {
    pane.addInput(settings, key, { label, min, max, step });
  }
  pane.addInput(settings, "months", { label: "Month labels" });
  pane.addButton({ title: "Reset to defaults" }).on("click", () => {
    Object.assign(settings, defaults);
    pane.refresh();
    resetCamera();
  });
  pane.on("change", () => {
    baseTilt = targetTilt();
    drawCamera();
  });
  drawCamera();
})();
