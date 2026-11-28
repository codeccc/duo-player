/* Duo Player · 内容脚本：悬浮气泡 + 接力弹窗浮层 + 右下角收起图标
 * 全部 UI 挂在 shadow DOM 里，隔离页面 CSS；弹窗内核是扩展页 player.html（iframe）。
 * 气泡命中判定用「指针坐标落在视频矩形内」，穿透播放器控制层/点击遮罩；
 * 子 iframe 里只出气泡，点击后经后台路由到顶框架开弹窗。
 * 收起 = 暂停播放 + 浮层移出视口（iframe 保持渲染，进度保留）；关闭 = 移除 iframe 停止播放。 */
(function () {
  "use strict";
  if (document.getElementById("duo-player-host")) return;
  var isTop = (window.top === window);

  var host = document.createElement("div");
  host.id = "duo-player-host";
  host.style.cssText = "position:fixed;left:0;top:0;width:0;height:0;z-index:2147483647;";
  var root = host.attachShadow({ mode: "open" });
  root.innerHTML =
    '<style>' +
    '#bubble{position:fixed;display:none;align-items:center;gap:7px;padding:8px 12px;border-radius:999px;background:rgba(20,20,22,.92);color:#fff;font:500 12.5px/1 -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;cursor:pointer;box-shadow:0 6px 20px rgba(0,0,0,.35);white-space:nowrap;pointer-events:auto}' +
    '#bubble:hover{background:rgba(38,38,42,.95)}' +
    '#bubble .dot{width:7px;height:7px;border-radius:50%;background:#e50914;box-shadow:0 0 8px rgba(229,9,20,.8);flex:none}' +
    '#panel{position:fixed;display:none;flex-direction:column;width:min(1180px,96vw);height:min(880px,92vh);background:#17181c;border-radius:14px;overflow:hidden;box-shadow:0 24px 80px rgba(0,0,0,.35);pointer-events:auto}' +
    '#phead{display:flex;align-items:center;gap:8px;padding:8px 10px;background:#1d1d1f;color:#fff;cursor:move;user-select:none;flex:none}' +
    '#phead .t{font:600 12.5px/1 -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;letter-spacing:.02em;flex:none}' +
    '#psrc{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#98989d;font:400 11px/1 -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif}' +
    '#phead button{appearance:none;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.08);color:#fff;border-radius:8px;padding:5px 9px;font:500 11px/1 -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;cursor:pointer;flex:none}' +
    '#phead button:hover{background:rgba(255,255,255,.18)}' +
    '#phead button.warn:hover{background:#e50914;border-color:#e50914}' +
    '#panel iframe{flex:1;width:100%;border:0;background:#fff}' +
    '#grip{position:absolute;right:0;bottom:0;width:22px;height:22px;cursor:nwse-resize;pointer-events:auto;z-index:6;border-right:2px solid rgba(128,128,128,.65);border-bottom:2px solid rgba(128,128,128,.65);border-radius:0 0 12px 0}' +
    '#icon{position:fixed;right:18px;bottom:18px;display:none;align-items:center;justify-content:center;width:52px;height:52px;border-radius:50%;background:#17181c;color:#e50914;border:1px solid rgba(229,9,20,.5);cursor:grab;box-shadow:0 10px 30px rgba(0,0,0,.5),0 0 14px rgba(229,9,20,.25);pointer-events:auto;font-size:17px;touch-action:none;user-select:none}' +
    '#icon:hover{background:#e50914;color:#fff;border-color:#e50914}' +
    '#icon.dragging{cursor:grabbing}' +
    '</style>' +
    '<div id="bubble"><span class="dot"></span><span id="bubbleTxt">用 Duo Player 播放</span></div>' +
    (isTop
      ? '<div id="panel"><header id="phead"><span class="t">Duo Player</span><span id="psrc"></span>' +
        '<button id="bMode" type="button" title="切换 3D 拖拽模式">3D 拖拽</button>' +
        '<button id="bReset" type="button" title="复位构图">复位</button>' +
        '<button id="bMin" type="button" title="收起并暂停">—</button>' +
        '<button id="bMax" type="button" title="最大化">□</button>' +
        '<button id="bClose" class="warn" type="button" title="关闭并停止播放">×</button></header>' +
        '<iframe id="pframe" allow="autoplay; fullscreen"></iframe><div id="grip" title="拖拽调整大小"></div></div>' +
        '<div id="icon" title="展开 Duo Player">▶</div>'
      : '');
  document.documentElement.appendChild(host);

  var bubble = root.getElementById("bubble");
  var bubbleTxt = root.getElementById("bubbleTxt");
  var BUBBLE_DEFAULT = "用 Duo Player 播放";
  var curVideo = null;

  /* ---------- 气泡：指针落在哪个视频矩形内就浮在哪个播放器上 ---------- */
  function pickVideo(e) {
    var x = e.clientX, y = e.clientY;
    var seen = new Set(), cands = [];
    function add(v) { if (v && !seen.has(v)) { seen.add(v); cands.push(v); } }
    document.querySelectorAll("video").forEach(add);
    e.composedPath().forEach(function (n) {
      if (!(n instanceof Element)) return;
      if (n.tagName === "VIDEO") add(n);
      if (n.shadowRoot) n.shadowRoot.querySelectorAll("video").forEach(add);
    });
    var best = null, ba = Infinity;
    cands.forEach(function (v) {
      var r = v.getBoundingClientRect();
      if (r.width < 40 || r.height < 30) return;
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) {
        var a = r.width * r.height;
        if (a < ba) { ba = a; best = v; }
      }
    });
    return best;
  }
  function showBubble(v) {
    var r = v.getBoundingClientRect();
    curVideo = v;
    bubbleTxt.textContent = BUBBLE_DEFAULT;
    bubble.style.display = "flex";
    var bw = bubble.offsetWidth;
    var left = Math.min(Math.max(8, r.right - bw - 8), window.innerWidth - bw - 8);
    var top = r.top - 40;
    if (top < 8) top = r.top + 8;
    bubble.style.left = left + "px";
    bubble.style.top = top + "px";
  }
  function hideBubble() {
    clearTimeout(hideTimer);
    bubble.style.display = "none";
    curVideo = null;
  }
  /* 气泡浮在视频矩形外：指针移向气泡途中会扫过页面元素，
   * 立即隐藏会导致永远点不到 → 延迟 300ms，进入气泡即取消 */
  var hideTimer = 0;
  function scheduleHide() {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(hideBubble, 300);
  }
  document.addEventListener("pointerover", function (e) {
    var n = e.composedPath()[0];
    if (n instanceof Element && root.contains(n)) { clearTimeout(hideTimer); return; } // 气泡/浮层/图标自身
    var v = pickVideo(e);
    if (v) { clearTimeout(hideTimer); showBubble(v); } else scheduleHide();
  }, true);
  document.addEventListener("scroll", hideBubble, true);

  /* ---------- 取播放地址：currentSrc 优先，blob 时回退嗅探列表（mp4 优先，其次 HLS） ---------- */
  function resolveSrc(v, cb) {
    var u = v.currentSrc || v.src || "";
    if (u && /^https?:/i.test(u)) { cb(u); return; }
    chrome.runtime.sendMessage({ type: "duo-sniffed" }, function (resp) {
      void chrome.runtime.lastError;
      var list = (resp && resp.list) || [];
      var i;
      for (i = list.length - 1; i >= 0; i--) {
        try {
          if (/\.mp4$/i.test(new URL(list[i].url).pathname)) { cb(list[i].url); return; }
        } catch (err) { /* 忽略非法 URL */ }
      }
      for (i = list.length - 1; i >= 0; i--) {
        try {
          if (/\.m3u8$/i.test(new URL(list[i].url).pathname)) { cb(list[i].url); return; }
        } catch (err) { /* 忽略非法 URL */ }
      }
      cb(null);
    });
  }

  bubble.addEventListener("click", function () {
    var v = curVideo;
    if (!v) return;
    resolveSrc(v, function (u) {
      if (!u) {
        bubbleTxt.textContent = "无法接力：流媒体 / 加密视频";
        setTimeout(function () { hideBubble(); }, 1600);
        return;
      }
      if (isTop) openPanel(u);
      else chrome.runtime.sendMessage({ type: "duo-relay", url: u }, function () {
        void chrome.runtime.lastError;
        hideBubble();
      });
    });
  });

  function pauseAll() {
    document.querySelectorAll("video").forEach(function (v) {
      try { v.pause(); } catch (e) { /* 忽略 */ }
    });
  }
  function collectVideos() {
    var out = [];
    document.querySelectorAll("video").forEach(function (v) {
      var u = v.currentSrc || v.src || "";
      if (!/^https?:/i.test(u)) return;
      out.push({
        url: u,
        duration: isFinite(v.duration) ? v.duration : 0,
        w: v.videoWidth || 0,
        h: v.videoHeight || 0
      });
    });
    return out;
  }

  /* ---------- 消息：暂停 / 上报视频 / 顶框架开弹窗 ---------- */
  chrome.runtime.onMessage.addListener(function (msg) {
    if (!msg) return false;
    if (msg.type === "duo-pause") pauseAll();
    else if (msg.type === "duo-open" && isTop) openPanel(msg.url);
    return false;
  });
  chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
    if (msg && msg.type === "duo-videos") sendResponse({ list: collectVideos() });
    return false;
  });

  /* ---------- 弹窗浮层（仅顶框架） ---------- */
  if (!isTop) return;
  var panel = root.getElementById("panel");
  var phead = root.getElementById("phead");
  var psrc = root.getElementById("psrc");
  var icon = root.getElementById("icon");
  var frame = root.getElementById("pframe");
  var panelOpen = false;
  var collapsed = false;
  var savedPos = null;

  /* 键盘抢占标记：弹窗展开且未收起时置 1，供 MAIN world 的 keyguard.js 在页面脚本之前
     最早拦截空格/方向键，避免与网站自身的按键监听冲突 */
  function syncKeyGuard() {
    var de = document.documentElement;
    if (!de) return;
    if (panelOpen && !collapsed) de.setAttribute("data-duo-keys", "1");
    else de.removeAttribute("data-duo-keys");
  }

  function centerPanel() {
    var W = panel.offsetWidth, H = panel.offsetHeight;
    panel.style.left = Math.max(8, (window.innerWidth - W) / 2) + "px";
    panel.style.top = Math.max(8, (window.innerHeight - H) / 2) + "px";
  }
  function openPanel(u) {
    pauseAll();
    try { psrc.textContent = new URL(u).host; } catch (e) { psrc.textContent = u; }
    var f = document.createElement("iframe");
    f.id = "pframe";
    f.allow = "autoplay; fullscreen";
    f.src = chrome.runtime.getURL("player.html") + "?src=" + encodeURIComponent(u);
    if (frame) panel.replaceChild(f, frame); else panel.appendChild(f);
    frame = f;
    /* 载入后把焦点收进内核 iframe：空格/方向键由内核自身处理，
       不再经宿主页面转发（避免焦点留在宿主时网站监听器介入导致重载） */
    f.addEventListener("load", function () { try { f.contentWindow.focus(); } catch (e) {} });
    if (!panelOpen) { panelOpen = true; panel.style.display = "flex"; centerPanel(); }
    if (collapsed) { collapsed = false; icon.style.display = "none"; }
    if (savedPos) { panel.style.left = savedPos.left; panel.style.top = savedPos.top; }
    hideBubble();
    syncKeyGuard();
  }

  /* 标题栏拖拽移动 */
  var drag = null;
  phead.addEventListener("pointerdown", function (e) {
    if (e.target.closest("button")) return;
    if (maximized) return;
    drag = { id: e.pointerId, px: e.clientX, py: e.clientY,
             x: parseFloat(panel.style.left) || 0, y: parseFloat(panel.style.top) || 0 };
    phead.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  phead.addEventListener("pointermove", function (e) {
    if (!drag || e.pointerId !== drag.id) return;
    var W = panel.offsetWidth;
    var x = drag.x + e.clientX - drag.px;
    var y = drag.y + e.clientY - drag.py;
    panel.style.left = Math.min(Math.max(-W + 80, x), window.innerWidth - 80) + "px";
    panel.style.top = Math.min(Math.max(0, y), window.innerHeight - 40) + "px";
  });
  function endDrag(e) {
    if (drag && e.pointerId === drag.id) drag = null;
  }
  phead.addEventListener("pointerup", endDrag);
  phead.addEventListener("pointercancel", endDrag);

  /* 右下角拖拽调整弹窗大小（iframe 随之伸缩，内核 fitScene 自动重排 Duo） */
  var grip = root.getElementById("grip");
  var rs = null;
  grip.addEventListener("pointerdown", function (e) {
    rs = { id: e.pointerId, px: e.clientX, py: e.clientY, w: panel.offsetWidth, h: panel.offsetHeight };
    grip.setPointerCapture(e.pointerId);
    e.preventDefault(); e.stopPropagation();
  });
  grip.addEventListener("pointermove", function (e) {
    if (!rs || e.pointerId !== rs.id) return;
    var w = Math.min(Math.max(480, rs.w + e.clientX - rs.px), window.innerWidth - 16);
    var h = Math.min(Math.max(360, rs.h + e.clientY - rs.py), window.innerHeight - 16);
    panel.style.width = w + "px";
    panel.style.height = h + "px";
  });
  function endResize(e) { if (rs && e.pointerId === rs.id) rs = null; }
  grip.addEventListener("pointerup", endResize);
  grip.addEventListener("pointercancel", endResize);

  /* 最大化：占满浏览器视口；再点还原到之前的大小/位置（最大化时禁用拖动与右下角缩放） */
  var bMax = root.getElementById("bMax");
  var maximized = false, preMax = null;
  function toggleMax() {
    if (!maximized) {
      preMax = { left: panel.style.left, top: panel.style.top, width: panel.style.width, height: panel.style.height };
      panel.style.left = "0px"; panel.style.top = "0px";
      panel.style.width = window.innerWidth + "px";
      panel.style.height = window.innerHeight + "px";
      panel.style.borderRadius = "0";
      grip.style.display = "none";
      maximized = true;
      bMax.textContent = "❐"; bMax.title = "还原";
      cmd("theater");
    } else {
      panel.style.left = preMax.left; panel.style.top = preMax.top;
      panel.style.width = preMax.width; panel.style.height = preMax.height;
      panel.style.borderRadius = "";
      grip.style.display = "";
      maximized = false;
      bMax.textContent = "□"; bMax.title = "最大化";
      cmd("theater-off");
    }
  }
  bMax.addEventListener("click", toggleMax);
  window.addEventListener("resize", function () {
    if (maximized) {
      panel.style.width = window.innerWidth + "px";
      panel.style.height = window.innerHeight + "px";
    }
  });

  /* 收起：暂停播放 + 移出视口（iframe 保持渲染，进度保留）；右下角图标接管入口 */
  root.getElementById("bMin").addEventListener("click", function () {
    cmd("pause");
    savedPos = { left: panel.style.left, top: panel.style.top };
    panel.style.left = "-100000px";
    panel.style.top = "0px";
    collapsed = true;
    icon.style.display = "flex";
    syncKeyGuard();
  });
  /* 收起后恢复：移回原位 + 继续播放 + 重放开屏展开动画 */
  function restorePanel() {
    if (savedPos) { panel.style.left = savedPos.left; panel.style.top = savedPos.top; }
    else centerPanel();
    collapsed = false;
    icon.style.display = "none";
    cmd("resume");
    cmd("unfold");
    syncKeyGuard();
  }

  /* 右下角入口：可拖动 + 记忆位置（chrome.storage.local），轻点恢复弹窗 */
  var iconPos = null, iconDrag = null, iconMoved = false;
  function clampIcon(left, top) {
    var w = icon.offsetWidth || 52, h = icon.offsetHeight || 52;
    return {
      left: Math.min(Math.max(4, left), window.innerWidth - w - 4),
      top: Math.min(Math.max(4, top), window.innerHeight - h - 4)
    };
  }
  function applyIconPos() {
    if (!iconPos) return;
    icon.style.left = iconPos.left + "px";
    icon.style.top = iconPos.top + "px";
    icon.style.right = "auto";
    icon.style.bottom = "auto";
  }
  chrome.storage.local.get({ duoMiniPos: null }, function (r) {
    void chrome.runtime.lastError;
    if (r && r.duoMiniPos) {
      iconPos = clampIcon(r.duoMiniPos.left, r.duoMiniPos.top);
      applyIconPos();
    }
  });
  icon.addEventListener("pointerdown", function (e) {
    var w = icon.offsetWidth || 52, h = icon.offsetHeight || 52;
    iconDrag = {
      id: e.pointerId, px: e.clientX, py: e.clientY,
      left: parseFloat(icon.style.left) || (window.innerWidth - 18 - w),
      top: parseFloat(icon.style.top) || (window.innerHeight - 18 - h)
    };
    iconMoved = false;
    icon.classList.add("dragging");
    icon.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  icon.addEventListener("pointermove", function (e) {
    if (!iconDrag || e.pointerId !== iconDrag.id) return;
    var dx = e.clientX - iconDrag.px, dy = e.clientY - iconDrag.py;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) iconMoved = true;
    var p = clampIcon(iconDrag.left + dx, iconDrag.top + dy);
    icon.style.left = p.left + "px";
    icon.style.top = p.top + "px";
    icon.style.right = "auto";
    icon.style.bottom = "auto";
  });
  function endIconDrag(e) {
    if (!iconDrag || e.pointerId !== iconDrag.id) return;
    iconDrag = null;
    icon.classList.remove("dragging");
    if (iconMoved) {
      iconPos = { left: parseFloat(icon.style.left), top: parseFloat(icon.style.top) };
      chrome.storage.local.set({ duoMiniPos: iconPos });
    } else {
      restorePanel();
    }
  }
  icon.addEventListener("pointerup", endIconDrag);
  icon.addEventListener("pointercancel", endIconDrag);
  window.addEventListener("resize", function () {
    if (iconPos) { iconPos = clampIcon(iconPos.left, iconPos.top); applyIconPos(); }
  });
  /* 关闭：移除 iframe，停止解码与播放 */
  root.getElementById("bClose").addEventListener("click", function () {
    if (frame) frame.remove();
    frame = null;
    panel.style.display = "none";
    panelOpen = false;
    collapsed = false;
    savedPos = null;
    icon.style.display = "none";
    if (maximized) { panel.style.width = preMax.width; panel.style.height = preMax.height; panel.style.borderRadius = ""; }
    maximized = false; preMax = null;
    bMax.textContent = "□"; bMax.title = "最大化";
    grip.style.display = "";
    syncKeyGuard();
  });
  /* 浮层标题栏按钮 → iframe 内核命令 */
  function cmd(c) {
    if (frame && frame.contentWindow) frame.contentWindow.postMessage({ type: "duo-cmd", cmd: c }, "*");
  }
  root.getElementById("bMode").addEventListener("click", function () { cmd("mode"); });
  root.getElementById("bReset").addEventListener("click", function () { cmd("reset"); });

  /* 键盘接力统一由 keyguard.js（MAIN world）负责：焦点在宿主页面时它最早拦截
     ←/→/↑/↓/空格 并 preventDefault + stopImmediatePropagation，再 postMessage 转来。
     此处不再另设 isolated-world keydown 监听——否则同一次按键会被转发两遍（双重切换）。
     焦点在内核 iframe 时由 player.js 自身处理，不经此路径。 */

  /* keyguard.js（MAIN world）已在页面脚本之前拦截按键并阻止网站监听器，
     这里把它转来的按键消息接力进内核 iframe */
  window.addEventListener("message", function (e) {
    if (e.data && e.data.type === "duo-key-guard" && frame && frame.contentWindow) {
      frame.contentWindow.postMessage({ type: "duo-cmd", cmd: "key", key: e.data.key }, "*");
    }
  });
})();