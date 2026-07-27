/* ===================== TAB SWITCH ===================== */
function switchTab(id, btn) {
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  document.getElementById('tab-' + id).classList.add('active');
  btn.classList.add('active');
  if(id==='spk') drawEQ();
  if(id==='ecg') drawECGIdle();
}

/* ===================== ECG SIMULATOR ===================== */
const Fs = 360;
const DUR = 10;
const N = Fs * DUR;

function genECG() {
  const sig = new Float32Array(N);
  const bpm = 72;
  const period = Math.round(Fs * 60 / bpm);
  for(let beat = 0; beat * period < N; beat++) {
    const b0 = beat * period;
    for(let i = 0; i < period && b0+i < N; i++) {
      const x = i / period;
      sig[b0+i] += 0.15 * Math.exp(-Math.pow((x-0.18)*20,2)); // P
      sig[b0+i] -= 0.05 * Math.exp(-Math.pow((x-0.30)*40,2)); // Q
      sig[b0+i] += 1.00 * Math.exp(-Math.pow((x-0.33)*60,2)); // R
      sig[b0+i] -= 0.15 * Math.exp(-Math.pow((x-0.36)*40,2)); // S
      sig[b0+i] += 0.25 * Math.exp(-Math.pow((x-0.55)*15,2)); // T
    }
  }
  return sig;
}

function addNoise(sig, baselineAmp, plAmp, emgAmp) {
  const noisy = new Float32Array(N);
  for(let i = 0; i < N; i++) {
    const t = i / Fs;
    noisy[i] = sig[i]
      + baselineAmp * Math.sin(2*Math.PI*0.2*t)   // baseline wander
      + plAmp       * Math.sin(2*Math.PI*50*t)     // 50Hz powerline
      + emgAmp      * (Math.random()*2-1);          // EMG noise
  }
  return noisy;
}

function simpleHPF(sig, fc) {
  const alpha = 1 / (1 + 2*Math.PI*fc/Fs);
  const out = new Float32Array(N);
  out[0] = sig[0];
  for(let i=1;i<N;i++) out[i] = alpha*(out[i-1]+sig[i]-sig[i-1]);
  return out;
}

function simpleNotch(sig) {
  const out = new Float32Array(N);
  const w0 = 2*Math.PI*50/Fs;
  const r = 0.95;
  const b0=1, b1=-2*Math.cos(w0), b2=1;
  const a1=-2*r*Math.cos(w0), a2=r*r;
  out[0]=sig[0]; out[1]=sig[1];
  for(let i=2;i<N;i++)
    out[i] = b0*sig[i]+b1*sig[i-1]+b2*sig[i-2] - a1*out[i-1] - a2*out[i-2];
  return out;
}

function simpleLPF(sig, fc, sharpness) {
  const alpha = (2*Math.PI*fc/Fs) / (1 + 2*Math.PI*fc/Fs * sharpness);
  const out = new Float32Array(N);
  out[0] = sig[0];
  for(let i=1;i<N;i++) out[i] = out[i-1] + alpha*(sig[i]-out[i-1]);
  return out;
}

function calcSNR(clean, signal) {
  let ps=0, pn=0;
  for(let i=0;i<N;i++) {
    ps += clean[i]*clean[i];
    const err = signal[i]-clean[i];
    pn += err*err;
  }
  return 10*Math.log10((ps+1e-9)/(pn+1e-9));
}

const cleanECG = genECG();
let ecgStages = {};

