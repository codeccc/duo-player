/* Duo Player 键盘抢占守卫（MAIN world，document_start 注入）
 * 目的：网站自身也监听空格/方向键（如站点播放器用空格暂停）时，与 Duo 接力冲突。
 * 本守卫在页面脚本之前于 window 捕获阶段注册，弹窗展开且未收起时（由内容脚本在
 * documentElement 上置 data-duo-keys="1" 标记）最早拦截这些按键，stopImmediatePropagation
 * 阻止网站监听器收到事件，再经 window.postMessage 通知隔离世界的内容脚本转发进内核。
 * 弹窗未展开时不拦截，网站按键行为完全不受影响。 */
(function () {
  var KEYS = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", " ", "Spacebar"];
  window.addEventListener("keydown", function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (KEYS.indexOf(e.key) < 0) return;
    var de = document.documentElement;
    if (!de || de.getAttribute("data-duo-keys") !== "1") return;
    var t = e.target;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    e.stopPropagation();
    window.postMessage({ type: "duo-key-guard", key: e.key }, "*");
  }, true);
})();