/* Duo Player · 扩展图标 popup：本页主要视频列表（过滤广告/短视频/小文件）+ 接力播放 */
"use strict";

var AD_RE = /(^|[\/._-])(ad|ads|advert|adv|preroll|midroll)([\/._-]|$)|doubleclick|adsystem|googlesyndication|imasdk/i;
var tabId = -1;
var merged = [];
var prefs = { fShort: true, fSmall: true };

var listEl = document.getElementById("list");
var emptyEl = document.getElementById("empty");
var tipEl = document.getElementById("tip");
var fShort = document.getElementById("fShort");
var fSmall = document.getElementById("fSmall");

function fmtDur(s) {
  if (!s) return "";
  s = Math.round(s);
  var m = Math.floor(s / 60), r = s % 60;
  return m + ":" + (r < 10 ? "0" : "") + r;
}
function fmtSize(b) {
  if (!b) return "";
  return b >= 1048576 ? (b / 1048576).toFixed(1) + "MB" : Math.round(b / 1024) + "KB";
}
function nameOf(u) {
  try {
    var p = new URL(u);
    var base = decodeURIComponent(p.pathname.split("/").pop() || "");
    return base || p.host;
  } catch (e) { return u; }
}
function hostOf(u) {
  try { return new URL(u).host; } catch (e) { return ""; }
}
/* 可直接下载的单一视频文件：http(s) 直链 + 常见视频扩展名；排除 blob/data 与 HLS _playlist_ */
function downloadable(item) {
  var u = item.url || "";
  if (!/^https?:/i.test(u)) return false;
  if (/\.m3u8(\?|#|$)/i.test(u)) return false;
  return /\.(mp4|webm|mov|m4v|ogv|ogg|mkv|avi|ts|m2ts)(\?|#|$)/i.test(u);
}
function download(item) {
  chrome.downloads.download({ url: item.url, filename: nameOf(item.url), saveAs: false }, function (id) {
    if (chrome.runtime.lastError || id === undefined) {
      tipEl.textContent = "下载失败：" + (chrome.runtime.lastError ? chrome.runtime.lastError.message : "浏览器拒绝该地址");
      tipEl.style.display = "block";
    }
  });
}

/* 过滤：广告关键词恒过滤；短视频/小文件按开关 */
function keep(item) {
  if (AD_RE.test(item.url)) return false;
  if (prefs.fShort && item.duration > 0 && item.duration < 15) return false;
  if (prefs.fSmall && !item.duration && item.size > 0 && item.size < 1048576) return false;
  return true;
}

function render() {
  var rows = merged.filter(keep);
  listEl.textContent = "";
  emptyEl.hidden = rows.length > 0;
  rows.forEach(function (item) {
    var row = document.createElement("div");
    row.className = "row";
    var info = document.createElement("div");
    info.className = "info";
    var name = document.createElement("div");
    name.className = "name";
    var fname = document.createElement("span");
    fname.className = "fname";
    fname.textContent = nameOf(item.url);
    fname.title = nameOf(item.url);
    name.appendChild(fname);
    if (item.fromPage) {
      var b = document.createElement("span");
      b.className = "badge";
      b.textContent = "播放器";
      name.appendChild(b);
    }
    if (downloadable(item)) {
      var dl = document.createElement("button");
      dl.className = "dl";
      dl.type = "button";
      dl.title = "下载此视频文件";
      dl.textContent = "下载";
      dl.addEventListener("click", function (e) { e.stopPropagation(); download(item); });
      name.appendChild(dl);
    }
    var meta = document.createElement("div");
    meta.className = "meta";
    meta.textContent = [hostOf(item.url), fmtDur(item.duration), fmtSize(item.size),
      item.w ? item.w + "×" + item.h : ""].filter(Boolean).join(" · ");
    info.appendChild(name);
    info.appendChild(meta);
    var play = document.createElement("button");
    play.className = "play";
    play.type = "button";
    play.title = "用 Duo Player 接力播放";
    play.textContent = "▶";
    row.appendChild(info);
    row.appendChild(play);
    function go(e) {
      e.stopPropagation();
      relay(item.url);
    }
    row.addEventListener("click", go);
    play.addEventListener("click", go);
    listEl.appendChild(row);
  });
}

function relay(url) {
  chrome.runtime.sendMessage({ type: "duo-relay", tabId: tabId, url: url }, function (resp) {
    void chrome.runtime.lastError;
    if (resp && resp.ok) window.close();
    else {
      tipEl.textContent = "当前页面不支持接力播放（浏览器内部页，或需刷新页面后重试）。";
      tipEl.style.display = "block";
    }
  });
}

function load() {
  tipEl.style.display = "none";
  chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
    tabId = tabs && tabs[0] ? tabs[0].id : -1;
    if (tabId < 0) { merged = []; render(); return; }
    chrome.runtime.sendMessage({ type: "duo-sniffed-tab", tabId: tabId }, function (sn) {
      void chrome.runtime.lastError;
      var sniffed = ((sn && sn.list) || []).map(function (x) {
        return { url: x.url, size: x.size || 0, duration: 0, w: 0, h: 0, fromPage: false };
      });
      chrome.tabs.sendMessage(tabId, { type: "duo-videos" }, function (pv) {
        void chrome.runtime.lastError;
        var page = ((pv && pv.list) || []).map(function (x) {
          return { url: x.url, duration: x.duration || 0, w: x.w || 0, h: x.h || 0, size: 0, fromPage: true };
        });
        /* 合并去重：播放器在播的优先（带时长/分辨率信息） */
        var byUrl = new Map();
        sniffed.forEach(function (x) { byUrl.set(x.url, x); });
        page.forEach(function (x) { byUrl.set(x.url, Object.assign({}, byUrl.get(x.url) || {}, x)); });
        merged = Array.from(byUrl.values());
        render();
      });
    });
  });
}

fShort.addEventListener("change", function () {
  prefs.fShort = fShort.checked;
  chrome.storage.local.set({ prefs: prefs });
  render();
});
fSmall.addEventListener("change", function () {
  prefs.fSmall = fSmall.checked;
  chrome.storage.local.set({ prefs: prefs });
  render();
});
document.getElementById("refresh").addEventListener("click", load);

chrome.storage.local.get({ prefs: prefs }, function (r) {
  prefs = Object.assign(prefs, r.prefs || {});
  fShort.checked = prefs.fShort;
  fSmall.checked = prefs.fSmall;
  load();
});