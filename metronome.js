// One player for the whole app. Only the pendulum depends on animation frames.
const metroPlayer = (() => {
  const $ = id => document.getElementById(id);
  const audio = $('metroAudio'), range = $('metroRange'), toggle = $('metroToggle');
  const arm = $('metroArm'), reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let bpm = +range.defaultValue, source = null, animation = 0, previousSession;

  // Round absolute onsets so fractional sample intervals never accumulate drift.
  function track(tempo){
    const rate = 16000, samples = rate * 60, minutes = 60;
    const dataBytes = samples * 2 * minutes;
    const wav = new DataView(new ArrayBuffer(44));
    const tag = (at, s) => { for(let i=0; i<s.length; i++) wav.setUint8(at+i, s.charCodeAt(i)); };
    const u16 = (at, n) => wav.setUint16(at, n, true);
    const u32 = (at, n) => wav.setUint32(at, n, true);
    tag(0, 'RIFF'); u32(4, 36 + dataBytes); tag(8, 'WAVE');
    tag(12, 'fmt '); u32(16, 16); u16(20, 1); u16(22, 1);
    u32(24, rate); u32(28, rate * 2); u16(32, 2); u16(34, 16);
    tag(36, 'data'); u32(40, dataBytes);

    // Hold the click for 10 ms, then fade smoothly to silence. This adds
    // energy without clipping the peak or changing the pitch or beat length.
    const click = new Int16Array(rate * .06);
    for(let i=0; i<click.length; i++){
      const t = i / rate, phase = 2 * Math.PI * t;
      const tone = .72 * Math.sin(phase * 1040) + .28 * Math.sin(phase * 1740);
      const fade = Math.max(0, (t - .010) / .050);
      const envelope = Math.min(1, i / 12) * (.5 + .5 * Math.cos(Math.PI * fade));
      click[i] = 29000 * envelope * tone;
    }
    const pcm = new DataView(new ArrayBuffer(samples * 2));
    for(let beat=0; beat<tempo; beat++){
      const start = Math.round(beat * samples / tempo);
      for(let i=0; i<click.length; i++) pcm.setInt16((start+i)*2, click[i], true);
    }
    // Browsers can trim silence when a media element loops. Reuse one
    // immutable minute of PCM for an hour before the player needs to seek.
    const minute = new Blob([pcm]);
    return new Blob([wav, ...Array(minutes).fill(minute)], {type:'audio/wav'});
  }

  for(let angle=-60; angle<=60; angle+=5){
    const tick = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    tick.setAttribute('d', angle % 15 ? 'M160 8v5' : 'M160 8v13');
    tick.setAttribute('transform', 'rotate(' + angle + ' 160 132)');
    if(Math.abs(angle) === 60) tick.setAttribute('stroke', 'var(--accent)');
    $('metroTicks').append(tick);
  }
  function swing(){
    const angle = -60 * Math.cos(Math.PI * audio.currentTime * bpm / 60);
    arm.setAttribute('transform', 'rotate(' + angle + ' 160 132)');
    animation = requestAnimationFrame(swing);
  }
  function updateMotion(){
    cancelAnimationFrame(animation);
    if(!audio.paused && !document.hidden && !reduceMotion.matches && $('metronome').classList.contains('active')){
      swing();
    }else arm.removeAttribute('transform');
  }

  // Use the playback audio session on supporting phones. Leave any previous
  // session setting alone once the player stops or is interrupted.
  function playbackSession(on){
    try{
      if(!navigator.audioSession) return;
      if(on && previousSession === undefined){
        previousSession = navigator.audioSession.type;
        navigator.audioSession.type = 'playback';
      }else if(!on && previousSession !== undefined){
        navigator.audioSession.type = previousSession;
        previousSession = undefined;
      }
    }catch(e){ /* Audio session selection is optional. */ }
  }
  function syncPlayer(){
    const on = !audio.paused;
    toggle.textContent = on ? 'Stop' : 'Start';
    toggle.classList.toggle('running', on);
    $('metronomeMenu').classList.toggle('running', on);
    $('metroStatus').textContent = on ? 'Playing · ' + bpm + ' BPM' : '';
    $('metroQuickStop').hidden = !on;
    playbackSession(on);
    updateMotion();
  }
  function labelPlayer(title){
    try{
      if(!navigator.mediaSession || !window.MediaMetadata) return;
      navigator.mediaSession.metadata = title ? new MediaMetadata({
        title, artist:'RatLab Caddie',
        artwork:[{src:'apple-touch-icon.png?v=2.8', sizes:'180x180', type:'image/png'}]
      }) : null;
    }catch(e){ /* Lock screen labels are optional. */ }
  }
  function stop(){
    audio.pause();
    if(source){
      audio.removeAttribute('src');
      audio.load();
      URL.revokeObjectURL(source);
      source = null;
    }
    syncPlayer();
    labelPlayer(null);
  }
  function failed(){
    stop();
    $('metroError').textContent = 'Audio couldn’t start. Tap Start to try again.';
    $('metroError').hidden = false;
  }
  function start(){
    $('metroError').hidden = true;
    try{
      const old = source;
      source = URL.createObjectURL(track(bpm));
      audio.src = source;
      if(old) URL.revokeObjectURL(old);
      playbackSession(true);
      const requested = source;
      audio.play().catch(err => {
        if(source === requested && err.name !== 'AbortError') failed();
      });
      syncPlayer();
      labelPlayer('Metronome · ' + bpm + ' BPM');
    }catch(e){ failed(); }
  }

  function preview(){
    $('metroValue').value = range.value;
    $('metroLess').disabled = +range.value <= +range.min;
    $('metroMore').disabled = +range.value >= +range.max;
    $('metroReset').hidden = range.value === range.defaultValue;
  }
  function setTempo(value){
    range.value = value;
    preview();
    if(bpm === +range.value) return;
    bpm = +range.value;
    if(!audio.paused) start();
    else if(source) stop();
  }

  // Preview while dragging. Commit one audio change when the slider is released.
  range.value = range.defaultValue;
  range.oninput = preview;
  range.onchange = () => setTempo(range.value);
  $('metroLess').onclick = () => setTempo(bpm - 1);
  $('metroMore').onclick = () => setTempo(bpm + 1);
  $('metroReset').onclick = () => setTempo(range.defaultValue);
  toggle.onclick = () => audio.paused ? start() : stop();
  $('metroQuickStop').onclick = stop;
  audio.onplay = audio.onpause = syncPlayer;
  audio.onerror = () => { if(source && audio.error) failed(); };
  document.addEventListener('visibilitychange', syncPlayer);
  reduceMotion.addEventListener('change', updateMotion);
  preview();
  return { updateMotion };
})();
