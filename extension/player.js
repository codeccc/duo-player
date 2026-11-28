(function(){
  "use strict";

  /* 旧版 Chromium 标记：Chrome 119 之前不支持用 writing-mode 竖排表单控件 */
  var cm = /Chrome\/(\d+)/.exec(navigator.userAgent);
  var isLegacy = !!(cm && parseInt(cm[1], 10) < 119);
  if(isLegacy) document.documentElement.classList.add('legacy');
  var desktopMQ = window.matchMedia('(min-width:601px)');
  /* 旧版原生竖向滑块：最大值在上端，需要在 JS 里反转取值，保持「上=0°、下=180°」 */
  function legacyVert(){ return isLegacy && desktopMQ.matches; }

  var scene = document.getElementById('scene');
  var duo   = document.getElementById('duo');
  var mediaTop = document.getElementById('mediaTop');
  var vidTop = document.getElementById('vidTop');
  var vidRef = document.getElementById('vidRef');
  var empty  = document.getElementById('empty');
  var screenBot = document.getElementById('screenBot');
  var fileIn = document.getElementById('file');
  var playBtn = document.getElementById('playBtn');
  var zoomBadge = document.getElementById('zoomBadge');
  var ctl = document.getElementById('ctl');
  var foldVal = document.getElementById('foldVal');
  var tipEl = document.getElementById('tip');
  var fillEl = document.getElementById('fill');
  var knobEl = document.getElementById('knob');
  var tCur = document.getElementById('tCur');
  var tRem = document.getElementById('tRem');
  var trackEl = document.getElementById('track');

  function tip(msg){
    tipEl.textContent = msg || '';
  }

  /* ---------- 四个圆角的厚度封边 ---------- */
  function sealCorners(){
    var cs = getComputedStyle(scene);
    var pw  = parseFloat(cs.getPropertyValue('--pw'))  || 34;
    var ph  = parseFloat(cs.getPropertyValue('--ph'))  || 23.8;
    var bez = parseFloat(cs.getPropertyValue('--bez')) || 0.55;
    var W = pw + 2 * bez, H = ph + bez;
    var r = 1.8, N = 4, D2R = Math.PI / 180;

    var jobs = [
      { el: document.querySelector('.panel-top'), arcs: [[r, r, 180, 270], [W - r, r, 270, 360]] },
      { el: document.querySelector('.panel-bot'), arcs: [[r, H - r, 90, 180], [W - r, H - r, 0, 90]] }
    ];
    jobs.forEach(function(job){
      job.arcs.forEach(function(arc){
        var cx = arc[0], cy = arc[1], a0 = arc[2], a1 = arc[3];
        for(var i = 0; i < N; i++){
          var t0 = (a0 + (a1 - a0) * i / N) * D2R;
          var t1 = (a0 + (a1 - a0) * (i + 1) / N) * D2R;
          var x0 = cx + r * Math.cos(t0), y0 = cy + r * Math.sin(t0);
          var x1 = cx + r * Math.cos(t1), y1 = cy + r * Math.sin(t1);
          var chord = Math.sqrt((x1 - x0) * (x1 - x0) + (y1 - y0) * (y1 - y0));
          var ang = Math.atan2(y1 - y0, x1 - x0) / D2R;
          var f = document.createElement('div');
          f.className = 'corner';
          f.style.left = x0.toFixed(3) + 'em';
          f.style.top = y0.toFixed(3) + 'em';
          f.style.width = chord.toFixed(3) + 'em';
          f.style.transformOrigin = '0 0';
          f.style.transform = 'rotate(' + ang.toFixed(2) + 'deg) rotateX(-90deg)';
          job.el.appendChild(f);
        }
      });
    });
  }

  /* ---------- 角度数值跟随滑块 ---------- */
  var phoneMQ = window.matchMedia('(max-width:600px)');
  var foldIn = document.getElementById('fold');
  var lastOpen = 40;
  function currentOpen(){
    var raw = parseFloat(foldIn.value);
    return legacyVert() ? 180 - raw : raw;
  }
  function syncFoldRange(){
    foldIn.value = legacyVert() ? (180 - lastOpen) : lastOpen;
  }
  function positionFoldVal(){
    if(phoneMQ.matches){
      foldVal.style.top = '';
      foldVal.style.left = '';
      return;
    }
    var v = currentOpen() / 180;
    var H = foldIn.clientHeight || 400, th = 14.4;
    foldVal.style.left = '';
    foldVal.style.top = (th / 2 + v * (H - th)) + 'px';
  }

  var st = { z: 1, x: 0, y: 0 };
  var natW = 0, natH = 0;
  var view = { yaw: 0, tilt: -6 };
  var loaded = false;
  var curUrl = null;

  function boxW(){ return mediaTop.clientWidth  || 240; }
  function boxH(){ return mediaTop.clientHeight || 320; }

  function clampPan(){
    var bw = boxW(), bh = boxH();
    var kx = 0, ky = 0;
    if(natW && natH){
      var s = Math.max(bw / natW, bh / natH);
      var dispW = natW * s, dispH = natH * s;
      kx = Math.max(0, (dispW * st.z - bw) / (2 * st.z));
      ky = Math.max(0, (dispH * st.z - bh) / (2 * st.z));
    }else{
      kx = Math.max(0, (st.z - 1) * bw / (2 * st.z));
      ky = Math.max(0, (st.z - 1) * bh / (2 * st.z));
    }
    st.x = Math.min(kx, Math.max(-kx, st.x));
    st.y = Math.min(ky, Math.max(-ky, st.y));
  }

  function render(){
    duo.style.setProperty('--img-z', st.z.toFixed(3));
    duo.style.setProperty('--img-x', st.x.toFixed(1) + 'px');
    duo.style.setProperty('--img-y', st.y.toFixed(1) + 'px');
  }

  function renderView(){
    scene.style.setProperty('--yaw', view.yaw.toFixed(1) + 'deg');
    scene.style.setProperty('--tilt', view.tilt.toFixed(1) + 'deg');
    centerDevice();
  }

  /* ---------- 双 video 同源：主路出声，反射路恒静音 ---------- */
  var RATES = [1, 1.5, 2, 0.5];
  var rateIdx = 0;

  /* HLS（m3u8）接力：双 video 各挂一个 Hls 实例，保持同源双路架构，
   * 同步/seek/倍速逻辑与普通 mp4 完全一致 */
  var hlsTop = null, hlsRef = null;
  var hlsDuration = 0; // 原生 duration 不可用（EVENT/直播型列表）时，用 LEVEL_LOADED 的总时长兜底
  function destroyHls(){
    if(hlsTop){ hlsTop.destroy(); hlsTop = null; }
    if(hlsRef){ hlsRef.destroy(); hlsRef = null; }
  }

  function setSource(url, isBlob){
    tip('');
    loaded = false;
    natW = 0; natH = 0;
    destroyHls();
    [vidTop, vidRef].forEach(function(v){
      v.pause();
      v.removeAttribute('src');
      v.load();
    });
    vidRef.muted = true;
    vidTop.muted = muteOn;
    var isHls = /\.m3u8($|\?)/i.test(url);
    hlsDuration = 0;
    if(isHls && window.Hls && window.Hls.isSupported()){
      hlsTop = new window.Hls();
      hlsRef = new window.Hls();
      hlsTop.loadSource(url); hlsRef.loadSource(url);
      hlsTop.attachMedia(vidTop); hlsRef.attachMedia(vidRef);
      /* 主路锁定最高清晰度（ABR 默认从低档起步会糊）；反射路本就要模糊压暗，锁最低档省带宽 */
      function lockLevel(hls, pick){
        hls.on(window.Hls.Events.MANIFEST_PARSED, function(){
          var lv = hls.levels;
          if(!lv || !lv.length) return;
          var best = 0;
          for(var i = 1; i < lv.length; i++){
            var a = lv[i].height || 0, b = lv[best].height || 0;
            if(pick === 'hi' ? a > b : a < b) best = i;
          }
          hls.currentLevel = best;
        });
      }
      lockLevel(hlsTop, 'hi');
      lockLevel(hlsRef, 'lo');
      /* 元数据就绪后再试一次自动播放（默认有声，被拦截时回落静音） */
      hlsTop.on(window.Hls.Events.MANIFEST_PARSED, function(){ attemptPlay(); });
      hlsTop.on(window.Hls.Events.LEVEL_LOADED, function(ev, data){
        if(data && data.details && data.details.totalduration) hlsDuration = data.details.totalduration;
        updateProgress();
      });
      hlsTop.on(window.Hls.Events.ERROR, function(ev, data){
        if(data && data.fatal) tip('视频流加载失败：' + (data.details || data.type));
      });
    } else if(isHls && vidTop.canPlayType('application/vnd.apple.mpegurl')){
      vidTop.src = url; vidRef.src = url;
      vidTop.load(); vidRef.load();
    } else if(isHls){
      tip('当前浏览器不支持此视频流格式');
      return;
    } else {
      vidTop.src = url;
      vidRef.src = url;
      vidTop.load(); vidRef.load();
    }
    vidTop.loop = loopOn; vidRef.loop = loopOn;
    vidTop.playbackRate = RATES[rateIdx];
    vidRef.playbackRate = RATES[rateIdx];
    if(curUrl && curUrl !== url) URL.revokeObjectURL(curUrl);
    curUrl = isBlob ? url : null;
  }

  function onMeta(){
    natW = vidTop.videoWidth; natH = vidTop.videoHeight;
    loaded = true;
    empty.style.opacity = '0';
    setTimeout(function(){ empty.style.display = 'none'; }, 360);
    st.z = 1; st.x = 0; st.y = 0;
    clampPan(); render(); flashZoom();
    updateProgress();
    syncRef(true);
    /* 首屏尝试自动播放（默认有声，被拦截时回落静音） */
    attemptPlay();
  }

  /* 默认有声自动播放；浏览器拦截时回落静音播放，并提示用户手动开声音 */
  function attemptPlay(){
    var p = vidTop.play();
    if(p && p.catch) p.catch(function(){
      if(!vidTop.muted){
        vidTop.muted = true; muteOn = true;
        muteBtn.classList.add('on'); if(fsMute) fsMute.classList.add('on');
        tip('浏览器拦截了有声自动播放，已先静音播放；点控制层喇叭图标即可开声音。');
        var p2 = vidTop.play();
        if(p2 && p2.catch) p2.catch(function(){ setPlayingUI(false); });
      }else{
        setPlayingUI(false);
      }
    });
  }

  vidTop.addEventListener('loadedmetadata', onMeta);
  vidTop.addEventListener('error', function(){
    loaded = false;
    empty.style.display = '';
    empty.style.opacity = '1';
    tip('该地址无法播放（可能受跨域、格式或权限限制）。可改用本地视频文件。');
  });
  vidRef.addEventListener('error', function(){
    tip('倒影加载失败，仅上半屏播放（不影响主画面）。');
  });

  /* 同步：主路事件驱动 + 漂移纠正（>80ms 拉回） */
  function syncRef(force){
    if(!isFinite(vidTop.currentTime)) return;
    var d = Math.abs(vidRef.currentTime - vidTop.currentTime);
    if(force || d > 0.08){
      try{ vidRef.currentTime = vidTop.currentTime; }catch(e){}
    }
    vidRef.playbackRate = vidTop.playbackRate;
  }
  vidTop.addEventListener('play', function(){
    setPlayingUI(true);
    syncRef(true);
    var p = vidRef.play();
    if(p && p.catch) p.catch(function(){});
    startAmbient();
  });
  vidTop.addEventListener('pause', function(){
    setPlayingUI(false);
    vidRef.pause();
    syncRef(true);
  });
  vidTop.addEventListener('seeking', function(){ syncRef(true); });
  vidTop.addEventListener('seeked', function(){ syncRef(true); updateProgress(); });
  vidTop.addEventListener('ratechange', function(){ vidRef.playbackRate = vidTop.playbackRate; });
  vidTop.addEventListener('timeupdate', function(){ updateProgress(); syncRef(false); });
  vidTop.addEventListener('durationchange', updateProgress);
  vidTop.addEventListener('ended', function(){ setPlayingUI(false); vidRef.pause(); });
  vidTop.addEventListener('waiting', function(){ vidRef.pause(); });
  vidTop.addEventListener('playing', function(){
    if(!vidTop.paused){ syncRef(true); var p = vidRef.play(); if(p && p.catch) p.catch(function(){}); }
  });

  function setPlayingUI(on){ playBtn.dataset.playing = on ? '1' : '0'; if(fsPlay) fsPlay.dataset.playing = on ? '1' : '0'; }

  function fmt(t){
    if(!isFinite(t) || t < 0) t = 0;
    t = Math.floor(t);
    var m = Math.floor(t / 60), s = t % 60;
    var h = Math.floor(m / 60);
    if(h > 0){ return h + ':' + String(m % 60).padStart(2,'0') + ':' + String(s).padStart(2,'0'); }
    return m + ':' + String(s).padStart(2,'0');
  }
  function updateProgress(){
    var d = vidTop.duration;
    if(!isFinite(d) || d <= 0) d = hlsDuration;
    var p = (isFinite(d) && d > 0) ? (vidTop.currentTime / d) : 0;
    var pct = (p * 100).toFixed(2) + '%';
    fillEl.style.width = pct;
    knobEl.style.left = pct;
    tCur.textContent = fmt(vidTop.currentTime);
    tRem.textContent = '−' + fmt(isFinite(d) ? d - vidTop.currentTime : 0);
    if(fsFill){ fsFill.style.width = pct; fsKnob.style.left = pct; fsCur.textContent = tCur.textContent; fsRem.textContent = tRem.textContent; }
  }

  /* ---------- 环境光：每秒抽一帧取平均色 ---------- */
  var ambCanvas = document.createElement('canvas');
  ambCanvas.width = 24; ambCanvas.height = 24;
  var ambCtx = ambCanvas.getContext('2d', { willReadFrequently: true });
  var ambTimer = null;
  function sampleAmbient(){
    if(!loaded || vidTop.readyState < 2) return;
    try{
      ambCtx.drawImage(vidTop, 0, 0, 24, 24);
      var data = ambCtx.getImageData(0, 0, 24, 24).data;
      var r = 0, g = 0, b = 0, n = 0;
      for(var i = 0; i < data.length; i += 4){
        var lum = (data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114);
        if(lum < 14) continue;
        r += data[i]; g += data[i + 1]; b += data[i + 2]; n++;
      }
      if(!n) return;
      r /= n; g /= n; b /= n;
      var avg = (r + g + b) / 3, sat = 1.6;
      r = Math.min(255, avg + (r - avg) * sat + 10);
      g = Math.min(255, avg + (g - avg) * sat + 10);
      b = Math.min(255, avg + (b - avg) * sat + 10);
      scene.style.setProperty('--amb', (r|0) + ' ' + (g|0) + ' ' + (b|0));
    }catch(e){
      /* 跨域画面污染画布：停止采样，保留默认环境光 */
      stopAmbient();
    }
  }
  function startAmbient(){
    if(ambTimer) return;
    sampleAmbient();
    ambTimer = setInterval(sampleAmbient, 1000);
  }
  function stopAmbient(){ clearInterval(ambTimer); ambTimer = null; }

  /* ---------- 载入：本机文件 / 网络地址 ---------- */
  function loadFile(file){
    if(!file) return;
    if(file.type && file.type.indexOf('video/') !== 0){
      tip('请选择视频文件（mp4 / webm / mov）。');
      return;
    }
    setSource(URL.createObjectURL(file), true);
  }
  function loadUrl(){
    var u = (document.getElementById('url').value || '').trim();
    if(!u){ tip('请先填写播放地址。'); return; }
    if(!/^(https?:|blob:|data:)/i.test(u)) u = 'https://' + u;
    /* 网络源尝试 CORS 协商，成功才能抽帧做环境光 */
    vidTop.crossOrigin = 'anonymous';
    vidRef.crossOrigin = 'anonymous';
    setSource(u, false);
  }

  function pick(){ fileIn.value = ''; fileIn.click(); }
  document.getElementById('pick').addEventListener('click', pick);
  document.getElementById('loadUrl').addEventListener('click', loadUrl);
  document.getElementById('url').addEventListener('keydown', function(e){
    if(e.key === 'Enter'){ e.preventDefault(); loadUrl(); }
  });
  fileIn.addEventListener('change', function(e){
    if(e.target.files && e.target.files[0]) loadFile(e.target.files[0]);
  });
  mediaTop.addEventListener('dblclick', function(e){ e.preventDefault(); pick(); });

  ['dragenter','dragover'].forEach(function(t){
    document.addEventListener(t, function(e){ e.preventDefault(); });
  });
  document.addEventListener('drop', function(e){
    e.preventDefault();
    var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if(f){ loadFile(f); return; }
    var txt = e.dataTransfer && e.dataTransfer.getData('text');
    if(txt){ document.getElementById('url').value = txt; loadUrl(); }
  });

  /* ---------- 控制层：播放 / ±10s / 拖动进度 / 静音 / 倍速 / 循环 ----------
     Edge 134 在 3D 变换子树里会把 click/pointerup 命中到父级（.deck/.ctl），
     按钮自身的 click 永不触发（折叠角/模糊滑条在 3D 子树外，故正常）。
     改为在 ctl 上统一监听 pointerdown，用 elementFromPoint 取真实命中元素，
     Chrome / Edge 行为一致；键盘 Enter/Space 仍走 click（600ms 内去重）。 */
  var muteOn = false, loopOn = false;
  var muteBtn = document.getElementById('muteBtn');
  var rateBtn = document.getElementById('rateBtn');
  function rateText(){ return RATES[rateIdx].toFixed(1) + 'X'; }
  muteBtn.classList.toggle('on', muteOn);
  rateBtn.textContent = rateText();

  function togglePlay(){
    if(!loaded){ pick(); return; }
    if(vidTop.paused){
      var p = vidTop.play(); if(p && p.catch) p.catch(function(){ tip('浏览器拒绝了播放，请再点一次播放键。'); });
    }else{
      vidTop.pause();
    }
  }
  function ctlAction(btn){
    var id = btn.id;
    if(id === 'playBtn'){
      togglePlay();
    }else if(id === 'back10'){
      if(!loaded) return;
      vidTop.currentTime = Math.max(0, vidTop.currentTime - 10);
    }else if(id === 'fwd10'){
      if(!loaded) return;
      var d = isFinite(vidTop.duration) ? vidTop.duration : vidTop.currentTime + 10;
      vidTop.currentTime = Math.min(d, vidTop.currentTime + 10);
    }else if(id === 'muteBtn'){
      muteOn = !muteOn;
      vidTop.muted = muteOn;
      vidRef.muted = true;               /* 反射路永远静音，避免回声 */
      muteBtn.classList.toggle('on', muteOn);
      if(fsMute) fsMute.classList.toggle('on', muteOn);
      paintFsVol();
    }else if(id === 'rateBtn'){
      rateIdx = (rateIdx + 1) % RATES.length;
      vidTop.playbackRate = RATES[rateIdx];
      vidRef.playbackRate = RATES[rateIdx];
      rateBtn.textContent = rateText();
      rateBtn.classList.toggle('on', RATES[rateIdx] !== 1);
      if(fsRate){ fsRate.textContent = rateText(); fsRate.classList.toggle('on', RATES[rateIdx] !== 1); }
    }else if(id === 'fsBtn'){
      enterVideoFullscreen();
    }else{
      return;
    }
    poke();
  }

  /* 命中解析：先按事件 target，再退回 elementFromPoint（绕开 3D 子树命中偏移） */
  function resolveAt(e, sel){
    var t = e.target && e.target.closest ? e.target.closest(sel) : null;
    if(t) return t;
    var el = document.elementFromPoint(e.clientX, e.clientY);
    return el && el.closest ? el.closest(sel) : null;
  }

  /* 进度条拖动 seek */
  var seeking = null;
  function seekTo(clientX){
    var r = trackEl.getBoundingClientRect();
    var p = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
    var d = vidTop.duration;
    if(!isFinite(d) || d <= 0) d = hlsDuration;
    if(isFinite(d) && d > 0){
      vidTop.currentTime = p * d;
      updateProgress();
    }
  }

  var lastPointerTap = 0;
  ctl.addEventListener('pointerdown', function(e){
    lastPointerTap = Date.now();
    var btn = resolveAt(e, '.btn-round,.pill');
    if(btn){ e.stopPropagation(); e.preventDefault(); ctlAction(btn); return; }
    var trk = resolveAt(e, '.track');
    if(trk && loaded){
      e.stopPropagation();
      seeking = e.pointerId;
      try{ ctl.setPointerCapture(e.pointerId); }catch(err){}
      seekTo(e.clientX);
      poke();
      e.preventDefault();
    }
  });
  ctl.addEventListener('pointermove', function(e){
    if(seeking !== e.pointerId) return;
    e.stopPropagation();
    seekTo(e.clientX);
    poke();
  });
  function endSeek(e){
    if(seeking === e.pointerId){ seeking = null; syncRef(true); }
  }
  ctl.addEventListener('pointerup', endSeek);
  ctl.addEventListener('pointercancel', endSeek);
  /* 键盘可达性：Enter/Space 触发 click；鼠标/触摸已在 pointerdown 处理，600ms 内去重 */
  ctl.addEventListener('click', function(e){
    if(Date.now() - lastPointerTap < 600) return;
    var btn = e.target && e.target.closest ? e.target.closest('.btn-round,.pill') : null;
    if(btn){ e.stopPropagation(); ctlAction(btn); }
  });

  /* ---------- 视频真全屏：把 vidTop 临时移入扁平全屏舞台，退出再移回上半屏 ----------
     复用同一个 video 元素，HLS 实例 / 进度 / 倍速 / 静音全部保留，无需第二路同步。 */
  var fsStage = document.getElementById('fsStage');
  var fsCtl = document.getElementById('fsCtl');
  var fsPlay = document.getElementById('fsPlay');
  var fsMute = document.getElementById('fsMute');
  var fsRate = document.getElementById('fsRate');
  var fsVol = document.getElementById('fsVol');
  var fsTrack = document.getElementById('fsTrack');
  var fsFill = document.getElementById('fsFill');
  var fsKnob = document.getElementById('fsKnob');
  var fsCur = document.getElementById('fsCur');
  var fsRem = document.getElementById('fsRem');
  var fsIdleTimer = null, seekingFs = null;

  function pokeFs(){
    fsStage.classList.remove('idle');
    clearTimeout(fsIdleTimer);
    fsIdleTimer = setTimeout(function(){ fsStage.classList.add('idle'); }, 3200);
  }
  function syncFsUI(){
    fsPlay.dataset.playing = vidTop.paused ? '0' : '1';
    fsMute.classList.toggle('on', muteOn);
    fsRate.textContent = rateText();
    fsRate.classList.toggle('on', RATES[rateIdx] !== 1);
    if(fsVol) fsVol.value = String(vidTop.volume);
    paintFsVol();
    updateProgress();
  }
  function enterVideoFullscreen(){
    if(!loaded){ tip('请先载入视频再全屏。'); return; }
    fsStage.appendChild(vidTop);
    if(toastEl) fsStage.appendChild(toastEl);
    fsStage.classList.add('active');
    syncFsUI();
    pokeFs();
    /* 对整个文档请求全屏：跨源 iframe 内对子元素请求全屏在部分浏览器会渲染异常，
       改为全屏 documentElement（浏览器会把 iframe 撑满整屏），fsStage 覆盖层随之铺满 */
    var fsEl = document.documentElement;
    if(fsEl.requestFullscreen){
      var p = fsEl.requestFullscreen();
      if(p && p.catch) p.catch(function(){ /* 被拒绝时退化为覆盖视口的伪全屏 */ });
    }
  }
  function exitVideoFullscreen(){
    if(!fsStage.classList.contains('active')) return;
    fsStage.classList.remove('active', 'idle');
    clearTimeout(fsIdleTimer);
    mediaTop.appendChild(vidTop);
    if(toastEl) document.body.appendChild(toastEl);
    if(document.fullscreenElement && document.exitFullscreen) document.exitFullscreen();
    syncRef(true); updateProgress(); fitScene(); render();
  }
  document.addEventListener('fullscreenchange', function(){
    /* 仅处理退出：全屏元素消失（按 Esc / 系统退出）且覆盖层仍在 → 收回视频 */
    if(!document.fullscreenElement && fsStage.classList.contains('active')){
      exitVideoFullscreen();
    }
  });
  fsStage.addEventListener('pointermove', pokeFs);
  fsStage.addEventListener('pointerdown', pokeFs);
  /* 全屏单击视频画面 → 暂停/播放（点在底部控制栏内不触发，避免与按钮/进度条冲突） */
  fsStage.addEventListener('click', function(e){
    if(e.target && e.target.closest && e.target.closest('#fsCtl')) return;
    if(!loaded) return;
    togglePlay();
    showToast(vidTop.paused ? '⏸ 已暂停' : '▶ 播放');
    pokeFs();
  });

  function seekToFs(clientX){
    var r = fsTrack.getBoundingClientRect();
    var p = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
    var d = vidTop.duration;
    if(!isFinite(d) || d <= 0) d = hlsDuration;
    if(isFinite(d) && d > 0){ vidTop.currentTime = p * d; updateProgress(); }
  }
  function fsExit(){ if(document.fullscreenElement) document.exitFullscreen(); else exitVideoFullscreen(); }
  /* 音量：滑条 / 键盘 ↑↓ 共用；调高时自动解除静音 */
  function paintFsVol(){ if(fsVol) fsVol.style.setProperty('--p', ((muteOn ? 0 : vidTop.volume) * 100).toFixed(1) + '%'); }
  function setVolume(v){
    v = Math.min(1, Math.max(0, v));
    vidTop.volume = v;
    if(v > 0 && muteOn){
      muteOn = false; vidTop.muted = false;
      muteBtn.classList.remove('on'); if(fsMute) fsMute.classList.remove('on');
    }
    if(fsVol) fsVol.value = String(v);
    paintFsVol();
    pokeFs();
  }
  if(fsVol) fsVol.addEventListener('input', function(){ setVolume(parseFloat(fsVol.value)); });

  /* ---------- 键盘操作悬浮提示 + 方向键调整（Duo 与全屏共用） ---------- */
  var toastEl = document.getElementById('kbdToast');
  var toastTimer = null;
  function showToast(msg){
    if(!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function(){ toastEl.classList.remove('show'); }, 1000);
  }
  function adjustByKey(key){
    if(!loaded) return;
    var d = vidTop.duration;
    if(!isFinite(d) || d <= 0) d = hlsDuration;
    if(key === 'ArrowLeft'){
      vidTop.currentTime = Math.max(0, vidTop.currentTime - 5);
      syncRef(true); updateProgress();
      showToast('⏪ 快退 5s · ' + fmt(vidTop.currentTime));
    }else if(key === 'ArrowRight'){
      vidTop.currentTime = Math.min(isFinite(d) && d > 0 ? d : vidTop.currentTime + 5, vidTop.currentTime + 5);
      syncRef(true); updateProgress();
      showToast('⏩ 快进 5s · ' + fmt(vidTop.currentTime));
    }else if(key === 'ArrowUp'){
      setVolume(vidTop.volume + 0.05);
      showToast('🔊 音量 ' + Math.round(vidTop.volume * 100) + '%');
    }else if(key === 'ArrowDown'){
      setVolume(vidTop.volume - 0.05);
      showToast('🔉 音量 ' + Math.round(vidTop.volume * 100) + '%');
    }else if(key === ' ' || key === 'Spacebar'){
      togglePlay();
      showToast(vidTop.paused ? '⏸ 已暂停' : '▶ 播放');
    }else{
      return;
    }
    pokeFs();
  }
  var fsMap = { fsPlay: 'playBtn', fsBack: 'back10', fsFwd: 'fwd10', fsMute: 'muteBtn', fsRate: 'rateBtn' };
  fsCtl.addEventListener('pointerdown', function(e){
    e.stopPropagation();
    lastPointerTap = Date.now();
    var btn = resolveAt(e, '.btn-round,.pill');
    if(btn){
      e.preventDefault();
      if(btn.id === 'fsExit'){ fsExit(); pokeFs(); return; }
      if(fsMap[btn.id]) ctlAction({ id: fsMap[btn.id] });
      pokeFs();
      return;
    }
    var trk = resolveAt(e, '.track');
    if(trk && loaded){
      seekingFs = e.pointerId;
      try{ fsCtl.setPointerCapture(e.pointerId); }catch(err){}
      seekToFs(e.clientX); pokeFs(); e.preventDefault();
    }
  });
  fsCtl.addEventListener('pointermove', function(e){
    if(seekingFs !== e.pointerId) return;
    e.stopPropagation(); seekToFs(e.clientX); pokeFs();
  });
  function endSeekFs(e){ if(seekingFs === e.pointerId){ seekingFs = null; syncRef(true); } }
  fsCtl.addEventListener('pointerup', endSeekFs);
  fsCtl.addEventListener('pointercancel', endSeekFs);
  fsCtl.addEventListener('click', function(e){
    if(Date.now() - lastPointerTap < 600) return;
    var btn = e.target && e.target.closest ? e.target.closest('.btn-round,.pill') : null;
    if(!btn) return;
    e.stopPropagation();
    if(btn.id === 'fsExit'){ fsExit(); return; }
    if(fsMap[btn.id]) ctlAction({ id: fsMap[btn.id] });
  });

  /* ---------- 键盘：← / → 调整进度（±5s），↑ / ↓ 调整音量（±5%），空格 暂停/播放，带悬浮提示 ---------- */
  document.addEventListener('keydown', function(e){
    var t = e.target;
    if(t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if(e.ctrlKey || e.metaKey || e.altKey || !loaded) return;
    if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown',' ','Spacebar'].indexOf(e.key) < 0) return;
    adjustByKey(e.key);
    e.preventDefault();
  });

  /* ---------- 手势：3D 拖拽开关 ---------- */
  scene.addEventListener('contextmenu', function(e){ e.preventDefault(); });
  var orbitMode = false;
  var modeBtn = document.getElementById('modeBtn');
  modeBtn.addEventListener('click', function(){
    orbitMode = !orbitMode;
    modeBtn.classList.toggle('active', orbitMode);
    modeBtn.setAttribute('aria-pressed', orbitMode ? 'true' : 'false');
    modeBtn.textContent = orbitMode ? '3D 拖拽：开' : '3D 拖拽：关';
    document.body.classList.toggle('mode-orbit', orbitMode);
  });

  var drag = null, orbit = null;
  var touches = {}, pinch = null;
  var lastTap = { t: 0, x: 0, y: 0 };
  function tDist(){
    var ids = Object.keys(touches);
    var a = touches[ids[0]], b = touches[ids[1]];
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  scene.addEventListener('pointerdown', function(e){
    var isTouch = e.pointerType === 'touch';
    /* 取景手势只在上半屏生效：下半屏留给播放控制层，避免拦截按钮与进度条 */
    var inTop = !!(e.target && e.target.closest && e.target.closest('.panel-top'));
    if(!orbitMode && loaded && !inTop) return;

    if(isTouch){
      touches[e.pointerId] = { x: e.clientX, y: e.clientY };
      if(Object.keys(touches).length === 2){
        pinch = { d: tDist(), z: st.z };
        drag = null; orbit = null;
        try{ scene.setPointerCapture(e.pointerId); }catch(err){}
        e.preventDefault();
        return;
      }
    }
    if(orbitMode || !loaded){
      if(e.button !== 0) return;
      orbit = { id: e.pointerId, px: e.clientX, py: e.clientY, yaw: view.yaw, tilt: view.tilt };
      scene.classList.add('orbiting');
    }else{
      drag = { id: e.pointerId, px: e.clientX, py: e.clientY, x: st.x, y: st.y };
      scene.classList.add('orbiting');
    }
    try{ scene.setPointerCapture(e.pointerId); }catch(err){}
    e.preventDefault();
  });

  scene.addEventListener('pointermove', function(e){
    if(touches[e.pointerId]){
      touches[e.pointerId] = { x: e.clientX, y: e.clientY };
      if(pinch && Object.keys(touches).length === 2){
        st.z = Math.min(2.5, Math.max(1, pinch.z * tDist() / pinch.d));
        clampPan(); render(); flashZoom();
        return;
      }
    }
    if(orbit && orbit.id === e.pointerId){
      view.yaw  = Math.min(70, Math.max(-70, orbit.yaw + (e.clientX - orbit.px) * 0.28));
      view.tilt = Math.min(18, Math.max(-78, orbit.tilt - (e.clientY - orbit.py) * 0.28));
      renderView(); poke();
      return;
    }
    if(drag && drag.id === e.pointerId){
      st.x = drag.x + (e.clientX - drag.px) / st.z;
      st.y = drag.y + (e.clientY - drag.py) / st.z;
      clampPan(); render();
    }
  });

  function endGesture(e){
    if(e && touches[e.pointerId]){
      delete touches[e.pointerId];
      if(Object.keys(touches).length < 2) pinch = null;
      if(e.type === 'pointerup' && e.pointerType === 'touch' && drag && drag.id === e.pointerId){
        var now = Date.now();
        var moved = Math.hypot(e.clientX - drag.px, e.clientY - drag.py);
        if(moved < 10){
          if(now - lastTap.t < 300 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 25){
            lastTap.t = 0; pick();
          }else{
            lastTap = { t: now, x: e.clientX, y: e.clientY };
          }
        }
      }
    }
    if(drag && (!e || drag.id === e.pointerId)) drag = null;
    if(orbit && (!e || orbit.id === e.pointerId)) orbit = null;
    if(!drag && !orbit) scene.classList.remove('orbiting');
  }
  scene.addEventListener('pointerup', endGesture);
  scene.addEventListener('pointercancel', endGesture);
  scene.addEventListener('lostpointercapture', endGesture);
  ctl.addEventListener('pointerdown', function(e){ e.stopPropagation(); });

  /* ---------- 滚轮缩放 1×–2.5× ---------- */
  var zoomHideTimer = null;
  function flashZoom(){
    zoomBadge.textContent = st.z.toFixed(2) + '×';
    zoomBadge.classList.add('show');
    clearTimeout(zoomHideTimer);
    zoomHideTimer = setTimeout(function(){ zoomBadge.classList.remove('show'); }, 900);
  }
  mediaTop.addEventListener('wheel', function(e){
    if(!loaded) return;
    e.preventDefault();
    var step = -e.deltaY * 0.0016;
    st.z = Math.min(2.5, Math.max(1, st.z + step * st.z));
    clampPan(); render(); flashZoom(); poke();
  }, { passive: false });

  /* ---------- 展开角度 ---------- */
  function applyFold(){
    var open = currentOpen();
    lastOpen = open;
    var fold = 90 + open / 2;
    duo.style.setProperty('--fold', fold.toFixed(1));
    foldVal.textContent = Math.round(open) + '°';
    foldIn.style.setProperty('--p', (open / 180 * 100).toFixed(2) + '%');
    positionFoldVal();
    centerDevice();
  }
  foldIn.addEventListener('input', function(){ applyFold(); poke(); });

  /* ---------- 开屏展开动画：从 0° 缓动到目标角度（默认 40°） ---------- */
  var unfoldRAF = null;
  function unfoldTo(target, dur){
    if(unfoldRAF) cancelAnimationFrame(unfoldRAF);
    var start = null;
    lastOpen = 0; syncFoldRange(); applyFold();
    function step(ts){
      if(start === null) start = ts;
      var t = Math.min(1, (ts - start) / dur);
      var e = 1 - Math.pow(1 - t, 3);            /* easeOutCubic */
      lastOpen = target * e; syncFoldRange(); applyFold();
      if(t < 1){ unfoldRAF = requestAnimationFrame(step); }
      else { unfoldRAF = null; lastOpen = target; syncFoldRange(); applyFold(); }
    }
    unfoldRAF = requestAnimationFrame(step);
  }

  /* ---------- 画面缩放（中间 Duo 机身大小 1.0×–1.4×，乘在 fitScene 基准字号上） ---------- */
  var sizeZoom = 1.15;
  var zoomIn = document.getElementById('sizeZoom');
  var zoomVal = document.getElementById('sizeZoomVal');
  function applySizeZoom(){
    zoomVal.textContent = sizeZoom.toFixed(2) + '×';
    zoomIn.style.setProperty('--p', ((sizeZoom - 1) / 0.4 * 100).toFixed(2) + '%');
    fitScene();
  }
  zoomIn.addEventListener('input', function(){
    sizeZoom = parseFloat(zoomIn.value) || 1;
    applySizeZoom();
  });
  /* 初始化只同步文案与进度条；fitScene 依赖 railEl 等后续变量，留到末尾 init 调用 */
  zoomVal.textContent = sizeZoom.toFixed(2) + '×';
  zoomIn.style.setProperty('--p', ((sizeZoom - 1) / 0.4 * 100).toFixed(2) + '%');

  /* ---------- 倒影模糊 ---------- */
  var blurIn = document.getElementById('blur');
  blurIn.addEventListener('input', function(){
    duo.style.setProperty('--blur', blurIn.value + 'px');
    document.getElementById('blurVal').textContent = blurIn.value + 'px';
    blurIn.style.setProperty('--p', (blurIn.value / 30 * 100).toFixed(2) + '%');
  });
  blurIn.style.setProperty('--p', (blurIn.value / 30 * 100).toFixed(2) + '%');

  /* ---------- 复位 ---------- */
  document.getElementById('reset').addEventListener('click', function(){
    st.z = 1; st.x = 0; st.y = 0;
    view.yaw = 0; view.tilt = -6;
    /* 先应用默认视角再缩放：观影模式 fitScene 按机身包围盒定字号，
       若先缩放后复位视角，会按拖拽后的朝向测量，导致字号算大、机身溢出屏幕 */
    render(); renderView();
    sizeZoom = 1.15; zoomIn.value = '1.15'; applySizeZoom();
    renderView(); flashZoom();
  });

  /* ---------- 控制层自动淡出 ---------- */
  var idleTimer = null;
  function poke(){
    screenBot.classList.remove('idle');
    clearTimeout(idleTimer);
    idleTimer = setTimeout(function(){ screenBot.classList.add('idle'); }, 3200);
  }
  duo.addEventListener('pointermove', poke);
  duo.addEventListener('pointerdown', poke);
  screenBot.addEventListener('pointerleave', poke);
  poke();

  /* ---------- 尺寸自适应 + 垂直居中 ---------- */
  var railEl = document.querySelector('.rail');
  var blurField = document.getElementById('blur').closest('.blur-field');
  var panelTopEl = document.querySelector('.panel-top');
  var panelBotEl = document.querySelector('.panel-bot');
  var duoOffset = 0;

  function centerDevice(){
    /* 每次从 50% 基线重新测量，避免 duoOffset 历史累积在最大化/视角变化后残留，
       导致复位漂移到屏幕外、需点多次才回正 */
    duoOffset = 0;
    duo.style.top = '50%';
    for(var i = 0; i < 3; i++){
      var s = scene.getBoundingClientRect();
      var a = panelTopEl.getBoundingClientRect();
      var b = panelBotEl.getBoundingClientRect();
      var c = (Math.min(a.top, b.top) + Math.max(a.bottom, b.bottom)) / 2;
      var err = (s.top + s.height / 2) - c;
      if(Math.abs(err) < 0.5) break;
      duoOffset += err;
      duo.style.top = 'calc(50% + ' + duoOffset.toFixed(1) + 'px)';
    }
  }
  function fitScene(){
    var w = scene.clientWidth  || 320;
    var h = scene.clientHeight || 480;
    var theater = document.body.classList.contains('theater');
    if(theater){
      /* 观影模式：按 Duo 在默认朝向(0°/-6°)下的投影包围盒适配，再乘实测微调系数 1.16。
         测量时临时把视角归正、测完恢复（全程同步无闪烁）——否则拖拽后的侧朝向会把包围盒压扁，
         反推出巨大字号，导致「先拖拽再最大化」机身溢出屏幕 */
      var cy = scene.style.getPropertyValue('--yaw'), ct = scene.style.getPropertyValue('--tilt');
      scene.style.fontSize = '10px';
      scene.style.setProperty('--yaw', '0deg');
      scene.style.setProperty('--tilt', '-6deg');
      var db = duo.getBoundingClientRect();
      if(db.width > 0 && db.height > 0){
        var k = Math.min(w * 0.95 / db.width, h * 0.95 / db.height);
        scene.style.fontSize = (10 * k * 1.16 * sizeZoom) + 'px';
      }else{
        scene.style.fontSize = (Math.min(w / 37, h / 56) * 1.16 * sizeZoom) + 'px';
      }
      scene.style.setProperty('--yaw', cy);
      scene.style.setProperty('--tilt', ct);
    }else{
      scene.style.fontSize = (Math.max(4, Math.min(22, w / 37, h / 56)) * sizeZoom) + 'px';
    }
    if(phoneMQ.matches){
      railEl.style.height = '';
    }else{
      railEl.style.height = Math.max(120, scene.clientHeight) + 'px';
    }
    centerDevice();
  }
  if(phoneMQ.addEventListener){
    phoneMQ.addEventListener('change', function(){ syncFoldRange(); applyFold(); fitScene(); positionFoldVal(); });
  }
  window.addEventListener('resize', function(){ syncFoldRange(); applyFold(); fitScene(); clampPan(); render(); positionFoldVal(); });

  /* ---------- 页面隐藏时暂停，省电 ---------- */
  document.addEventListener('visibilitychange', function(){
    if(document.hidden){
      if(!vidTop.paused) vidTop.pause();
      stopAmbient();
    }
  });

  /* ---------- 初始 ---------- */
  fitScene();
  sealCorners();
  clampPan();
  render();
  renderView();
  unfoldTo(40, 750);
  updateProgress();

  /* ---------- 主题：固定暗色（应用户要求只保留暗色） ---------- */
  document.body.classList.add('dark');

  /* 让内核文档持有焦点：空格/方向键由本文件 keydown 直接处理并 preventDefault，
     焦点不会落在宿主页面而触发网站监听器（用户报告：未点击过控件时按空格会重载）。
     应用户要求：焦点直接落在播放/暂停按钮上（与点击过控件后的状态一致）。 */
  try { window.focus(); if (playBtn) playBtn.focus({ preventScroll: true }); } catch (e) {}

  /* ---------- 扩展接力：query 传 src 自动载入（onMeta 内已含静音自动播放） ---------- */
  window.addEventListener('message', function(e){
    var d = e.data;
    if(!d || d.type !== 'duo-cmd') return;
    if(d.cmd === 'mode') modeBtn.click();
    if(d.cmd === 'reset') document.getElementById('reset').click();
    if(d.cmd === 'pause'){ vidTop.pause(); }                 /* vidRef 经 pause 事件自动跟随 */
    if(d.cmd === 'resume'){ attemptPlay(); }                /* vidRef 经 play 事件自动跟随 */
    if(d.cmd === 'unfold'){ unfoldTo(40, 750); }
    if(d.cmd === 'theater'){ document.body.classList.add('theater'); fitScene(); }       /* 最大化：隐藏滑条撑满 */
    if(d.cmd === 'theater-off'){ document.body.classList.remove('theater'); fitScene(); }
    if(d.cmd === 'key'){ adjustByKey(d.key); }              /* 宿主页面转发的方向键 */
  });
  var relaySrc = new URLSearchParams(location.search).get('src');
  if(relaySrc) setSource(relaySrc, false);
})();