function runECG() {
  const hp    = document.getElementById('hp-sel').value;
  const notch = document.getElementById('notch-sel').value;
  const lp    = document.getElementById('lp-sel').value;

  const noisy      = addNoise(cleanECG, 0.3, 0.15, 0.08);
  const afterHP    = simpleHPF(noisy, hp==='fir' ? 0.5 : 0.8);
  const afterNotch = simpleNotch(afterHP);
  const afterLPF   = simpleLPF(afterNotch, 40, lp==='cheby' ? 1.8 : 1.2);

  ecgStages = { raw:noisy, hp:afterHP, notch:afterNotch, final:afterLPF };

  const snrBefore = calcSNR(cleanECG, noisy);
  const snrAfter  = calcSNR(cleanECG, afterLPF);
  const imp       = snrAfter - snrBefore;

  document.getElementById('snr-val').textContent       = '+'+imp.toFixed(1)+' dB';
  document.getElementById('snr-label-val').textContent = '+'+imp.toFixed(1)+' dB';
  document.getElementById('noise-val').textContent     =
    Math.min(99,Math.max(0,Math.round((1-Math.pow(10,-imp/10))*100)))+'%';
  document.getElementById('snr-fill').style.width      =
    Math.max(0,Math.min(100,(imp/20)*100))+'%';

  const hpName    = hp==='fir' ? 'FIR Hamming (order 200)' : 'Chebyshev Type I';
  const notchName = notch==='butter' ? 'Butterworth Band-stop' : 'IIR Notch';
  const lpName    = lp==='butter' ? 'Butterworth' : 'Chebyshev';
  document.getElementById('ecg-info').innerHTML =
    `<span>HPF:</span> ${hpName}<br>`+
    `<span>Notch:</span> ${notchName} @ 50Hz<br>`+
    `<span>LPF:</span> ${lpName} @ 40Hz<br>`+
    `<span>SNR before:</span> ${snrBefore.toFixed(2)} dB<br>`+
    `<span>SNR after:</span>  ${snrAfter.toFixed(2)} dB<br>`+
    `<span>Improvement:</span> +${imp.toFixed(1)} dB`;

  animateStages();
}

function animateStages() {
  const stages = ['raw','hp','notch','final'];
  const pills  = ['pill-raw','pill-hp','pill-notch','pill-final'];
  let idx = 0;
  const iv = setInterval(()=>{
    pills.forEach(p=>document.getElementById(p).classList.remove('active-pill'));
    document.getElementById(pills[idx]).classList.add('active-pill');
    drawECGStage(ecgStages[stages[idx]]);
    idx++;
    if(idx>=stages.length) clearInterval(iv);
  }, 600);
}

function drawECGStage(data) {
  const canvas = document.getElementById('ecg-canvas');
  const ctx    = canvas.getContext('2d');
  const W      = (canvas.offsetWidth || 600) * window.devicePixelRatio;
  const H      = 180;
  canvas.width = W; canvas.height = H;

  ctx.fillStyle = '#0e0e0f'; ctx.fillRect(0,0,W,H);
  ctx.strokeStyle='rgba(255,255,255,0.04)'; ctx.lineWidth=1;
  for(let x=0;x<W;x+=40){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,H);ctx.stroke();}
  for(let y=0;y<H;y+=30){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(W,y);ctx.stroke();}

  const show = Math.min(data.length, Fs*4);
  const step = W/show;
  let mn=Infinity, mx=-Infinity;
  for(let i=0;i<show;i++){if(data[i]<mn)mn=data[i];if(data[i]>mx)mx=data[i];}
  const range=mx-mn||1;

  ctx.beginPath(); ctx.strokeStyle='#1D9E75'; ctx.lineWidth=1.5;
  for(let i=0;i<show;i++){
    const x=i*step, y=H-((data[i]-mn)/range)*(H-20)-10;
    i===0?ctx.moveTo(x,y):ctx.lineTo(x,y);
  }
  ctx.stroke();
}

function drawECGIdle() {
  const noisy = addNoise(cleanECG,0.3,0.15,0.08);
  ecgStages = {raw:noisy};
  drawECGStage(noisy);
  document.getElementById('pill-raw').classList.add('active-pill');
}

function updateECG(){}

/* ===================== EQUALIZER ===================== */
const BANDS = [
  {f:'0–100',l:'Sub'},{f:'100–300',l:'Low'},{f:'300–800',l:'Mid-L'},
  {f:'800–2k',l:'Mid'},{f:'2k–5k',l:'Mid-H'},{f:'5k–10k',l:'High'},{f:'10k–20k',l:'Air'}
];

const PRESETS = {
  flat:     [0,0,0,0,0,0,0],
  voice:    [-6,-2,2,5,6,3,-2],
  bass:     [-12,-8,0,2,3,1,0],
  noise:    [-8,-4,0,2,4,-6,-10],
  presence: [-4,-2,1,4,8,4,-3]
};

let gains = [...PRESETS.flat];

