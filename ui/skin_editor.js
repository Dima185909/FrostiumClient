
window._skinShowOuter = true;
window._skinShowCape = true;

document.addEventListener("DOMContentLoaded", () => {
  const viewFrontBtn = document.getElementById("skinViewFrontBtn");
  const viewBackBtn = document.getElementById("skinViewBackBtn");
  const viewResetBtn = document.getElementById("skinViewResetBtn");
  const toggleOuterBtn = document.getElementById("skinToggleOuterBtn");
  const toggleCapeBtn = document.getElementById("skinToggleCapeBtn");
  const openEditorBtn = document.getElementById("openSkinEditorBtn");

  const _setSkinYaw = (deg) => {
    if (typeof _skinYaw !== "undefined") _skinYaw = deg;
    if (typeof _skinHeadYaw !== "undefined") { _skinHeadYaw = 0; _skinHeadYawTarget = 0; }
    if (typeof _skinHeadPitch !== "undefined") { _skinHeadPitch = 0; _skinHeadPitchTarget = 0; }
    if (typeof _scheduleSkinRedraw === "function") _scheduleSkinRedraw();
  };
  viewFrontBtn?.addEventListener("click", () => _setSkinYaw(0));
  viewBackBtn?.addEventListener("click", () => _setSkinYaw(180));
  viewResetBtn?.addEventListener("click", () => _setSkinYaw(-22));
  toggleOuterBtn?.addEventListener("click", () => {
    window._skinShowOuter = !window._skinShowOuter;
    toggleOuterBtn.classList.toggle("active", window._skinShowOuter);
    if (typeof _scheduleSkinRedraw === "function") _scheduleSkinRedraw();
  });
  toggleCapeBtn?.addEventListener("click", () => {
    window._skinShowCape = !window._skinShowCape;
    toggleCapeBtn.classList.toggle("active", window._skinShowCape);
    if (typeof _scheduleSkinRedraw === "function") _scheduleSkinRedraw();
  });

  const edModal = document.getElementById("skinEditorModal");
  if (!edModal) return;
  const edCloseBtn = document.getElementById("closeSkinEditorBtn");
  const edCancelBtn = document.getElementById("cancelSkinEditorBtn");
  const edSaveBtn = document.getElementById("saveSkinEditorBtn");
  const edSaveCopyBtn = document.getElementById("saveCopySkinEditorBtn");
  const edNameInp = document.getElementById("skinEdName");
  const edModelSel = document.getElementById("skinEdModel");
  const ed3dBox = document.getElementById("skinEd3dBox");
  const ed2dWrap = document.getElementById("skinEd2dWrap");
  const edMode3dBtn = document.getElementById("skinEdMode3dBtn");
  const edMode2dBtn = document.getElementById("skinEdMode2dBtn");
  const edViewFront = document.getElementById("skinEdViewFront");
  const edViewBack = document.getElementById("skinEdViewBack");
  const edViewReset = document.getElementById("skinEdViewReset");
  const edToggleBase = document.getElementById("skinEdToggleBase");
  const edToggleOuter = document.getElementById("skinEdToggleOuter");
  const edVisBox = document.getElementById("skinEdVisParts");
  const edShowAllPartsBtn = document.getElementById("skinEdShowAllParts");
  const edParts = document.getElementById("skinEdParts");
  const edCanvas = document.getElementById("skinEd2dCanvas");
  const edHint = document.getElementById("skinEdHint");
  const edLayerBase = document.getElementById("skinEdLayerBase");
  const edLayerOuter = document.getElementById("skinEdLayerOuter");
  const edColorInp = document.getElementById("skinEdColor");
  const edColorHex = document.getElementById("skinEdColorHex");
  const edSwatches = document.getElementById("skinEdSwatches");
  const edGridBtn = document.getElementById("skinEdGridBtn");
  const edUndoBtn = document.getElementById("skinEdUndoBtn");

  const SWATCHES = ["#000000","#ffffff","#ef4444","#f97316","#eab308","#22c55e","#38bdf8","#6366f1","#a855f7","#ec4899","#8b5cf6","#f5cba7"];
  const _edTex = document.createElement("canvas");
  _edTex.width = 64;
  _edTex.height = 64;
  const _edTexCtx = _edTex.getContext("2d", { willReadFrequently: true });

  let _edSkinObj = null;
  let _edMode = "3d";
  let _edPart = "head";
  let _edLayer = "base";
  let _edTool = "brush";
  let _edColor = "#38bdf8";
  let _edShowGrid = true;
  let _edShowBase3d = true;
  let _edShowOuter3d = true;
  let _edVisParts = { head: true, torso: true, rarm: true, larm: true, rleg: true, lleg: true };
  let _edYaw = -24;
  let _edPitch = -8;
  let _edZoom = 1.0;
  const edZoomOutBtn = document.getElementById("skinEdZoomOut");
  const edZoomInBtn = document.getElementById("skinEdZoomIn");
  const edZoomLbl = document.getElementById("skinEdZoomLbl");
  const _edSetZoom = (z) => {
    _edZoom = Math.max(0.6, Math.min(3.2, Math.round(z * 100) / 100));
    if (edZoomLbl) edZoomLbl.textContent = `${Math.round(_edZoom * 100)}%`;
    _edRender3d();
  };
  let _edHistory = [];
  let _edAction = null;
  let _edLastPtr = [0, 0];
  let _edLastHitKey = "";
  let _edHitQuads = [];
  let _edCellPx = 18;
  let _edLayoutMap = [];

  const _edSetColor = (hex) => {
    const clean = /^#[0-9a-fA-F]{6}$/.test(String(hex || "")) ? String(hex).toLowerCase() : "#38bdf8";
    _edColor = clean;
    if (edColorInp) edColorInp.value = clean;
    if (edColorHex) edColorHex.textContent = clean.toUpperCase();
  };

  if (edSwatches) {
    edSwatches.innerHTML = "";
    SWATCHES.forEach((hex) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "skin-ed-swatch";
      b.style.background = hex;
      b.title = hex;
      b.onclick = () => _edSetColor(hex);
      edSwatches.appendChild(b);
    });
  }

  const _hexToRgba = (hex) => {
    const h = hex.replace("#", "");
    return [parseInt(h.slice(0,2),16), parseInt(h.slice(2,4),16), parseInt(h.slice(4,6),16), 255];
  };
  const _rgbaToHex = (r, g, b) => "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("");

  const _edPushUndo = () => {
    _edHistory.push(_edTexCtx.getImageData(0, 0, 64, 64));
    if (_edHistory.length > 50) _edHistory.shift();
  };

  const _edDoUndo = () => {
    if (!_edHistory.length) return;
    _edTexCtx.putImageData(_edHistory.pop(), 0, 0);
    _edRefresh();
  };

  const _edSetTool = (tool) => {
    _edTool = tool;
    document.querySelectorAll("#skinEditorModal button[data-tool]").forEach((x) => {
      x.classList.toggle("active", x.dataset.tool === _edTool);
    });
    ed3dBox?.classList.toggle("rotate-mode", _edTool === "rotate");
    _edUpdateHint();
  };

  const _edUpdateHint = () => {
    if (!edHint) return;
    if (_edMode === "3d") {
      edHint.textContent = _edTool === "rotate"
        ? "3D • ЛКМ/ПКМ: вращать • B: кисть • E: ластик • Ctrl+Z: назад"
        : "3D • ЛКМ: рисовать на модели • ПКМ: вращать • B/E/I/G/V • Ctrl+Z: назад";
    } else {
      edHint.textContent = "2D UV • ЛКМ: рисовать • ПКМ: стереть • I: пипетка • Ctrl+Z: назад";
    }
  };

  const _edGetPartFaces = (part, layer, isSlim) => {
    const aw = isSlim ? 3 : 4;
    const isOuter = layer === "outer";
    const makeBox = (dx, dy, w, h, d, lbl) => ({
      w: w + d * 2, h: d + h,
      faces: [
        { name: "Top",    sx: dx + d,         sy: dy,     sw: w, sh: d, gx: d,         gy: 0 },
        { name: "Bottom", sx: dx + d + w,     sy: dy,     sw: w, sh: d, gx: d + w,     gy: 0 },
        { name: "Right",  sx: dx,             sy: dy + d, sw: d, sh: h, gx: 0,         gy: d },
        { name: "Front",  sx: dx + d,         sy: dy + d, sw: w, sh: h, gx: d,         gy: d },
        { name: "Left",   sx: dx + d + w,     sy: dy + d, sw: d, sh: h, gx: d + w,     gy: d },
        { name: "Back",   sx: dx + d + w + d, sy: dy + d, sw: w, sh: h, gx: d + w + d, gy: d },
      ],
      label: lbl,
    });
    if (part === "head")  return makeBox(isOuter ? 32 : 0, 0, 8, 8, 8, isOuter ? "Шляпа" : "Голова");
    if (part === "torso") return makeBox(16, isOuter ? 32 : 16, 8, 12, 4, isOuter ? "Куртка" : "Торс");
    if (part === "rarm")  return makeBox(40, isOuter ? 32 : 16, aw, 12, 4, isOuter ? "Пр. рукав" : "Пр. рука");
    if (part === "larm")  return makeBox(isOuter ? 48 : 32, 48, aw, 12, 4, isOuter ? "Л. рукав" : "Л. рука");
    if (part === "rleg")  return makeBox(0, isOuter ? 32 : 16, 4, 12, 4, isOuter ? "Пр. штанина" : "Пр. нога");
    if (part === "lleg")  return makeBox(isOuter ? 0 : 16, 48, 4, 12, 4, isOuter ? "Л. штанина" : "Л. нога");
    return null;
  };

  const _pointInQuad = (mx, my, p0, p1, p2, p3) => {
    const pts = [p0, p1, p2, p3];
    let inside = false;
    for (let i = 0, j = 3; i < 4; j = i++) {
      const xi = pts[i][0], yi = pts[i][1];
      const xj = pts[j][0], yj = pts[j][1];
      const intersect = ((yi > my) !== (yj > my)) && (mx < (xj - xi) * (my - yi) / ((yj - yi) || 1e-6) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  };

  const _edRender3d = () => {
    if (!ed3dBox || typeof _buildBoxFaces !== "function" || typeof _shadeHex !== "function") return;
    let cv = ed3dBox.querySelector("canvas");
    if (!cv) {
      ed3dBox.innerHTML = "";
      cv = document.createElement("canvas");
      ed3dBox.appendChild(cv);
    }
    const cw = Math.max(260, Math.round(ed3dBox.clientWidth || 480));
    const ch = Math.max(300, Math.round(ed3dBox.clientHeight || 410));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (cv.width !== Math.round(cw * dpr) || cv.height !== Math.round(ch * dpr)) {
      cv.width = Math.round(cw * dpr);
      cv.height = Math.round(ch * dpr);
    }
    const ctx = cv.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    ctx.imageSmoothingEnabled = false;

    const px = { w: 64, h: 64, data: _edTexCtx.getImageData(0, 0, 64, 64).data };
    const isSlim = (edModelSel?.value || "classic") === "slim";
    const aw = isSlim ? 3 : 4;
    const scale = ((ch * 0.78) / 32) * _edZoom;
    const cx = cw / 2, cy = ch / 2 - 0.5 * scale, camDist = 96;
    const baseRot = [(_edYaw * Math.PI) / 180, (_edPitch * Math.PI) / 180];
    const uv = (x, y, w, h, flipX = false) => ({ x, y, w, h, flipX });

    const parts = [];
    const pushPart = (box, uvs, isOuter) => {
      const faces = _buildBoxFaces(box[0], box[1], box[2], box[3], box[4], box[5], uvs, px, null, baseRot, camDist, isOuter, 0);
      faces.forEach((f) => { f.isOuter = isOuter; });
      parts.push(...faces);
    };

    if (_edShowBase3d) {
      if (_edVisParts.head)  pushPart([-4, -16, -4, 8, 8, 8], { front: uv(8,8,8,8), back: uv(24,8,8,8), right: uv(0,8,8,8), left: uv(16,8,8,8), top: uv(8,0,8,8), bottom: uv(16,0,8,8) }, false);
      if (_edVisParts.torso) pushPart([-4, -8, -2, 8, 12, 4], { front: uv(20,20,8,12), back: uv(32,20,8,12), right: uv(16,20,4,12), left: uv(28,20,4,12), top: uv(20,16,8,4), bottom: uv(28,16,8,4) }, false);
      if (_edVisParts.rarm)  pushPart([-4 - aw, -8, -2, aw, 12, 4], { front: uv(44,20,aw,12), back: uv(44+aw+4,20,aw,12), right: uv(40,20,4,12), left: uv(44+aw,20,4,12), top: uv(44,16,aw,4), bottom: uv(44+aw,16,aw,4) }, false);
      if (_edVisParts.larm)  pushPart([4, -8, -2, aw, 12, 4], { front: uv(36,52,aw,12), back: uv(36+aw+4,52,aw,12), right: uv(32,52,4,12), left: uv(36+aw,52,4,12), top: uv(36,48,aw,4), bottom: uv(36+aw,48,aw,4) }, false);
      if (_edVisParts.rleg)  pushPart([-4, 4, -2, 4, 12, 4], { front: uv(4,20,4,12), back: uv(12,20,4,12), right: uv(0,20,4,12), left: uv(8,20,4,12), top: uv(4,16,4,4), bottom: uv(8,16,4,4) }, false);
      if (_edVisParts.lleg)  pushPart([0, 4, -2, 4, 12, 4], { front: uv(20,52,4,12), back: uv(28,52,4,12), right: uv(16,52,4,12), left: uv(24,52,4,12), top: uv(20,48,4,4), bottom: uv(24,48,4,4) }, false);
    }
    if (_edShowOuter3d) {
      if (_edVisParts.head)  pushPart([-4.5, -16.5, -4.5, 9, 9, 9], { front: uv(40,8,8,8), back: uv(56,8,8,8), right: uv(32,8,8,8), left: uv(48,8,8,8), top: uv(40,0,8,8), bottom: uv(48,0,8,8) }, true);
      if (_edVisParts.torso) pushPart([-4.25, -8.25, -2.25, 8.5, 12.5, 4.5], { front: uv(20,36,8,12), back: uv(32,36,8,12), right: uv(16,36,4,12), left: uv(28,36,4,12), top: uv(20,32,8,4), bottom: uv(28,32,8,4) }, true);
      if (_edVisParts.rarm)  pushPart([-4 - aw - 0.25, -8.25, -2.25, aw + 0.5, 12.5, 4.5], { front: uv(44,36,aw,12), back: uv(44+aw+4,36,aw,12), right: uv(40,36,4,12), left: uv(44+aw,36,4,12), top: uv(44,32,aw,4), bottom: uv(44+aw,32,aw,4) }, true);
      if (_edVisParts.larm)  pushPart([3.75, -8.25, -2.25, aw + 0.5, 12.5, 4.5], { front: uv(52,52,aw,12), back: uv(52+aw+4,52,aw,12), right: uv(48,52,4,12), left: uv(52+aw,52,4,12), top: uv(52,48,aw,4), bottom: uv(52+aw,48,aw,4) }, true);
      if (_edVisParts.rleg)  pushPart([-4.25, 3.75, -2.25, 4.5, 12.5, 4.5], { front: uv(4,36,4,12), back: uv(12,36,4,12), right: uv(0,36,4,12), left: uv(8,36,4,12), top: uv(4,32,4,4), bottom: uv(8,32,4,4) }, true);
      if (_edVisParts.lleg)  pushPart([-0.25, 3.75, -2.25, 4.5, 12.5, 4.5], { front: uv(4,52,4,12), back: uv(12,52,4,12), right: uv(0,52,4,12), left: uv(8,52,4,12), top: uv(4,48,4,4), bottom: uv(8,48,4,4) }, true);
    }

    parts.sort((a, b) => a.avgZ - b.avgZ);
    const proj = (pt) => { const k = camDist / (camDist - pt[2]); return [cx + pt[0] * scale * k, cy + pt[1] * scale * k]; };
    const bilerp = (c0, c1, c2, c3, u, v) => [
      (c0[0] + (c1[0] - c0[0]) * u) + ((c3[0] + (c2[0] - c3[0]) * u) - (c0[0] + (c1[0] - c0[0]) * u)) * v,
      (c0[1] + (c1[1] - c0[1]) * u) + ((c3[1] + (c2[1] - c3[1]) * u) - (c0[1] + (c1[1] - c0[1]) * u)) * v,
      (c0[2] + (c1[2] - c0[2]) * u) + ((c3[2] + (c2[2] - c3[2]) * u) - (c0[2] + (c1[2] - c0[2]) * u)) * v,
    ];

    _edHitQuads = [];
    const _edPickQuadsLocal = [];
    let prevCol = "";
    const targetOuter = _edLayer === "outer";

    for (const f of parts) {
      const [c0, c1, c2, c3] = f.corners;
      const { x: ux, y: uy, w: uw, h: uh, flipX } = f.uv;
      const isEditableFace = f.isOuter === targetOuter;
      for (let j = 0; j < uh; j++) {
        const v0 = j / uh, v1 = (j + 1) / uh;
        for (let i = 0; i < uw; i++) {
          const sx = flipX ? ux + (uw - 1 - i) : ux + i;
          const sy = uy + j;
          const idx = (sy * 64 + sx) * 4;
          const col = _shadeHex(px.data[idx], px.data[idx + 1], px.data[idx + 2], px.data[idx + 3], f.shade);
          if (!col && !isEditableFace) continue;
          const u0 = i / uw, u1 = (i + 1) / uw;
          const p0 = proj(bilerp(c0, c1, c2, c3, u0, v0));
          const p1 = proj(bilerp(c0, c1, c2, c3, u1, v0));
          const p2 = proj(bilerp(c0, c1, c2, c3, u1, v1));
          const p3 = proj(bilerp(c0, c1, c2, c3, u0, v1));
          let quad = null;
          if (col) {
            if (col !== prevCol) { ctx.fillStyle = col; ctx.strokeStyle = col; prevCol = col; }
            ctx.lineWidth = 0.55;
            ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]); ctx.lineTo(p3[0], p3[1]); ctx.closePath();
            ctx.fill(); ctx.stroke();
            quad = { p0, p1, p2, p3, minX: Math.min(p0[0], p1[0], p2[0], p3[0]), maxX: Math.max(p0[0], p1[0], p2[0], p3[0]), minY: Math.min(p0[1], p1[1], p2[1], p3[1]), maxY: Math.max(p0[1], p1[1], p2[1], p3[1]), sx, sy, ux, uy, uw, uh };
            _edPickQuadsLocal.push(quad);
          }
          if (isEditableFace) {
            if (!quad) quad = { p0, p1, p2, p3, minX: Math.min(p0[0], p1[0], p2[0], p3[0]), maxX: Math.max(p0[0], p1[0], p2[0], p3[0]), minY: Math.min(p0[1], p1[1], p2[1], p3[1]), maxY: Math.max(p0[1], p1[1], p2[1], p3[1]), sx, sy, ux, uy, uw, uh };
            _edHitQuads.push(quad);
          }
        }
      }
      if (_edShowGrid && isEditableFace) {
        ctx.strokeStyle = f.isOuter ? "rgba(56,189,248,0.22)" : "rgba(255,255,255,0.12)";
        ctx.lineWidth = 0.6;
        for (let i = 0; i <= uw; i++) {
          const t = i / uw;
          const a = proj(bilerp(c0, c1, c2, c3, t, 0));
          const b = proj(bilerp(c0, c1, c2, c3, t, 1));
          ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
        }
        for (let j = 0; j <= uh; j++) {
          const t = j / uh;
          const a = proj(bilerp(c0, c1, c2, c3, 0, t));
          const b = proj(bilerp(c0, c1, c2, c3, 1, t));
          ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
        }
        prevCol = "";
      }
    }
    window._edPickQuadsRef = _edPickQuadsLocal;
  };

  const _edHitTest3d = (ev) => {
    const r = ed3dBox.getBoundingClientRect();
    const mx = ev.clientX - r.left;
    const my = ev.clientY - r.top;
    const list = _edTool === "picker" ? (window._edPickQuadsRef || _edHitQuads) : _edHitQuads;
    for (let i = list.length - 1; i >= 0; i--) {
      const q = list[i];
      if (mx < q.minX || mx > q.maxX || my < q.minY || my > q.maxY) continue;
      if (_pointInQuad(mx, my, q.p0, q.p1, q.p2, q.p3)) {
        return { x: q.sx, y: q.sy, region: { sx: q.ux, sy: q.uy, gw: q.uw, gh: q.uh } };
      }
    }
    return null;
  };

  const _edRender2d = () => {
    if (!edCanvas) return;
    const ctx = edCanvas.getContext("2d");
    const isSlim = (edModelSel?.value || "classic") === "slim";
    _edLayoutMap = [];
    if (_edPart === "full") {
      _edCellPx = 6;
      edCanvas.width = 64 * _edCellPx;
      edCanvas.height = 64 * _edCellPx;
      ctx.clearRect(0, 0, edCanvas.width, edCanvas.height);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(_edTex, 0, 0, edCanvas.width, edCanvas.height);
      if (_edShowGrid) {
        ctx.strokeStyle = "rgba(148,163,184,0.22)";
        ctx.lineWidth = 0.5;
        for (let i = 0; i <= 64; i++) {
          ctx.beginPath(); ctx.moveTo(i * _edCellPx, 0); ctx.lineTo(i * _edCellPx, edCanvas.height); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(0, i * _edCellPx); ctx.lineTo(edCanvas.width, i * _edCellPx); ctx.stroke();
        }
      }
      _edLayoutMap.push({ gx: 0, gy: 0, gw: 64, gh: 64, sx: 0, sy: 0 });
      return;
    }
    const spec = _edGetPartFaces(_edPart, _edLayer, isSlim);
    const baseSpec = _edLayer === "outer" ? _edGetPartFaces(_edPart, "base", isSlim) : null;
    if (!spec) return;
    _edCellPx = Math.max(8, Math.min(Math.floor(490 / spec.w), Math.floor(350 / spec.h)));
    edCanvas.width = spec.w * _edCellPx;
    edCanvas.height = spec.h * _edCellPx;
    ctx.clearRect(0, 0, edCanvas.width, edCanvas.height);
    const raw = _edTexCtx.getImageData(0, 0, 64, 64).data;
    spec.faces.forEach((f, fi) => {
      const bf = baseSpec ? baseSpec.faces[fi] : null;
      _edLayoutMap.push({ gx: f.gx, gy: f.gy, gw: f.sw, gh: f.sh, sx: f.sx, sy: f.sy });
      for (let y = 0; y < f.sh; y++) {
        for (let x = 0; x < f.sw; x++) {
          if (bf) {
            const bi = ((bf.sy + y) * 64 + (bf.sx + x)) * 4;
            if (raw[bi + 3] > 10) {
              ctx.fillStyle = `rgba(${raw[bi]},${raw[bi+1]},${raw[bi+2]},0.28)`;
              ctx.fillRect((f.gx + x) * _edCellPx, (f.gy + y) * _edCellPx, _edCellPx, _edCellPx);
            }
          }
          const idx = ((f.sy + y) * 64 + (f.sx + x)) * 4;
          const a = raw[idx + 3];
          if (a > 0) {
            ctx.fillStyle = `rgba(${raw[idx]},${raw[idx+1]},${raw[idx+2]},${a/255})`;
            ctx.fillRect((f.gx + x) * _edCellPx, (f.gy + y) * _edCellPx, _edCellPx, _edCellPx);
          }
        }
      }
      ctx.strokeStyle = "rgba(56,189,248,0.45)";
      ctx.lineWidth = 1;
      ctx.strokeRect(f.gx * _edCellPx + 0.5, f.gy * _edCellPx + 0.5, f.sw * _edCellPx - 1, f.sh * _edCellPx - 1);
      if (_edShowGrid) {
        ctx.strokeStyle = "rgba(148,163,184,0.2)";
        ctx.lineWidth = 0.5;
        for (let x = 1; x < f.sw; x++) {
          ctx.beginPath(); ctx.moveTo((f.gx + x) * _edCellPx, f.gy * _edCellPx); ctx.lineTo((f.gx + x) * _edCellPx, (f.gy + f.sh) * _edCellPx); ctx.stroke();
        }
        for (let y = 1; y < f.sh; y++) {
          ctx.beginPath(); ctx.moveTo(f.gx * _edCellPx, (f.gy + y) * _edCellPx); ctx.lineTo((f.gx + f.sw) * _edCellPx, (f.gy + y) * _edCellPx); ctx.stroke();
        }
      }
      ctx.fillStyle = "rgba(248,250,252,0.75)";
      ctx.font = "600 9px sans-serif";
      ctx.fillText(f.name, f.gx * _edCellPx + 3, f.gy * _edCellPx + 10);
    });
  };

  const _edRefresh = () => {
    if (_edMode === "3d") _edRender3d();
    else _edRender2d();
  };

  const _edHitTest2d = (ev) => {
    const r = edCanvas.getBoundingClientRect();
    const gx = Math.floor(((ev.clientX - r.left) / r.width) * (edCanvas.width / _edCellPx));
    const gy = Math.floor(((ev.clientY - r.top) / r.height) * (edCanvas.height / _edCellPx));
    for (const m of _edLayoutMap) {
      if (gx >= m.gx && gx < m.gx + m.gw && gy >= m.gy && gy < m.gy + m.gh) {
        return { x: m.sx + (gx - m.gx), y: m.sy + (gy - m.gy), region: m };
      }
    }
    return null;
  };

  const _edApplyTool = (hit, forceErase) => {
    if (!hit) return;
    const tool = forceErase ? "eraser" : _edTool;
    const img = _edTexCtx.getImageData(0, 0, 64, 64);
    const d = img.data;
    const idx = (hit.y * 64 + hit.x) * 4;
    if (tool === "picker") {
      if (d[idx + 3] > 0) _edSetColor(_rgbaToHex(d[idx], d[idx+1], d[idx+2]));
      return;
    }
    if (tool === "eraser") {
      d[idx] = 0; d[idx+1] = 0; d[idx+2] = 0; d[idx+3] = 0;
      _edTexCtx.putImageData(img, 0, 0);
    } else if (tool === "brush") {
      const [rr, gg, bb, aa] = _hexToRgba(_edColor);
      d[idx] = rr; d[idx+1] = gg; d[idx+2] = bb; d[idx+3] = aa;
      _edTexCtx.putImageData(img, 0, 0);
    } else if (tool === "fill") {
      const [tr, tg, tb, ta] = [d[idx], d[idx+1], d[idx+2], d[idx+3]];
      const [nr, ng, nb, na] = _hexToRgba(_edColor);
      if (tr === nr && tg === ng && tb === nb && ta === na) return;
      const m = hit.region;
      const minX = m.sx, maxX = m.sx + m.gw - 1, minY = m.sy, maxY = m.sy + m.gh - 1;
      const stack = [[hit.x, hit.y]];
      const seen = new Set();
      while (stack.length) {
        const [cx, cy] = stack.pop();
        if (cx < minX || cx > maxX || cy < minY || cy > maxY) continue;
        const k = cy * 64 + cx;
        if (seen.has(k)) continue;
        seen.add(k);
        const ci = k * 4;
        if (d[ci] !== tr || d[ci+1] !== tg || d[ci+2] !== tb || d[ci+3] !== ta) continue;
        d[ci] = nr; d[ci+1] = ng; d[ci+2] = nb; d[ci+3] = na;
        stack.push([cx+1,cy],[cx-1,cy],[cx,cy+1],[cx,cy-1]);
      }
      _edTexCtx.putImageData(img, 0, 0);
    }
    _edRefresh();
  };

  ed3dBox?.addEventListener("contextmenu", (e) => e.preventDefault());
  ed3dBox?.addEventListener("mousedown", (e) => {
    e.preventDefault();
    _edLastPtr = [e.clientX, e.clientY];
    _edLastHitKey = "";
    if (e.button === 2 || e.button === 1 || _edTool === "rotate" || e.shiftKey) {
      _edAction = "rotate";
      return;
    }
    const hit = _edHitTest3d(e);
    if (!hit) { _edAction = "rotate"; return; }
    if (_edTool !== "picker") _edPushUndo();
    _edAction = "draw3d";
    _edLastHitKey = `${hit.x},${hit.y}`;
    _edApplyTool(hit, false);
  });

  edCanvas?.addEventListener("contextmenu", (e) => e.preventDefault());
  edCanvas?.addEventListener("mousedown", (e) => {
    const hit = _edHitTest2d(e);
    if (!hit) return;
    if (_edTool !== "picker") _edPushUndo();
    _edAction = e.button === 2 ? "erase2d" : "draw2d";
    _edLastHitKey = `${hit.x},${hit.y}`;
    _edApplyTool(hit, e.button === 2);
  });

  window.addEventListener("mousemove", (e) => {
    if (!_edAction || edModal.classList.contains("hidden")) return;
    if (_edAction === "rotate") {
      const dx = e.clientX - _edLastPtr[0];
      const dy = e.clientY - _edLastPtr[1];
      _edLastPtr = [e.clientX, e.clientY];
      _edYaw += dx * 0.9;
      _edPitch = Math.max(-75, Math.min(75, _edPitch + dy * 0.7));
      _edRender3d();
      return;
    }
    if (_edTool === "fill" || _edTool === "picker") return;
    if (_edAction === "draw3d") {
      const hit = _edHitTest3d(e);
      if (!hit) return;
      const k = `${hit.x},${hit.y}`;
      if (k === _edLastHitKey) return;
      _edLastHitKey = k;
      _edApplyTool(hit, false);
    } else if (_edAction === "draw2d" || _edAction === "erase2d") {
      const hit = _edHitTest2d(e);
      if (!hit) return;
      const k = `${hit.x},${hit.y}`;
      if (k === _edLastHitKey) return;
      _edLastHitKey = k;
      _edApplyTool(hit, _edAction === "erase2d");
    }
  });
  window.addEventListener("mouseup", () => { _edAction = null; _edLastHitKey = ""; });

  edMode3dBtn?.addEventListener("click", () => {
    _edMode = "3d";
    edMode3dBtn.classList.add("active"); edMode2dBtn?.classList.remove("active");
    ed3dBox?.classList.remove("hidden"); ed2dWrap?.classList.add("hidden"); edParts?.classList.add("hidden");
    _edUpdateHint(); _edRender3d();
  });
  edMode2dBtn?.addEventListener("click", () => {
    _edMode = "2d";
    edMode2dBtn.classList.add("active"); edMode3dBtn?.classList.remove("active");
    ed3dBox?.classList.add("hidden"); ed2dWrap?.classList.remove("hidden"); edParts?.classList.remove("hidden");
    _edUpdateHint(); _edRender2d();
  });

  edVisBox?.querySelectorAll("button[data-vis]").forEach((b) => {
    b.addEventListener("click", () => {
      const k = b.dataset.vis;
      _edVisParts[k] = !_edVisParts[k];
      b.classList.toggle("active", _edVisParts[k]);
      _edRender3d();
    });
  });
  const _edSetLayerView = (mode) => {
    _edShowBase3d = mode === "base" || mode === "both";
    _edShowOuter3d = mode === "outer" || mode === "both";
    document.querySelectorAll("#skinEdLayerViewRow button[data-lview]").forEach((b) => {
      b.classList.toggle("active", b.dataset.lview === mode);
    });
    _edRender3d();
  };
  document.querySelectorAll("#skinEdLayerViewRow button[data-lview]").forEach((b) => {
    b.addEventListener("click", () => _edSetLayerView(b.dataset.lview));
  });
  edShowAllPartsBtn?.addEventListener("click", () => {
    Object.keys(_edVisParts).forEach((k) => { _edVisParts[k] = true; });
    edVisBox?.querySelectorAll("button[data-vis]").forEach((b) => b.classList.add("active"));
    _edSetLayerView("both");
  });

  ed3dBox?.addEventListener("wheel", (e) => {
    e.preventDefault();
    _edSetZoom(_edZoom + (e.deltaY < 0 ? 0.15 : -0.15));
  }, { passive: false });
  edZoomOutBtn?.addEventListener("click", () => _edSetZoom(_edZoom - 0.2));
  edZoomInBtn?.addEventListener("click", () => _edSetZoom(_edZoom + 0.2));
  edViewFront?.addEventListener("click", () => { _edYaw = 0; _edPitch = 0; _edRender3d(); });
  edViewBack?.addEventListener("click", () => { _edYaw = 180; _edPitch = 0; _edRender3d(); });
  edViewReset?.addEventListener("click", () => { _edYaw = -24; _edPitch = -8; _edSetZoom(1.0); });

  edModelSel?.addEventListener("change", _edRefresh);
  edColorInp?.addEventListener("input", () => _edSetColor(edColorInp.value));
  edGridBtn?.addEventListener("click", () => {
    _edShowGrid = !_edShowGrid;
    edGridBtn.classList.toggle("active", _edShowGrid);
    _edRefresh();
  });
  edUndoBtn?.addEventListener("click", _edDoUndo);

  edLayerBase?.addEventListener("click", () => {
    _edLayer = "base";
    edLayerBase.classList.add("active"); edLayerOuter?.classList.remove("active");
    _edRefresh();
  });
  edLayerOuter?.addEventListener("click", () => {
    _edLayer = "outer";
    edLayerOuter.classList.add("active"); edLayerBase?.classList.remove("active");
    _edRefresh();
  });
  edParts?.querySelectorAll("button[data-part]").forEach((b) => {
    b.addEventListener("click", () => {
      _edPart = b.dataset.part;
      edParts.querySelectorAll("button[data-part]").forEach((x) => x.classList.toggle("active", x === b));
      _edRender2d();
    });
  });
  document.querySelectorAll("#skinEditorModal button[data-tool]").forEach((b) => {
    b.addEventListener("click", () => _edSetTool(b.dataset.tool));
  });

  window.addEventListener("keydown", (e) => {
    if (edModal.classList.contains("hidden")) return;
    if ((e.ctrlKey || e.metaKey) && e.code === "KeyZ") {
      e.preventDefault();
      e.stopPropagation();
      _edDoUndo();
      return;
    }
    if (document.activeElement && ["INPUT","TEXTAREA","SELECT"].includes(document.activeElement.tagName)) return;
    const codeMap = { KeyB: "brush", KeyE: "eraser", KeyI: "picker", KeyG: "fill", KeyV: "rotate" };
    if (codeMap[e.code]) _edSetTool(codeMap[e.code]);
  });

  const _edHide = () => edModal.classList.add("hidden");
  const _edSave = async (asCopy) => {
    const cleanName = (edNameInp?.value || "").trim() || "Скин";
    const model = edModelSel?.value || "classic";
    const dataUrl = _edTex.toDataURL("image/png");
    if (!asCopy) {
      if (!_edSkinObj || _edSkinObj.builtin) {
        if (typeof showToast === "function") showToast("Чтобы создать копию, нажмите «Сохранить как новый»");
        return;
      }
      const r = await window.pywebview.api.update_skin_in_library(_edSkinObj.id, cleanName, model, dataUrl);
      if (!r || !r.ok) { if (typeof showToast === "function") showToast((r && r.error) || "Ошибка сохранения"); return; }
      if (typeof showToast === "function") showToast(`Скин обновлён: ${cleanName}`);
    } else {
      const r = await window.pywebview.api.add_skin_to_library(cleanName, dataUrl, model);
      if (!r || !r.ok) { if (typeof showToast === "function") showToast((r && r.error) || "Ошибка сохранения"); return; }
      if (typeof showToast === "function") showToast(`Создан новый скин: ${cleanName}`);
    }
    _edHide();
    if (typeof loadSkinLibrary === "function") await loadSkinLibrary(true);
  };

  window.openSkinEditorModal = (skinObj) => {
    _edSkinObj = skinObj || null;
    _edHistory = [];
    _edYaw = -24; _edPitch = -8; _edZoom = 1.0;
    if (edZoomLbl) edZoomLbl.textContent = "100%";
    _edVisParts = { head: true, torso: true, rarm: true, larm: true, rleg: true, lleg: true };
    edVisBox?.querySelectorAll("button[data-vis]").forEach((b) => b.classList.add("active"));
    _edSetLayerView("both");
    _edMode = "3d";
    edMode3dBtn?.classList.add("active"); edMode2dBtn?.classList.remove("active");
    ed3dBox?.classList.remove("hidden"); ed2dWrap?.classList.add("hidden"); edParts?.classList.add("hidden");
    _edSetTool("brush");
    if (edNameInp) edNameInp.value = skinObj ? (skinObj.name || "") : "Новый скин";
    if (edModelSel) edModelSel.value = skinObj ? (skinObj.model || "classic") : (document.getElementById("skinModelSelect")?.value || "classic");
    if (edSaveBtn) edSaveBtn.classList.toggle("hidden", !skinObj || Boolean(skinObj.builtin));
    _edTexCtx.clearRect(0, 0, 64, 64);
    const fallback = typeof _createDefaultSteveSkinDataUrl === "function" ? _createDefaultSteveSkinDataUrl() : "";
    const srcUrl = (skinObj && skinObj.data_url) || (typeof _currentSkinDataUrl !== "undefined" && _currentSkinDataUrl) || fallback;
    const im = new Image();
    im.onload = () => {
      _edTexCtx.clearRect(0, 0, 64, 64);
      _edTexCtx.imageSmoothingEnabled = false;
      _edTexCtx.drawImage(im, 0, 0, Math.min(64, im.width || 64), Math.min(64, im.height || 64));
      _edRefresh();
    };
    im.src = srcUrl;
    edModal.classList.remove("hidden");
    setTimeout(_edRefresh, 20);
  };

  openEditorBtn?.addEventListener("click", () => window.openSkinEditorModal(null));
  edSaveBtn?.addEventListener("click", () => _edSave(false));
  edSaveCopyBtn?.addEventListener("click", () => _edSave(true));
  edCloseBtn?.addEventListener("click", _edHide);
  edCancelBtn?.addEventListener("click", _edHide);
  edModal.addEventListener("click", (e) => { if (e.target === edModal) _edHide(); });
});
