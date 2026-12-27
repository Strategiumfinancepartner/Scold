// Which voice speaks, and how fast. Windows voices stay on this PC; the natural ones use the saved Gemini key.
const naturalVoices = [['Kore', 'Kore · clear'], ['Puck', 'Puck · lively'], ['Aoede', 'Aoede · light'], ['Charon', 'Charon · calm and deep'], ['Fenrir', 'Fenrir · energetic'], ['Leda', 'Leda · young']];
const voiceChoice = { id: '', rate: 1 };
try { voiceChoice.id = localStorage.getItem('scold-voice-name') || ''; voiceChoice.rate = Math.min(1.6, Math.max(0.7, Number(localStorage.getItem('scold-voice-rate')) || 1)); } catch {}
let naturalAudio = null, naturalRest = 0;
function naturalVoice() { return voiceChoice.id.startsWith('gemini:') && Date.now() >= naturalRest ? voiceChoice.id.slice(7) : ''; }
// The chosen Windows voice, unless the reply is in a language it cannot speak.
function chosenVoice(voices, language) {
  const voice = (voices || []).find(item => 'local:' + item.voiceURI === voiceChoice.id);
  return voice && voice.lang.slice(0, 2).toLowerCase() === String(language).slice(0, 2).toLowerCase() ? voice : null;
}
function stopNaturalSpeech() { if (naturalAudio) { const audio = naturalAudio; naturalAudio = null; audio.pause(); audio.onpause?.(); } }
async function playNatural(text, voice, wanted = () => true) {
  let sound;
  try { sound = await window.fluffy.naturalSpeech(text, voice); }
  catch (error) { naturalRest = Date.now() + 60000; throw error; }
  if (!wanted()) return;
  const audio = new Audio('data:audio/wav;base64,' + sound); audio.playbackRate = voiceChoice.rate; naturalAudio = audio;
  await new Promise((resolve, reject) => { audio.onended = audio.onpause = resolve; audio.onerror = () => reject(new Error('The voice could not be played.')); audio.play().catch(reject); });
  if (naturalAudio === audio) naturalAudio = null;
}
if (typeof document !== 'undefined' && document.querySelector('#voice-choice')) {
  const select = document.querySelector('#voice-choice'), rate = document.querySelector('#voice-speed'), note = document.querySelector('#voice-choice-note');
  const fill = async () => {
    const local = (window.speechSynthesis?.getVoices() || []).filter(item => item.localService), group = label => { const item = document.createElement('optgroup'); item.label = label; return item; };
    const windowsGroup = group('On this PC'), online = group('Natural · uses your Gemini key');
    windowsGroup.append(...local.map(item => new Option(item.name.replace(/^Microsoft | Desktop$| - .*$/g, '') + ' (' + item.lang + ')', 'local:' + item.voiceURI)));
    let gemini = false; try { gemini = ((await window.fluffy.getSettings()).configuredProviders || []).includes('gemini'); } catch {}
    online.append(...naturalVoices.map(([id, label]) => { const option = new Option(label, 'gemini:' + id); option.disabled = !gemini; return option; }));
    select.replaceChildren(new Option('Automatic', ''), ...(local.length ? [windowsGroup] : []), online);
    select.value = [...select.options].some(item => item.value === voiceChoice.id && !item.disabled) ? voiceChoice.id : '';
    note.textContent = gemini ? 'Natural voices send the reply text to Google, start a moment later and have a daily limit. Scold then uses the Windows voice.' : 'Add a free Gemini key to use the natural voices.';
  };
  rate.value = String(voiceChoice.rate);
  select.onchange = () => { voiceChoice.id = select.value; naturalRest = 0; try { localStorage.setItem('scold-voice-name', select.value); } catch {} };
  rate.onchange = () => { voiceChoice.rate = Number(rate.value) || 1; try { localStorage.setItem('scold-voice-rate', rate.value); } catch {} };
  document.querySelector('#voice-choice-test').onclick = () => { stopNativeSpeech(); speakAgentReply('Hi, I’m Scold. This is how I sound.', true); };
  window.speechSynthesis?.addEventListener?.('voiceschanged', fill);
  document.querySelector('#settings-open')?.addEventListener('click', fill);
  void fill();
}