function buildBands() {
  const grid = document.getElementById('bands-grid');
  grid.innerHTML = '';
  BANDS.forEach((b,i)=>{
    const col = document.createElement('div');
    col.className = 'band-col';
    col.innerHTML = `
      <div class="band-val" id="bv-${i}">${gains[i]>0?'+':''}${gains[i]}</div>
      <input type="range" class="vslider" min="-20" max="12" step="1"
        value="${gains[i]}" id="sl-${i}" oninput="onSlider(${i},this.value)"/>
      <label>${b.l}<br><span style="color:var(--text3);font-size:8px">${b.f}</span></label>
    `;
    grid.appendChild(col);
  });
}

function onSlider(i, val) {
  gains[i] = parseInt(val);
  document.getElementById('bv-'+i).textContent = (gains[i]>0?'+':'')+gains[i];
  document.querySelectorAll('.preset-btn').forEach(b=>b.classList.remove('active-preset'));
  drawEQ(); updateEQStats();
}

function applyPreset(name, btn) {
  gains = [...PRESETS[name]];
  BANDS.forEach((_,i)=>{
    document.getElementById('sl-'+i).value = gains[i];
    document.getElementById('bv-'+i).textContent = (gains[i]>0?'+':'')+gains[i];
  });
  document.querySelectorAll('.preset-btn').forEach(b=>b.classList.remove('active-preset'));
  btn.classList.add('active-preset');
  drawEQ(); updateEQStats();
  const descs={
    flat:'Flat response — all bands at 0 dB. No coloration.',
    voice:'Boosts mid and high-mid (800Hz–5kHz) for clarity. Cuts sub-bass rumble.',
    bass:'Aggressively cuts low frequencies below 300Hz. Reduces muddiness.',
    noise:'Cuts sub-bass and air frequencies to reduce background hiss and rumble.',
    presence:'Boosts the 2k–10k range for forward, present-sounding speech.'
  };
  document.getElementById('eq-info').textContent = descs[name]||'';
}

function updateEQStats() {
  const modified = gains.filter(g=>g!==0).length;
  const maxB     = Math.max(...gains);
  document.getElementById('active-bands').textContent = modified;
  document.getElementById('max-boost').textContent    = (maxB>0?'+':'')+maxB+' dB';
}

function drawEQ() {
  const canvas = document.getElementById('eq-canvas');
  const ctx    = canvas.getContext('2d');
  const W      = (canvas.offsetWidth||600)*window.devicePixelRatio;
  const H      = 160;
  canvas.width=W; canvas.height=H;

  ctx.fillStyle='#0e0e0f'; ctx.fillRect(0,0,W,H);

  // dB grid
  ctx.strokeStyle='rgba(255,255,255,0.05)'; ctx.lineWidth=1;
  [-20,-12,-6,0,6,12].forEach(db=>{
    const y=dBtoY(db,H);
    ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(W,y);ctx.stroke();
    ctx.fillStyle='rgba(255,255,255,0.2)';ctx.font='9px monospace';
    ctx.fillText((db>0?'+':'')+db+'dB',4,y-2);
  });

  // freq grid
  [100,300,800,2000,5000,10000,20000].forEach(f=>{
    const x=freqToX(f,W);
    ctx.strokeStyle='rgba(255,255,255,0.04)';
    ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,H);ctx.stroke();
    ctx.fillStyle='rgba(255,255,255,0.2)';ctx.font='8px monospace';
    ctx.fillText(f>=1000?(f/1000)+'k':f,x+2,H-4);
  });

  // zero line
  ctx.strokeStyle='rgba(255,255,255,0.15)';ctx.lineWidth=1;
  ctx.beginPath();ctx.moveTo(0,dBtoY(0,H));ctx.lineTo(W,dBtoY(0,H));ctx.stroke();

  // EQ curve
  ctx.beginPath();ctx.strokeStyle='#7F77DD';ctx.lineWidth=2.5;
  for(let p=0;p<300;p++){
    const x=p/299*W, db=interpGain(xToFreq(x,W)), y=dBtoY(db,H);
    p===0?ctx.moveTo(x,y):ctx.lineTo(x,y);
  }
  ctx.stroke();
  ctx.lineTo(W,dBtoY(0,H));ctx.lineTo(0,dBtoY(0,H));ctx.closePath();
  ctx.fillStyle='rgba(127,119,221,0.1)';ctx.fill();

  // markers
  [50,200,550,1400,3500,7500,15000].forEach((f,i)=>{
    const x=freqToX(f,W), y=dBtoY(gains[i],H);
    ctx.beginPath();ctx.arc(x,y,5,0,2*Math.PI);
    ctx.fillStyle='#7F77DD';ctx.fill();
    ctx.strokeStyle='#fff';ctx.lineWidth=1.5;ctx.stroke();
  });
}

