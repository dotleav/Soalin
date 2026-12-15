// Zoom modal: klik .optZoom, .qImg, atau .exImg -> wheel/double-click zoom + drag pan, Esc tutup.
(function () {
  let layer = null, img = null, scale = 1, tx = 0, ty = 0, drag = null, pinch = null;

  function applyTransform() {
    if (!img) return;
    img.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`;
    img.style.cursor = scale > 1 ? (drag ? "grabbing" : "grab") : "zoom-in";
  }

  function resetZoom() { scale = 1; tx = 0; ty = 0; applyTransform(); }

  function onKey(e) { if (e.key === "Escape") closeZoom(); }

  function closeZoom() {
    if (!layer) return;
    layer.remove();
    layer = img = drag = null;
    document.body.classList.remove("imgZoomOpen");
    document.removeEventListener("keydown", onKey, true);
    if (typeof releaseModalFocus === "function") releaseModalFocus();
  }

  function openZoom(src) {
    closeZoom();
    layer = document.createElement("div");
    layer.className = "imgZoom";
    layer.innerHTML = '<button type="button" class="imgZoomClose" aria-label="Tutup">' + svgIcon("close") + "</button>";
    img = document.createElement("img");
    img.className = "imgZoomImg";
    img.alt = "perbesar gambar";
    img.src = src;
    img.draggable = false;
    layer.appendChild(img);
    resetZoom();

    layer.addEventListener("wheel", (e) => {
      e.preventDefault();
      scale = Math.min(4, Math.max(1, scale + (e.deltaY < 0 ? 0.35 : -0.35)));
      if (scale === 1) { tx = 0; ty = 0; }
      applyTransform();
    }, { passive: false });

    img.addEventListener("dblclick", (e) => {
      e.stopPropagation();
      if (scale > 1) resetZoom();
      else { scale = 2.2; applyTransform(); }
    });

    img.addEventListener("pointerdown", (e) => {
      if (scale <= 1) return;
      e.preventDefault();
      drag = { x: e.clientX - tx, y: e.clientY - ty, moved: false };
      img.setPointerCapture(e.pointerId);
      applyTransform();
    });
    img.addEventListener("pointermove", (e) => {
      if (!drag) return;
      tx = e.clientX - drag.x;
      ty = e.clientY - drag.y;
      drag.moved = true;
      applyTransform();
    });
    img.addEventListener("pointerup", () => {
      if (!drag) return;
      const moved = drag.moved;
      drag = null;
      applyTransform();
      if (moved) img.dataset.justDragged = "1";
    });

    const touchDist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    layer.addEventListener("touchstart", (e) => {
      if (e.touches.length === 2) {
        drag = null;
        pinch = { dist: touchDist(e.touches), startScale: scale };
      }
    }, { passive: true });
    layer.addEventListener("touchmove", (e) => {
      if (pinch && e.touches.length === 2) {
        e.preventDefault();
        scale = Math.min(4, Math.max(1, pinch.startScale * (touchDist(e.touches) / (pinch.dist || 1))));
        if (scale === 1) { tx = 0; ty = 0; }
        applyTransform();
      }
    }, { passive: false });
    layer.addEventListener("touchend", (e) => {
      if (e.touches.length < 2) pinch = null;
    });

    layer.addEventListener("click", (e) => {
      if (img && img.dataset.justDragged) { delete img.dataset.justDragged; return; }
      if (e.target === layer || e.target.closest(".imgZoomClose")) closeZoom();
    });

    document.body.appendChild(layer);
    document.body.classList.add("imgZoomOpen");
    document.addEventListener("keydown", onKey, true);
    if (typeof trapModalFocus === "function") trapModalFocus(layer, layer.querySelector(".imgZoomClose"));
  }

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const z = e.target.closest && e.target.closest(".optZoom");
    if (!z || !z.dataset.zoomSrc) return;
    e.preventDefault();
    e.stopPropagation();
    openZoom(z.dataset.zoomSrc);
  }, true);

  document.addEventListener("click", (e) => {
    const z = e.target.closest && e.target.closest(".optZoom");
    if (z) {
      e.preventDefault();
      e.stopPropagation();
      openZoom(z.dataset.zoomSrc);
      return;
    }
    const qImg = e.target.closest && e.target.closest(".qImg, .exImg");
    if (qImg && qImg.src) {
      e.preventDefault();
      e.stopPropagation();
      openZoom(qImg.src);
    }
  }, true);
})();
