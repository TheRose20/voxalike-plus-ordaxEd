  /* ================================================================== */
  /*  Очки озвучки (score-features.js)                                  */
  /*  Сайт после своей записи считает признаки звука, отправляет их в   */
  /*  /api/score и кладёт ответ в metadata.score при отправке реплики. */
  /*  Авто-отправка из студии раньше этого не делала — очков не было.  */
  /*  Здесь: тот же расчёт признаков по готовому (обработанному) звуку  */
  /*  и учёт раундов (/api/round/start), которые сайт открывает сам.   */
  /* ================================================================== */
  const VXSC = { sr: 16000, eFrameMs: 30, eHopMs: 20, pFrameMs: 40, pHopMs: 30, minPitch: 70, maxPitch: 420, pConf: 0.34, maxCurve: 256, maxTimes: 64 };

  function vxScRms(a) { if (!a.length) return 0; let t = 0; for (let i = 0; i < a.length; i++) t += a[i] * a[i]; return Math.sqrt(t / a.length); }
  function vxScPeak(a) { let t = 0; for (let i = 0; i < a.length; i++) { const n = Math.abs(a[i]); if (n > t) t = n; } return t; }
  const vxScMean = (a) => (a.length === 0 ? 0 : a.reduce((t, r) => t + r, 0) / a.length);
  const vxScDb = (d) => 10 ** (d / 20);
  const vxScRound = (a, d) => { const k = 10 ** d; return a.map((n) => Math.round(n * k) / k); };
  const vxScCap = (v) => (!Number.isFinite(v) || v < 0 ? v : Number(Math.min(1, v).toFixed(6)));

  function vxScResample(e, from, to) {
    if (from === to) return new Float32Array(e);
    const n = from / to, c = Math.max(1, Math.round(e.length / n)), out = new Float32Array(c);
    for (let u = 0; u < c; u++) {
      const f = u * n, y = Math.floor(f), b = Math.min(e.length - 1, y + 1), v = f - y;
      out[u] = e[y] * (1 - v) + e[b] * v;
    }
    return out;
  }
  /** Огибающая громкости: окно 30 мс, шаг 20 мс, нормировка на максимум. */
  function vxScEnergy(e, sr) {
    const c = Math.max(1, Math.round(VXSC.eFrameMs / 1e3 * sr)), l = Math.max(1, Math.round(VXSC.eHopMs / 1e3 * sr)), u = [];
    for (let y = 0; y < e.length; y += l) u.push(vxScRms(e.subarray(y, Math.min(e.length, y + c))));
    let f = 0; for (const x of u) if (x > f) f = x;
    return f <= 0 ? u.map(() => 0) : u.map((y) => y / f);
  }
  /** Позиции пауз (сек): провалы ниже порога не короче 3 кадров. */
  function vxScPauses(e) {
    if (e.length === 0) return [];
    const r = Math.max(0.08, vxScMean(e) * 0.42), n = [], t = VXSC.eHopMs;
    let c = -1;
    e.forEach((l, u) => {
      if (l < r && c < 0) c = u;
      if ((l >= r || u === e.length - 1) && c >= 0) {
        const f = l >= r ? u : u + 1;
        if (f - c >= 3) n.push((c + f) / 2 * (t / 1e3));
        c = -1;
      }
    });
    return n;
  }
  /** Начала слогов и пики громкости (сек). */
  function vxScOnsets(e) {
    const r = [], n = [], c = Math.max(0.18, vxScMean(e) * 0.8), t = VXSC.eHopMs;
    for (let l = 1; l < e.length; l++) {
      const u = e[l - 1], f = e[l];
      if (u < c && f >= c) r.push(l * (t / 1e3));
      const y = e[l + 1] ?? 0;
      if (f > c && f >= u && f >= y) n.push(l * (t / 1e3));
    }
    return { onsetTimes: r, peakTimes: n };
  }
  /** Высота по автокорреляции: окно 40 мс, шаг 30 мс, 70–420 Гц. */
  function vxScPitch(e, sr) {
    const c = Math.max(1, Math.round(VXSC.pFrameMs / 1e3 * sr)), l = Math.max(1, Math.round(VXSC.pHopMs / 1e3 * sr));
    const u = [], f = [], y = Math.max(1, Math.floor(sr / VXSC.maxPitch)), b = Math.min(c - 1, Math.ceil(sr / VXSC.minPitch));
    for (let v = 0; v + c <= e.length; v += l) {
      const C = e.subarray(v, v + c);
      if (vxScRms(C) < 0.015) { u.push(0); f.push(0); continue; }
      let T = 0, E = 0, j = 0;
      for (let P = 0; P < C.length; P++) j += C[P] * C[P];
      for (let P = y; P <= b; P++) {
        let O = 0;
        for (let A = 0; A < C.length - P; A++) O += C[A] * C[A + P];
        const D = j > 0 ? O / j : 0;
        if (D > E) { E = D; T = P; }
      }
      if (E >= VXSC.pConf && T > 0) { u.push(sr / T); f.push(E); } else { u.push(0); f.push(0); }
    }
    return { contour: u, confidence: vxScMean(f) };
  }
  function vxScDown(e, t) {
    if (e.length <= t) return e;
    if (e.length === 1) return [e[0] ?? 0];
    return Array.from({ length: t }, (_, n) => {
      const c = n / (t - 1) * (e.length - 1), l = Math.floor(c), u = Math.min(e.length - 1, l + 1), f = c - l;
      return e[l] * (1 - f) + e[u] * f;
    });
  }
  function vxScPick(e, t) {
    if (e.length <= t) return e;
    const r = e.length - 1;
    return Array.from({ length: t }, (_, c) => e[Math.round(c / Math.max(1, t - 1) * r)]);
  }
  /** Признаки звука — как у сайта (playerFeatures). samples: Float32Array, sampleRate: Гц. */
  function vxScFeatures(samples, sampleRate) {
    const r = vxScResample(samples, sampleRate, VXSC.sr), n = VXSC.sr, dur = samples.length / sampleRate;
    const l = vxScRms(r), u = vxScPeak(r);
    if (l < vxScDb(-50) && u < vxScDb(-36)) {
      return { duration: dur, voicedDuration: 0, sampleRate: n, pitchContour: [], pitchConfidence: 0, energyEnvelope: [], pausePositions: [], onsetTimes: [], peakTimes: [], voicedRatio: 0, rms: vxScCap(l), peak: vxScCap(u) };
    }
    const f = vxScEnergy(r, n), pauses = vxScPauses(f), { onsetTimes, peakTimes } = vxScOnsets(f), p = vxScPitch(r, n);
    const voicedFrames = f.filter((x) => x > 0.08).length, ratio = f.length > 0 ? voicedFrames / f.length : 0;
    return {
      duration: dur, voicedDuration: ratio * dur, sampleRate: n,
      pitchContour: vxScRound(vxScDown(p.contour, VXSC.maxCurve), 1),
      pitchConfidence: Number(p.confidence.toFixed(3)),
      energyEnvelope: vxScRound(vxScDown(f, VXSC.maxCurve), 3),
      pausePositions: vxScRound(vxScPick(pauses, VXSC.maxTimes), 3),
      onsetTimes: vxScRound(vxScPick(onsetTimes, VXSC.maxTimes), 3),
      peakTimes: vxScRound(vxScPick(peakTimes, VXSC.maxTimes), 3),
      voicedRatio: Number(ratio.toFixed(3)), rms: vxScCap(l), peak: vxScCap(u),
    };
  }

  /* Звук оригинала сайт перед расчётом признаков пропускает через свою обработку (обрезка тишины, шумовой гейт, подтяжка громкости).
   * Для импортированных модов эти признаки оригинала сайт сам отправляет в /api/score (localReferenceFeatures). Ниже — та же обработка, перенесённая из кода сайта. */
  const vxScProcess = (() => {
    const st = { processing: { targetRmsDb: -18, maxPeakDb: -1, maxAutoGainDb: 8, trimFrameMs: 20, trimHopMs: 10, trimPaddingMs: 160, trimNoiseMultiplier: 2.2, minimumVoiceMs: 100, noiseGateFrameMs: 24, noiseGateHopMs: 12, noiseGateOpenMultiplier: 1.8, noiseGateCloseMultiplier: 1.25, noiseGateFloorGainDb: -14, noiseGateMinimumDb: -64, noiseGateAttackMs: 10, noiseGateReleaseMs: 220, compressorThresholdDb: -6, compressorRatio: 1.6 } };
    function Ag(e){if(e.length===0)return new Float32Array;let t=0;for(const n of e)t+=n;t/=e.length;const r=new Float32Array(e.length);for(let n=0;n<e.length;n+=1)r[n]=e[n]-t;return r}
    function fo(e){if(e.length===0)return 0;let t=0;for(const r of e)t+=r*r;return Math.sqrt(t/e.length)}
    function Tr(e){let t=0;for(const r of e){const n=Math.abs(r);n>t&&(t=n)}return t}
    function ct(e){return 10**(e/20)}
    function pa(e){return e<=0?Number.NEGATIVE_INFINITY:20*Math.log10(e)}
    function bs(e,t,r,n,c=!1){const l=Math.max(1,Math.round(r/1e3*t)),u=Math.max(1,Math.round(n/1e3*t)),f=[];for(let y=0;y<e.length;y+=u){const b=e.subarray(y,Math.min(e.length,y+l));f.push(fo(c?Ag(b):b))}return f}
    function Nu(e,t){if(e.length===0)return 0;const r=[...e].sort((c,l)=>c-l),n=Math.max(0,Math.min(r.length-1,Math.round((r.length-1)*t)));return r[n]}
    function Hv(e,t){const r=Math.max(e,ct(-72));return t>=r*1.55||t-r>=ct(-44)}
    function NS(e,t){return!Number.isFinite(e)||e<=0||!Number.isFinite(t)||t<=0?0:Math.min(e,t/2.5)}
    function Ng(e,t,r,n,c){const l=c??bs(e,t,n.noiseGateFrameMs,n.noiseGateHopMs),u=Nu(l,.2),f=Nu(l,.88),y=ct(n.noiseGateMinimumDb),b=Hv(u,f)?u:Math.min(u,f),v=NS(r,f),C=Math.max(v,b,y),M=fo(e),T=Math.max(f,M,y),E=pa(T/Math.max(C,1e-6)),j=eE((E-4)/14,0,1);return{noiseFloorRms:C,loudRms:f,absoluteRms:M,signalToNoiseDb:E,trimMultiplier:Ic(1.45,n.trimNoiseMultiplier,j),gateOpenMultiplier:Ic(1.55,n.noiseGateOpenMultiplier,j),gateCloseMultiplier:Ic(1.12,n.noiseGateCloseMultiplier,j),gateFloorGainDb:Ic(-14,n.noiseGateFloorGainDb,j),gateReleaseMs:Ic(150,n.noiseGateReleaseMs,j),hasSpeechLikeRange:Hv(C,f)}}
    function IS(e,t,r,n){if(!Number.isFinite(r)||r<=0||e.length===0)return 0;const c=bs(e,t,n.noiseGateFrameMs,n.noiseGateHopMs);return NS(r,Nu(c,.88))}
    function AS(e,t,r,n){const c=bs(e,t,n.noiseGateFrameMs,n.noiseGateHopMs),l=Ng(e,t,r,n,c),u=fo(e),f=Tr(e);return(u>0||f>0)&&!l.hasSpeechLikeRange}
    function eE(e,t,r){return Math.max(t,Math.min(r,e))}
    function Ic(e,t,r){return e+(t-e)*r}
    function nl(e,t){const r=new Float32Array(e.length);for(let n=0;n<e.length;n+=1)r[n]=e[n]*t;return r}
    function Wv(e,t=ct(st.processing.maxPeakDb)){const r=new Float32Array(e.length);for(let n=0;n<e.length;n+=1){const c=e[n];r[n]=Math.max(-t,Math.min(t,c))}return r}
    function Q0(e,t,r){const n=new Float32Array(e.length);for(let c=0;c<e.length;c+=1){const l=e[c],u=Math.abs(l);if(u<=t||u===0){n[c]=l;continue}const f=t*(u/t)**(1/r);n[c]=Math.sign(l)*f}return n}
    function Z0(e,t,r=0,n=st.processing){const c=new Float32Array(e);if(c.length===0)return c;const l=Math.max(1,Math.round(n.noiseGateHopMs/1e3*t)),u=bs(c,t,n.noiseGateFrameMs,n.noiseGateHopMs),f=Ng(c,t,r,n,u);if(!f.hasSpeechLikeRange)return c;const y=ct(n.noiseGateMinimumDb),b=Math.max(f.noiseFloorRms*f.gateOpenMultiplier,f.loudRms*.11,y),v=Math.max(f.noiseFloorRms*f.gateCloseMultiplier,b*.45),C=ct(f.gateFloorGainDb),M=Math.min(1,l/Math.max(1,Math.round(n.noiseGateAttackMs/1e3*t))),T=Math.min(1,l/Math.max(1,Math.round(f.gateReleaseMs/1e3*t))),E=[],j=D=>{let A=C;if(D>=b)A=1;else if(D>v){const H=(D-v)/Math.max(1e-6,b-v);A=C+(1-C)*Math.max(0,Math.min(1,H))}return A};let P=j(u[0]??0);for(const D of u){const A=j(D),H=A>P?M:T;P+=(A-P)*H,E.push(P)}const O=new Float32Array(c.length);for(let D=0;D<c.length;D+=1){const A=D/l,H=Math.min(E.length-1,Math.floor(A)),q=Math.min(E.length-1,H+1),U=A-H,B=E[H]*(1-U)+E[q]*U;O[D]=c[D]*B}return O}
    function TS(e,t,r=0,n=st.processing){if(e.length===0)return{samples:new Float32Array,sampleRate:t,detectedVoice:!1,startSample:0,endSample:0};const c=Math.max(1,Math.round(n.trimFrameMs/1e3*t)),l=Math.max(1,Math.round(n.trimHopMs/1e3*t)),u=Math.round(n.trimPaddingMs/1e3*t),f=bs(e,t,n.trimFrameMs,n.trimHopMs),y=Ng(e,t,r,n),b=Math.max(ct(-54),y.noiseFloorRms*y.trimMultiplier,y.absoluteRms*.03);let v=-1,C=-1;for(let P=0;P<f.length;P+=1){const O=P*l,D=Math.min(e.length,O+c);f[P]>b&&(v<0&&(v=O),C=D)}if(v<0||C<0)return{samples:new Float32Array(e),sampleRate:t,detectedVoice:!1,startSample:0,endSample:e.length};const M=Math.max(0,v-u),T=Math.min(e.length,C+u),E=Math.round(n.minimumVoiceMs/1e3*t),j=C-v>=E;return{samples:e.slice(M,T),sampleRate:t,detectedVoice:j,startSample:M,endSample:T}}
    function DS(e,t,r,n,c,l){const u=Wv(nl(e,r),1),f=Z0(u,t,n>0?n*r:0,l),y=Q0(f,ct(l.compressorThresholdDb),l.compressorRatio);return Wv(y,c)}
    function $v(e,t,r=0,n=st.processing){const c=Ag(e),l=IS(c,t,r,n),u=TS(c,t,l,n),f=fo(u.samples),y=Tr(u.samples);if(AS(c,t,l,n)||!u.detectedVoice||f<=l*1.2||f===0){const j=nl(u.samples,ct(n.noiseGateFloorGainDb));return{samples:j,sampleRate:t,detectedVoice:!1,originalRms:f,processedRms:fo(j),originalPeak:y,processedPeak:Tr(j),appliedGainDb:0,trimStartSample:u.startSample,trimEndSample:u.endSample}}const v=ct(n.targetRmsDb),C=ct(n.maxAutoGainDb),M=ct(n.maxPeakDb),T=Math.max(1,Math.min(C,v/f)),E=DS(u.samples,t,T,l,M,n);return{samples:E,sampleRate:t,detectedVoice:u.detectedVoice,originalRms:f,processedRms:fo(E),originalPeak:y,processedPeak:Tr(E),appliedGainDb:pa(T),trimStartSample:u.startSample,trimEndSample:u.endSample}}
    return $v;
  })();
  /** Признаки оригинала (mono-сэмплы и частота), как их считает сайт для моба. */
  function vxScRefFeatures(samples, sampleRate) {
    const p = vxScProcess(samples, sampleRate, 0);
    return vxScFeatures(p.samples, p.sampleRate);
  }

  /* Раунды: сайт сам вызывает /api/round/start, когда реплика становится «моей». Запоминаем ответ по названию и подписи реплики. */
  const vxScRounds = new Map();
  let vxScSession = null;
  let vxScWhy = '';
  const vxScFail = (why) => { vxScWhy = why; return null; };
  const vxScWhyNot = (why) => { vxScWhy = why; };
  const vxScWhyText = () => vxScWhy || 'причина неизвестна';
  const vxScSetSession = (id) => { if (id && typeof id === 'string') vxScSession = id; };
  const vxScKey = (title, caption) => String(title || '') + '\u0001' + String(caption || '');
  function vxScRoundSeen(req, res) {
    if (!req || !req.lc || !res || !res.roundId || !res.roundToken) return;
    if (req.sessionId) vxScSession = req.sessionId;
    vxScRounds.set(vxScKey(req.lc.title, req.lc.caption), {
      sessionId: req.sessionId, roundId: res.roundId, roundToken: res.roundToken, expiresAt: Date.parse(res.expiresAt) || 0,
    });
  }
  const vxScPost = (url, body) => window.fetch(url, {
    method: 'POST', credentials: 'same-origin',
    headers: { 'content-type': 'application/json', 'x-voxalike-request-id': crypto.randomUUID() },
    body: JSON.stringify(body),
  });
  /** Свежий раунд для реплики (если сайт ещё не открыл его или он просрочен). */
  async function vxScNewRound(a, refFeatures) {
    if (!vxScSession) return vxScFail('нет номера сессии сайта');
    const lc = { title: a.title, caption: a.caption, duration: refFeatures.duration };
    const res = await vxScPost('/api/round/start', { sessionId: vxScSession, packId: 'local', localClip: lc });
    if (!res.ok) return vxScFail('сайт не открыл раунд (код ' + res.status + ')');
    const d = await res.json();
    if (!d || !d.roundId || !d.roundToken) return vxScFail('сайт не выдал раунд');
    const rd = { sessionId: vxScSession, roundId: d.roundId, roundToken: d.roundToken, expiresAt: Date.parse(d.expiresAt) || 0 };
    vxScRounds.set(vxScKey(a.title, a.caption), rd);
    return rd;
  }
  /** Очки для реплики a (assignment с title/caption) по готовому звуку up = {samples, sampleRate} и звуку оригинала ref = {samples, sampleRate}.
   *  null — нет раунда/оригинала или сайт отказал. */
  async function vxScoreTake(a, up, ref) {
    vxScWhy = '';
    if (!a || !ref || !ref.samples) return vxScFail('нет звука оригинала');
    const refFeatures = vxScRefFeatures(ref.samples, ref.sampleRate);
    const playerFeatures = vxScFeatures(up.samples, up.sampleRate);
    const send = async (rd) => {
      const res = await vxScPost('/api/score', { sessionId: rd.sessionId, roundId: rd.roundId, roundToken: rd.roundToken, playerFeatures, localReferenceFeatures: refFeatures });
      if (!res.ok) return vxScFail('сайт отклонил оценку (код ' + res.status + ')');
      const j = await res.json();
      return j && typeof j.total === 'number' ? j : vxScFail('сайт вернул оценку без очков');
    };
    let rd = vxScRounds.get(vxScKey(a.title, a.caption));
    if (rd && !(rd.expiresAt && Date.now() > rd.expiresAt - 5000)) { const j = await send(rd); if (j) return j; }
    rd = await vxScNewRound(a, refFeatures);
    return rd ? send(rd) : null;
  }