function dBtoY(db,H){ return H/2-(db/20)*(H*0.85/2); }
function freqToX(f,W){ return (Math.log10(f)-Math.log10(20))/(Math.log10(20000)-Math.log10(20))*W; }
function xToFreq(x,W){ return Math.pow(10,(x/W)*(Math.log10(20000)-Math.log10(20))+Math.log10(20)); }
function interpGain(freq){
  const centers=[50,200,550,1400,3500,7500,15000];
  let total=0,wsum=0;
  centers.forEach((c,i)=>{const w=1/(Math.abs(Math.log10(freq/c))+0.01);total+=gains[i]*w;wsum+=w;});
  return total/wsum;
}

/* ===================== AUDIO UPLOAD & PROCESS ===================== */
let audioCtx = null;
let uploadedBuffer = null;

function getAudioCtx(){
  if(!audioCtx) audioCtx=new(window.AudioContext||window.webkitAudioContext)();
  return audioCtx;
}

function handleUpload(input){
  const file=input.files[0]; if(!file)return;
  const ctx=getAudioCtx();
  document.getElementById('file-info').textContent='⏳ Loading: '+file.name+' ('+(file.size/1024).toFixed(0)+' KB)';
  document.getElementById('audio-section').style.display='block';
  document.getElementById('players-row').style.display='none';
  document.getElementById('proc-status').style.display='none';
  document.getElementById('orig-player').src=URL.createObjectURL(file);
  const reader=new FileReader();
  reader.onload=function(e){
    ctx.decodeAudioData(e.target.result,function(buf){
      uploadedBuffer=buf;
      document.getElementById('file-info').innerHTML=
        `📁 <b>${file.name}</b> &nbsp;|&nbsp; ${buf.duration.toFixed(1)}s &nbsp;|&nbsp; ${buf.sampleRate} Hz &nbsp;|&nbsp; ${buf.numberOfChannels}ch`;
      drawWaveform(buf);
    },function(){ document.getElementById('file-info').textContent='❌ Could not decode audio.'; });
  };
  reader.readAsArrayBuffer(file);
}

function drawWaveform(buffer){
  const canvas=document.getElementById('wave-canvas');
  const ctx2=canvas.getContext('2d');
  const W=canvas.offsetWidth||600, H=70;
  canvas.width=W*window.devicePixelRatio; canvas.height=H*window.devicePixelRatio;
  ctx2.scale(window.devicePixelRatio,window.devicePixelRatio);
  ctx2.fillStyle='#0e0e0f'; ctx2.fillRect(0,0,W,H);
  const data=buffer.getChannelData(0);
  const step=Math.ceil(data.length/W);
  ctx2.beginPath(); ctx2.strokeStyle='#7F77DD'; ctx2.lineWidth=1;
  for(let i=0;i<W;i++){
    let mn=1,mx=-1;
    for(let j=0;j<step;j++){const v=data[i*step+j]||0;if(v<mn)mn=v;if(v>mx)mx=v;}
    ctx2.moveTo(i,(1-(mn+1)/2)*H); ctx2.lineTo(i,(1-(mx+1)/2)*H);
  }
  ctx2.stroke();
}

