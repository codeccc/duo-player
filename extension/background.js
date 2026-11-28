/* Duo Player · 后台嗅探（MV3 观察式 webRequest，不改请求）
 * 三路捕获：URL 路径以 .mp4 结尾；URL 路径以 .m3u8 结尾（HLS）；
 * 或响应 Content-Type 为 video/mp4 / mpegurl。
 * 按 tab 缓存去重列表，供内容脚本在 currentSrc 为 blob 时回退挑选。 */
"use strict";

var sniffs = new Map(); // tabId -> [{url, t, size}]

function record(tabId, url, size) {
  if (tabId < 0 || !/^https?:/i.test(url)) return;
  var a = sniffs.get(tabId) || [];
  for (var i = 0; i < a.length; i++) if (a[i].url === url) return;
  a.push({ url: url, t: Date.now(), size: size || 0 });
  if (a.length > 30) a.shift();
  sniffs.set(tabId, a);
}

function header(d, name) {
  var hs = d.responseHeaders || [];
  for (var i = 0; i < hs.length; i++) {
    if (hs[i].name.toLowerCase() === name) return hs[i].value || "";
  }
  return "";
}

/* 路 1：直链 .mp4 / HLS .m3u8（含带查询串） */
chrome.webRequest.onBeforeRequest.addListener(
  function (d) { record(d.tabId, d.url, 0); },
  { urls: ["*://*/*.mp4", "*://*/*.mp4?*", "*://*/*.m3u8", "*://*/*.m3u8?*"], types: ["media", "xmlhttprequest", "object", "other"] }
);

/* 路 2：响应头 Content-Type: video/mp4（路径不带 .mp4 的直链） */
chrome.webRequest.onHeadersReceived.addListener(
  function (d) {
    if (/^video\/mp4/i.test(header(d, "content-type"))) {
      record(d.tabId, d.url, parseInt(header(d, "content-length"), 10) || 0);
    }
  },
  { urls: ["<all_urls>"], types: ["media", "xmlhttprequest"] }
);

/* 路 3：响应头 Content-Type 为 HLS 播放列表（路径不带 .m3u8 的接口） */
chrome.webRequest.onHeadersReceived.addListener(
  function (d) {
    if (/^(application\/(vnd\.apple\.mpegurl|x-mpegurl|mpegurl)|audio\/mpegurl)/i.test(header(d, "content-type"))) {
      record(d.tabId, d.url, 0);
    }
  },
  { urls: ["<all_urls>"], types: ["media", "xmlhttprequest"] }
);

/* 主框架导航：清空该 tab 旧列表，避免接力到上一页的流 */
chrome.webRequest.onBeforeRequest.addListener(
  function (d) { if (d.type === "main_frame") sniffs.delete(d.tabId); },
  { urls: ["<all_urls>"], types: ["main_frame"] }
);

chrome.tabs.onRemoved.addListener(function (id) { sniffs.delete(id); });

chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
  if (!msg) return false;
  if (msg.type === "duo-sniffed") {
    var id = sender.tab ? sender.tab.id : -1;
    sendResponse({ list: sniffs.get(id) || [] });
    return false;
  }
  /* popup 指定 tab 取嗅探列表 */
  if (msg.type === "duo-sniffed-tab") {
    sendResponse({ list: sniffs.get(msg.tabId) || [] });
    return false;
  }
  /* 接力：顶框架开弹窗 + 全框架暂停原视频（popup 与子 iframe 气泡共用） */
  if (msg.type === "duo-relay") {
    var tabId = msg.tabId != null ? msg.tabId : (sender.tab ? sender.tab.id : -1);
    if (tabId < 0 || !/^https?:/i.test(msg.url || "")) { sendResponse({ ok: false }); return false; }
    chrome.tabs.sendMessage(tabId, { type: "duo-open", url: msg.url }, { frameId: 0 }, function () {
      var err = chrome.runtime.lastError;
      chrome.tabs.sendMessage(tabId, { type: "duo-pause" }, function () {
        void chrome.runtime.lastError;
        sendResponse({ ok: !err });
      });
    });
    return true; // 异步 sendResponse
  }
  return false;
});