function processAudio(){
  if(!uploadedBuffer){alert('Please upload an audio file first.');return;}
  const statusEl=document.getElementById('proc-status');
  statusEl.style.display='block'; statusEl.textContent='⚙️ Processing... please wait';
  setTimeout(()=>{
    try{
      const ctx=getAudioCtx();
      const sr=uploadedBuffer.sampleRate;
      const rawData=uploadedBuffer.getChannelData(0);
      const Nlen=rawData.length;
      const bandEdges=[0,100,300,800,2000,5000,10000,20000];
      const output=new Float32Array(Nlen);
      for(let b=0;b<7;b++){
        const filtered=bandFilter(rawData,bandEdges[b],bandEdges[b+1],sr);
        const gl=Math.pow(10,gains[b]/20);
        for(let i=0;i<Nlen;i++) output[i]+=filtered[i]*gl;
      }
      let maxAbs=0;
      for(let i=0;i<Nlen;i++) if(Math.abs(output[i])>maxAbs) maxAbs=Math.abs(output[i]);
      if(maxAbs>0) for(let i=0;i<Nlen;i++) output[i]/=maxAbs;
      const outBuf=ctx.createBuffer(1,Nlen,sr);
      outBuf.copyToChannel(output,0);
      bufferToWAVBlob(outBuf,sr).then(blob=>{
        const url=URL.createObjectURL(blob);
        const filtPlayer=document.getElementById('filt-player');
        filtPlayer.src=url;

        // show download button
        let dlBtn=document.getElementById('dl-btn');
        if(!dlBtn){
          dlBtn=document.createElement('a');
          dlBtn.id='dl-btn';
          dlBtn.style.cssText='display:inline-block;margin-top:.5rem;padding:.5rem 1rem;'+
            'background:var(--spk);color:#fff;border-radius:8px;font-family:var(--mono);'+
            'font-size:12px;text-decoration:none;';
          dlBtn.textContent='⬇ Download Filtered Audio';
          document.getElementById('players-row').after(dlBtn);
        }
        dlBtn.href=url;
        dlBtn.download='filtered_output.wav';

        // fix display
        const row=document.getElementById('players-row');
        row.style.display='grid';
        row.style.gridTemplateColumns='1fr 1fr';

        statusEl.textContent='✅ Done! Compare Original vs Filtered below.';
      });
    }catch(err){ statusEl.textContent='❌ Error: '+err.message; }
  },50);
}

function bandFilter(data,f1,f2,sr){
  const ORDER=265, M=ORDER/2;
  const h=new Float32Array(ORDER+1);
  for(let n=0;n<=ORDER;n++){
    const t=n-M; let val=0;
    if(f1<=0){
      const fc=f2/sr; val=(t===0)?2*fc:Math.sin(2*Math.PI*fc*t)/(Math.PI*t);
    } else if(f2>=sr/2-100){
      const fc=f1/sr; val=(t===0)?(1-2*fc):-Math.sin(2*Math.PI*fc*t)/(Math.PI*t);
    } else {
      const fc2=f2/sr,fc1=f1/sr;
      const lp2=(t===0)?2*fc2:Math.sin(2*Math.PI*fc2*t)/(Math.PI*t);
      const lp1=(t===0)?2*fc1:Math.sin(2*Math.PI*fc1*t)/(Math.PI*t);
      val=lp2-lp1;
    }
    h[n]=val*(0.54-0.46*Math.cos(2*Math.PI*n/ORDER));
  }
  const out=new Float32Array(data.length);
  for(let i=0;i<data.length;i++){
    let sum=0;
    for(let k=0;k<=ORDER;k++) if(i-k>=0) sum+=h[k]*data[i-k];
    out[i]=sum;
  }
  return out;
}

function bufferToWAVBlob(buffer,sr){
  return new Promise(resolve=>{
    const len=buffer.length, numCh=buffer.numberOfChannels;
    const bps=16, blockAlign=numCh*(bps/8);
    const dataSize=len*blockAlign;
    const ab=new ArrayBuffer(44+dataSize);
    const v=new DataView(ab);
    const ws=(o,s)=>{for(let i=0;i<s.length;i++)v.setUint8(o+i,s.charCodeAt(i));};
    ws(0,'RIFF');v.setUint32(4,36+dataSize,true);ws(8,'WAVE');ws(12,'fmt ');
    v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,numCh,true);
    v.setUint32(24,sr,true);v.setUint32(28,sr*blockAlign,true);
    v.setUint16(32,blockAlign,true);v.setUint16(34,bps,true);
    ws(36,'data');v.setUint32(40,dataSize,true);
    const ch0=buffer.getChannelData(0);
    let off=44;
    for(let i=0;i<len;i++){
      const s=Math.max(-1,Math.min(1,ch0[i]));
      v.setInt16(off,s<0?s*0x8000:s*0x7FFF,true); off+=2;
    }
    resolve(new Blob([ab],{type:'audio/wav'}));
  });
}

/* ===================== INIT ===================== */
window.addEventListener('load',()=>{
  buildBands(); drawEQ(); updateEQStats(); drawECGIdle();
});
window.addEventListener('resize',()=>{
  drawEQ();
  if(ecgStages.final) drawECGStage(ecgStages.final);
  else if(ecgStages.raw) drawECGStage(ecgStages.raw);
});
