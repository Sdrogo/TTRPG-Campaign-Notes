// Generates the #459 landing page mockups: self-contained HTML (fonts and
// images inlined) with the app's tokens and a working live preview.
// node gen-mockups.js <outdir>   (run from the repository, needs frontend/node_modules)
const fs = require('fs');
const path = require('path');
const out = process.argv[2] || '.';
const root = path.resolve(__dirname, '..', '..', '..');
const b64 = (p) => fs.readFileSync(path.join(root, p)).toString('base64');
const font = (w, s = 'normal') => `@font-face{font-family:'EB Garamond';font-style:${s};font-weight:${w};src:url(data:font/woff2;base64,${b64(`frontend/node_modules/@fontsource/eb-garamond/files/eb-garamond-latin-${w}-${s}.woff2`)}) format('woff2')}`;
const img = (f) => `data:image/webp;base64,${b64(`frontend/public/demo/${f}.webp`)}`;
const IMG = { mirai: img('mirai'), collector: img('collector'), kissa: img('kissa'), lobn: img('lobn'), reddoor: img('red-door') };

// ---------- icons (24px, stroke) ----------
const P = {
  play: '<path d="M8 5v14l11-7z" fill="currentColor" stroke="none"/>',
  signin: '<path d="M10 17l5-5-5-5M15 12H3M14 4h5a1 1 0 011 1v14a1 1 0 01-1 1h-5"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeoff: '<path d="M3 3l18 18M10.6 5.1A10 10 0 0112 5c6.5 0 10 7 10 7a17 17 0 01-3.2 4.1M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7a9.6 9.6 0 005.4-1.6M9.9 9.9a3 3 0 004.2 4.2"/>',
  users: '<circle cx="9" cy="8" r="3.2"/><path d="M3 19c.8-3.2 3.2-5 6-5s5.2 1.8 6 5"/><circle cx="17" cy="9" r="2.4"/><path d="M16.5 14c2.3.2 4 1.8 4.5 4.5"/>',
  scroll: '<path d="M7 4h11a2 2 0 012 2v1h-4M7 4a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7M7 4a2 2 0 012 2v2H5M9 11h6M9 15h6"/>',
  chat: '<path d="M4 5h11a1 1 0 011 1v7a1 1 0 01-1 1H9l-4 3v-3H4a1 1 0 01-1-1V6a1 1 0 011-1z"/><path d="M16 9h4a1 1 0 011 1v7a1 1 0 01-1 1h-1v3l-4-3h-4a1 1 0 01-1-1v-1"/>',
  map: '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z"/><path d="M9 4v14M15 6v14"/>',
  list: '<path d="M10 6h10M10 12h10M10 18h10"/><path d="M3.5 6l1.5 1.5L7.5 5M3.5 12l1.5 1.5L7.5 11M3.5 18l1.5 1.5L7.5 17"/>',
  squares: '<rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1"/>',
  timer: '<circle cx="12" cy="13" r="7.5"/><path d="M12 13V9M9.5 2.5h5M12 2.5v3"/>',
  export: '<path d="M12 3v12M7 8l5-5 5 5M5 14v5a1 1 0 001 1h12a1 1 0 001-1v-5"/>',
  crown: '<path d="M4 17l-1-9 5 4 4-7 4 7 5-4-1 9z"/><path d="M4 20h16"/>',
  mask: '<path d="M4 6c3 1 13 1 16 0 0 7-3 12-8 12S4 13 4 6z"/><path d="M8.5 10.5c1 .6 2 .6 3 0M12.5 10.5c1 .6 2 .6 3 0"/>',
  sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
  reset: '<path d="M4 4v6h6"/><path d="M5 15a7.5 7.5 0 102-7.6L4 10"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  part: '<path d="M6 12h12"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="1.5"/><path d="M8 10.5V7.5a4 4 0 018 0v3"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  doc: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>',
  quote: '<path d="M9 7H5v5h4l-2 5M19 7h-4v5h4l-2 5"/>',
};
const ic = (n, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n]}</svg>`;

// ---------- CSS ----------
const CSS = `
${font(500)}${font(600)}${font(400, 'italic')}
:root{--bg-base:#0d0a0f;--bg-surface:#17121c;--bg-raised:#1f1826;--text-primary:#e8e3ea;--text-muted:#9b8ba3;
--accent-primary:#ea3333;--accent-strong:#f75555;--border-default:#2a2230;--d4:#3a3042;--d5:#2c2433;
--state-warning:#c2820a;--state-success:#4f9c6c;--state-error:#dc2626;
--font-display:'EB Garamond',Garamond,Georgia,serif;--font-sans:Inter,'Segoe UI',system-ui,sans-serif;--font-mono:'JetBrains Mono',Consolas,monospace}
*{box-sizing:border-box}[hidden]{display:none!important}html{background:#08060a}
body{margin:0;background:#08060a;color:var(--text-primary);font:16px/1.5 var(--font-sans);padding:32px}
body.bare{padding:0}
h1.sheet{font:600 28px var(--font-display);margin:0 0 4px}p.sheet{color:var(--text-muted);margin:0 0 24px;max-width:980px}
.row{display:flex;gap:32px;align-items:flex-start;flex-wrap:wrap}
.cap{color:var(--text-muted);font-size:14px;margin:8px 0 0;max-width:560px}.cap b{color:var(--text-primary)}
.frame{background:var(--bg-base);border:1px solid var(--border-default);border-radius:8px;overflow:hidden;position:relative}
.desk{width:1280px}.phone{width:375px}
svg.i{width:18px;height:18px;flex:none}svg.i.s{width:16px;height:16px}svg.i.xs{width:14px;height:14px}svg.i.l{width:22px;height:22px}svg.i.xl{width:28px;height:28px}
a{color:var(--accent-primary);text-decoration:none}
.muted{color:var(--text-muted)}
.btn{display:inline-flex;align-items:center;gap:8px;height:38px;padding:0 16px;border-radius:4px;border:1px solid var(--d4);background:var(--bg-raised);color:var(--text-primary);font:500 16px var(--font-sans);white-space:nowrap;cursor:pointer}
.btn.lg{height:44px;padding:0 20px;font-size:17px}
.btn.sm{height:30px;padding:0 10px;font-size:14px}
.btn.primary{background:var(--accent-primary);border-color:var(--accent-primary);color:#fff}
.btn.primary:hover{background:var(--accent-strong)}
.btn.subtle{background:none;border-color:transparent;color:var(--text-muted)}
.btn.warn{background:rgba(194,130,10,.16);border-color:transparent;color:#f0c36a}
.btn:focus-visible,.seg button:focus-visible,a:focus-visible{outline:2px solid var(--accent-primary);outline-offset:2px}
.badge{display:inline-flex;align-items:center;gap:4px;height:22px;padding:0 7px;border-radius:4px;font-size:12px;font-weight:600;border:1px solid var(--d4);color:var(--text-muted);white-space:nowrap}
.badge.master{border-color:transparent;background:rgba(234,51,51,.14);color:#ff9a9a}
.badge.private{border-color:transparent;background:rgba(143,118,214,.18);color:#b9a6f0}
.badge.revealed{border-color:transparent;background:rgba(194,130,10,.18);color:#f0c36a}
.badge.tag{border-color:transparent;background:var(--d5);color:var(--text-primary);font-weight:500}
/* public top bar (today's PublicTopBar) */
.top{height:60px;display:flex;align-items:center;gap:12px;padding:0 32px;border-bottom:1px solid var(--border-default)}
.top .app{font:600 22px var(--font-display);margin-right:auto;display:flex;align-items:center;gap:10px}
.top .seal{width:26px;height:26px;border:1px solid var(--d4);border-radius:4px;display:inline-flex;align-items:center;justify-content:center;font:600 14px var(--font-display);color:var(--accent-primary)}
.flag{width:24px;height:16px;border-radius:2px;background:linear-gradient(90deg,#009246 33%,#fff 33% 66%,#ce2b37 66%);display:inline-block}
.phone .top{padding:0 16px}
/* shared section bits */
.wrap{max-width:1120px;margin:0 auto;padding:0 40px}
.phone .wrap{padding:0 16px}
.st{display:flex;align-items:center;gap:12px;margin:0 0 18px}
.st .folio{font:13px var(--font-mono);color:var(--text-muted)}
.st h2{font:600 26px var(--font-display);margin:0;white-space:nowrap}
.st .rule{flex:1;height:1px;background:var(--border-default)}
.phone .st h2{font-size:22px;white-space:normal}
.eyebrow{font:13px var(--font-mono);letter-spacing:.06em;text-transform:uppercase;color:var(--text-muted)}
h1.hero{font:600 34px/1.15 var(--font-display);margin:10px 0 14px;max-width:560px}
.lead{font-size:18px;color:var(--text-muted);max-width:540px;margin:0}
.note-small{font-size:14px;color:var(--text-muted)}
footer.f{display:flex;justify-content:space-between;align-items:center;border-top:1px solid var(--border-default);padding:18px 0;margin-top:8px;font-size:14px;color:var(--text-muted)}
footer.f a{color:var(--text-muted)}

/* ---------- the live preview ---------- */
.pv{background:var(--bg-surface);border:1px solid var(--border-default);border-radius:8px;overflow:hidden;box-shadow:0 18px 50px rgba(0,0,0,.45)}
.pv-head{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:10px 12px;border-bottom:1px solid var(--border-default);background:var(--bg-raised)}
.pv-head .lbl{font-size:13px;color:var(--text-muted)}
.seg{display:inline-flex;background:var(--bg-base);border:1px solid var(--d4);border-radius:4px;padding:2px;gap:2px}
.seg button{all:unset;cursor:pointer;display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 10px;border-radius:3px;font-size:14px;color:var(--text-muted);white-space:nowrap}
.seg button[aria-checked="true"]{background:var(--bg-raised);color:var(--text-primary);box-shadow:inset 0 0 0 1px var(--d4)}
.seg button .who{font-size:12px;color:var(--text-muted)}
.pv-head{flex-wrap:nowrap}.pv-head .reset{margin-left:auto;padding:0 8px}.seg button{padding:0 8px}
.pv-body{display:grid;grid-template-columns:200px 1fr;min-height:330px}
.pv-side{border-right:1px solid var(--border-default);padding:10px 8px;display:flex;flex-direction:column;gap:2px;background:var(--bg-base)}
.pv-side .room{font:600 15px var(--font-display);padding:2px 6px 8px;border-bottom:1px solid var(--border-default);margin-bottom:6px}
.pv-side .item{display:flex;align-items:center;gap:8px;padding:5px 6px;border-radius:4px;font-size:14px;line-height:1.25}
.pv-side .item img{width:26px;height:26px;border-radius:3px;object-fit:cover;flex:none}
.pv-side .item.on{background:var(--bg-raised)}
.pv-side .item .nm{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pv-side .item .nmw{min-width:0;display:flex;flex-direction:column;gap:2px}.pv-side .item .badge{height:17px;font-size:10px;padding:0 5px;align-self:flex-start}
.pv-doc{padding:16px 18px 18px;min-width:0}
.pv-doc .dh{display:flex;gap:14px;align-items:flex-start}
.pv-doc .dh img{width:74px;height:74px;border-radius:6px;object-fit:cover;flex:none;border:1px solid var(--border-default)}
.pv-doc h3{font:600 24px/1.1 var(--font-display);margin:0}
.pv-doc .sub{color:var(--text-muted);font-size:15px;margin:2px 0 6px}
.pv-doc .tags{display:flex;gap:6px;flex-wrap:wrap}
.pv-doc p.d{font-size:15px;line-height:1.55;margin:12px 0 4px}
.pv-doc p.d .m{color:var(--accent-primary);border-bottom:1px dotted rgba(234,51,51,.6)}
.pvn{border:1px solid var(--border-default);border-radius:6px;padding:10px 12px;margin-top:10px;background:var(--bg-base);transition:opacity .35s,transform .35s,border-color .35s}
.pvn .nh{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.pvn .nh h4{font:600 17px var(--font-display);margin:0}
.pvn .nh .btn{margin-left:auto}
.pvn p{margin:6px 0 0;font-size:15px;line-height:1.5}
.pvn.secret{border-color:rgba(234,51,51,.35)}
.pvn.just{border-color:var(--state-warning);box-shadow:0 0 0 1px rgba(194,130,10,.35)}
.pvn.enter{opacity:0;transform:translateY(6px)}
.pv-cap{display:flex;align-items:center;gap:10px;padding:10px 14px;border-top:1px solid var(--border-default);font-size:14px;color:var(--text-muted);background:var(--bg-raised);min-height:46px}
.pv-cap b{color:var(--text-primary);font-weight:600}
.pv-cap svg{color:var(--text-muted)}
@media (prefers-reduced-motion: reduce){.pvn{transition:none}.pvn.enter{opacity:1;transform:none}}
.reduce .pvn{transition:none}
.phone .pv-body{grid-template-columns:1fr}
.phone .pv-side{display:none}
.phone .pv-head{padding:8px}
.phone .seg{width:100%}.phone .seg button{flex:1;justify-content:center;padding:0 4px;font-size:13px}
.phone .seg button .who{display:none}
.phone .pv-head .lbl{display:none}
.phone .pv-head .reset{padding:0 6px}
.phone .pv-doc{padding:12px}
.phone .pv-doc .dh img{width:60px;height:60px}
.phone .pv-doc h3{font-size:21px}

/* comparison table */
table.cmp{width:100%;border-collapse:collapse;font-size:15px}
table.cmp th,table.cmp td{border-bottom:1px solid var(--border-default);padding:10px 12px;text-align:left;vertical-align:top}
table.cmp thead th{font:600 13px var(--font-sans);color:var(--text-muted);text-transform:none}
table.cmp thead th.us{color:var(--text-primary);font:600 17px var(--font-display)}
table.cmp td.us{background:rgba(234,51,51,.05)}
table.cmp th.us{background:rgba(234,51,51,.05)}
table.cmp tbody th{font-weight:500;width:30%}
.yn{display:inline-flex;align-items:center;gap:6px;color:var(--text-muted);font-size:14px}
.yn.y{color:#8fd3a8}.yn.n{color:#a9939f}.yn.p{color:#d8b26a}
.ys{color:var(--text-muted);font-size:13px;margin-top:2px}
/* features list */
.feats{display:grid;grid-template-columns:repeat(3,1fr);gap:4px}
.feat{display:flex;gap:12px;align-items:flex-start;padding:12px;border-radius:6px;color:inherit;border:1px solid transparent}
.feat:hover{background:var(--bg-surface);border-color:var(--border-default)}
.feat svg{color:var(--text-muted);margin-top:2px}
.feat b{display:block;font:600 18px var(--font-display);color:var(--text-primary)}
.feat span{font-size:14px;color:var(--text-muted)}
.feat .go{font-size:13px;color:var(--accent-primary);display:none}
.feat:hover .go{display:inline}
.phone .feats{grid-template-columns:1fr}
/* role columns */
.roles{display:grid;grid-template-columns:1fr 1fr;gap:28px}
.role{border-top:2px solid var(--d4);padding-top:14px}
.role h3{font:600 22px var(--font-display);margin:0 0 4px;display:flex;align-items:center;gap:10px}
.role .who{color:var(--text-muted);font-size:15px;margin:0 0 12px}
.role ul{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:12px}
.role li{display:flex;gap:10px;font-size:16px}
.role li .k{font:13px var(--font-mono);color:var(--text-muted);margin-top:3px;flex:none}
.role li b{font-weight:600}
.role li span{color:var(--text-muted)}
.phone .roles{grid-template-columns:1fr}
/* end strip */
.endcta{display:flex;align-items:center;gap:20px;flex-wrap:wrap;border:1px solid var(--border-default);background:var(--bg-surface);border-radius:6px;padding:20px 24px}
.endcta h2{font:600 24px var(--font-display);margin:0}
.endcta p{margin:2px 0 0;color:var(--text-muted);font-size:15px}
.endcta .btn{margin-left:auto}
.phone .endcta .btn{margin-left:0}
`;

// ---------- preview markup + script ----------
const T = {
  masterOnly: 'Solo Master', priv: 'Privato', revealed: 'Rivelato', reveal: 'Rivela', reset: 'Ricomincia',
};
function preview(id, opts = {}) {
  const startAs = opts.as || 'master';
  return `
<div class="pv" id="${id}" data-as="${startAs}" data-revealed="${opts.revealed ? 1 : 0}">
  <div class="pv-head">
    <span class="lbl" id="${id}-lbl">Guarda come</span>
    <div class="seg" role="radiogroup" aria-labelledby="${id}-lbl">
      <button role="radio" data-who="master">${ic('crown', 's')}Morgan <span class="who">Master</span></button>
      <button role="radio" data-who="marco">${ic('mask', 's')}Marco <span class="who">gioca Jun</span></button>
      <button role="radio" data-who="giulia">${ic('mask', 's')}Giulia <span class="who">gioca Yui</span></button>
    </div>
    <button class="btn sm subtle reset" data-act="reset" aria-label="Ricomincia l'anteprima" title="Ricomincia">${ic('reset', 's')}</button>
  </div>
  <div class="pv-body">
    <nav class="pv-side" aria-label="Documenti della Stanza di esempio">
      <div class="room">La notte del Registro</div>
      <div class="item on" data-vis="room"><img src="${IMG.mirai}" alt=""><span class="nm">Hoshino Mirai</span></div>
      <div class="item" data-vis="room"><img src="${IMG.lobn}" alt=""><span class="nm">Lobn</span></div>
      <div class="item" data-vis="room"><img src="${IMG.reddoor}" alt=""><span class="nm">La Porta Rossa</span></div>
      <div class="item" data-vis="master"><img src="${IMG.collector}" alt=""><span class="nmw"><span class="nm">La Collezionista</span><span class="badge master">${T.masterOnly}</span></span></div>
      <div class="item" data-vis="marco"><img src="${IMG.kissa}" alt=""><span class="nmw"><span class="nm">Il manga kissa</span><span class="badge private">Privato di Marco</span></span></div>
    </nav>
    <article class="pv-doc">
      <div class="dh"><img src="${IMG.mirai}" alt="">
        <div><h3>Hoshino Mirai</h3><div class="sub">Il volto perfetto</div>
        <div class="tags"><span class="badge tag">PNG</span><span class="badge tag">Shibuya di notte</span></div></div></div>
      <p class="d">Sembra una ventenne e non invecchia da moltissimo tempo. Non si fida di nessuno tranne che di <span class="m">Lobn</span>, e rivuole <span class="m">Il Registro dei Favori</span> prima dell'alba.</p>
      <section class="pvn"><div class="nh"><h4>Legami</h4></div><p>Mirai si fida di <span class="m" style="color:var(--accent-primary)">Lobn</span> e sta cercando il Registro.</p></section>
      <section class="pvn secret" data-secret>
        <div class="nh"><h4>Cosa nasconde</h4><span class="badge master" data-b="master">${T.masterOnly}</span><span class="badge revealed" data-b="revealed">${ic('sparkle', 'xs')}${T.revealed}</span>
          <button class="btn sm warn" data-act="reveal">${ic('sparkle', 's')}${T.reveal}</button></div>
        <p>Mirai ha scritto lei l'ultima pagina del Registro, un secolo fa, e non l'ha detto a nessuno.</p>
      </section>
    </article>
  </div>
  <div class="pv-cap" aria-live="polite">${ic('eye', 's')}<span class="t"></span></div>
</div>`;
}
const SCRIPT = `
<script>
document.querySelectorAll('.pv').forEach(function(pv){
  var start={as:pv.dataset.as,rev:pv.dataset.revealed==='1'};
  var st={as:start.as,rev:start.rev};
  var CAP={
    master:function(){return st.rev?'<b>Morgan, il Master,</b> vede tutto. "Cosa nasconde" ora è visibile a tutta la Stanza.':'<b>Morgan, il Master,</b> vede tutto: 5 Documenti e 2 Note. Prova a passare a un Player.'},
    marco:function(){return st.rev?'<b>Marco</b> vede la Nota appena rivelata, segnata "Rivelato".':'<b>Marco</b> vede 4 Documenti e 1 Nota. Non sa che esiste "Cosa nasconde", né La Collezionista. Il manga kissa è il suo segreto.'},
    giulia:function(){return st.rev?'<b>Giulia</b> vede la Nota appena rivelata, segnata "Rivelato".':'<b>Giulia</b> vede 3 Documenti e 1 Nota: il segreto di Marco resta suo.'}
  };
  function render(prev){
    pv.querySelectorAll('.seg button').forEach(function(b){var on=b.dataset.who===st.as;b.setAttribute('aria-checked',on);b.tabIndex=on?0:-1});
    pv.querySelectorAll('.pv-side .item').forEach(function(it){var v=it.dataset.vis;it.hidden=!(v==='room'||st.as==='master'||v===st.as)});
    var s=pv.querySelector('[data-secret]');var show=st.as==='master'||st.rev;
    s.hidden=!show;
    s.querySelector('[data-b=master]').hidden=st.rev;
    s.querySelector('[data-b=revealed]').hidden=!(st.rev&&st.as!=='master');
    s.querySelector('[data-act=reveal]').hidden=!(st.as==='master'&&!st.rev);
    s.classList.toggle('secret',!st.rev);s.classList.toggle('just',st.rev&&st.as!=='master');
    if(show&&prev&&!prev.show){s.classList.add('enter');requestAnimationFrame(function(){requestAnimationFrame(function(){s.classList.remove('enter')})})}
    pv.querySelector('.pv-cap .t').innerHTML=CAP[st.as]();
    pv._show=show;
  }
  pv.querySelectorAll('.seg button').forEach(function(b){b.addEventListener('click',function(){var p={show:pv._show};st.as=b.dataset.who;render(p)})});
  pv.querySelector('.seg').addEventListener('keydown',function(e){var k=['master','marco','giulia'];var i=k.indexOf(st.as);
    if(e.key==='ArrowRight'||e.key==='ArrowDown'){i=(i+1)%3}else if(e.key==='ArrowLeft'||e.key==='ArrowUp'){i=(i+2)%3}else return;
    e.preventDefault();var p={show:pv._show};st.as=k[i];render(p);pv.querySelector('[data-who='+k[i]+']').focus()});
  pv.querySelector('[data-act=reveal]').addEventListener('click',function(){st.rev=true;render({show:true})});
  pv.querySelector('[data-act=reset]').addEventListener('click',function(){st.as='master';st.rev=false;render({show:true})});
  render();
});
</script>`;

// ---------- page pieces ----------
const topbar = (phone) => `<header class="top"><span class="app"><span class="seal">EL</span>Ex Libris</span>
  <span class="flag" title="Italiano"></span>${phone ? `<button class="btn sm">Accedi</button>` : `<button class="btn sm subtle">${ic('signin', 's')}Accedi</button>`}</header>`;

const FEATS = [
  ['users', 'Stanze e ruoli', 'Una Stanza per campagna, Master e Player.'],
  ['scroll', 'Documenti e Note', 'Luoghi, PNG ed eventi, collegati da menzioni.'],
  ['eyeoff', 'Visibilità e Rivela', 'Ognuno vede solo ciò che deve sapere.'],
  ['chat', 'Commenti', 'Discussioni su ogni Documento, anche in personaggio.'],
  ['map', 'Mappe', 'Relazioni e mappe geografiche, disegnate insieme.'],
  ['list', 'Sessione 0', 'Linee e Veli, domande e sondaggi.'],
  ['squares', 'Sezioni', 'La home della Stanza, come la vuoi.'],
  ['timer', 'Clock', 'Clock a segmenti, in gara o a turni.'],
  ['export', 'Esportazione', 'PDF in quattro stili, JSON e Markdown.'],
];
const feats = () => `<div class="feats">${FEATS.map(([i, t, s]) => `<a class="feat" href="#">${ic(i, 'l')}<div><b>${t}</b><span>${s}</span> <span class="go">Guardalo nella demo →</span></div></a>`).join('')}</div>`;

const MASTER = [
  ['Prepara i segreti', 'e rivelali con un clic quando la storia lo chiede.'],
  ['Guarda come un Player', 'prima di rivelare: la Stanza come la vede lui.'],
  ['Tutta la campagna in un posto', 'PNG, luoghi, mappe, Clock e Sessione 0.'],
  ['Stampala come un manuale', 'un PDF della Stanza in quattro stili.'],
];
const PLAYER = [
  ['Le tue note, le tue teorie', 'private, condivise con il Master o con chi scegli.'],
  ['Discuti su ogni Documento', 'anche in personaggio, con risposte e reazioni.'],
  ['Ritrova tutto', 'ricerca, Indice della Stanza, mappe e menzioni.'],
  ['Ti basta un invito', 'un link dal tuo Master, e accedi con Google, Discord o GitHub.'],
];
const roleList = (items) => `<ul>${items.map(([b, s], i) => `<li><span class="k">0${i + 1}</span><div><b>${b}</b> <span>${s}</span></div></li>`).join('')}</ul>`;
const roles = () => `<div class="roles">
  <div class="role"><h3>${ic('crown', 'l')}Per il Master</h3><p class="who">Chi crea la Stanza e tiene i fili della storia.</p>${roleList(MASTER)}</div>
  <div class="role"><h3>${ic('mask', 'l')}Per i Player</h3><p class="who">Chi entra con un invito e scopre la storia un pezzo alla volta.</p>${roleList(PLAYER)}</div></div>`;

const Y = (t = 'Sì', s = '') => `<span class="yn y">${ic('check', 'xs')}${t}</span>${s ? `<div class="ys">${s}</div>` : ''}`;
const N = (t = 'No', s = '') => `<span class="yn n">${ic('x', 'xs')}${t}</span>${s ? `<div class="ys">${s}</div>` : ''}`;
const Pa = (t = 'In parte', s = '') => `<span class="yn p">${ic('part', 'xs')}${t}</span>${s ? `<div class="ys">${s}</div>` : ''}`;
const CMP = [
  ['Ognuno vede solo ciò che il suo personaggio sa', N('No', 'tutti leggono tutto'), Pa('A mano', 'un canale per ogni segreto'), Pa('Per pagina', 'non per paragrafo'), Y('Sì', 'per Documento, Nota e Commento')],
  ['Il Master rivela al momento giusto', N('No', 'si copia e incolla'), Pa('A mano', 'si riscrive nel canale giusto'), N('No'), Y('Con un clic', 'segnato "Rivelato" a chi lo riceve')],
  ['Luoghi, PNG ed eventi collegati', Pa('Link a mano'), N('No', 'si perde scorrendo'), Y(), Y('Sì', 'menzioni automatiche e mappe')],
  ['Discussione su ogni voce', Pa('Commenti a margine'), Y('Sì', 'ma lontana dalle note'), Pa('In parte'), Y('Sì', 'anche in personaggio')],
  ['Un manuale da stampare', Pa('In parte'), N(), N(), Y('Sì', 'PDF in quattro stili')],
];
const cmpTable = () => `<table class="cmp"><caption style="text-align:left;color:var(--text-muted);font-size:14px;padding:0 0 8px">Ex Libris a confronto con gli strumenti che un gruppo usa di solito</caption>
<thead><tr><th scope="col"></th><th scope="col">Un documento condiviso</th><th scope="col">Una chat di gruppo</th><th scope="col">Una wiki</th><th scope="col" class="us">Ex Libris</th></tr></thead>
<tbody>${CMP.map(([r, a, b, c, d]) => `<tr><th scope="row">${r}</th><td>${a}</td><td>${b}</td><td>${c}</td><td class="us">${d}</td></tr>`).join('')}</tbody></table>`;
// phone: one card per tool
const cmpPhone = () => `<div style="display:flex;flex-direction:column;gap:10px">${[
  ['Un documento condiviso', 'Tutti leggono tutto: per un segreto serve un file a parte, e rivelarlo vuol dire copiarlo.'],
  ['Una chat di gruppo', 'Un canale per ogni segreto, e le informazioni si perdono scorrendo.'],
  ['Una wiki', 'Permessi per pagina, non per paragrafo, e nessun modo di rivelare al momento giusto.'],
].map(([h, p]) => `<div style="border:1px solid var(--border-default);border-radius:6px;padding:12px 14px"><div class="eyebrow" style="font-size:11px">Invece di</div><b style="font:600 18px var(--font-display)">${h}</b><p style="margin:4px 0 0;font-size:15px;color:var(--text-muted)">${p}</p></div>`).join('')}
<div style="border:1px solid rgba(234,51,51,.4);background:rgba(234,51,51,.05);border-radius:6px;padding:12px 14px"><b style="font:600 18px var(--font-display)">Ex Libris</b><p style="margin:4px 0 0;font-size:15px">Visibilità per Documento, Nota e Commento; il Master rivela con un clic; tutto collegato da menzioni e mappe; un PDF da stampare.</p></div></div>`;

const endcta = () => `<div class="endcta"><div><h2>Inizia la tua campagna</h2><p>Crea una Stanza e invita il tuo gruppo. Accedi con Google, Discord o GitHub.</p></div><button class="btn primary">${ic('signin', 's')}Accedi e crea una Stanza</button></div>`;
const footer = () => `<footer class="f"><span>Ex Libris</span><a href="#">Privacy</a></footer>`;
const demoBtn = (lg = true) => `<button class="btn primary ${lg ? 'lg' : ''}">${ic('play', 's')}Prova la demo</button>`;

// ---------- direction A: Archivio ----------
function pageA(phone) {
  const heroText = `<div><div class="eyebrow">Il taccuino della tua campagna</div>
    <h1 class="hero">Scrivete la campagna insieme. Ognuno legge solo ciò che il suo personaggio sa.</h1>
    <p class="lead">Luoghi, PNG, eventi e segreti in un'unica Stanza. Il Master decide chi vede cosa, e rivela il resto quando la storia lo chiede.</p>
    <div style="display:flex;gap:14px;align-items:center;margin-top:22px;flex-wrap:wrap">${demoBtn()}<span class="note-small">Senza account. Niente viene salvato.</span></div></div>`;
  return `${topbar(phone)}<main>
  <section class="wrap" style="padding-top:${phone ? 24 : 56}px;padding-bottom:${phone ? 28 : 56}px">
    <div style="display:grid;grid-template-columns:${phone ? '1fr' : '0.9fr 1.1fr'};gap:${phone ? 24 : 48}px;align-items:center">${heroText}
      <div>${preview(phone ? 'pa-p' : 'pa')}<p class="note-small" style="margin:8px 2px 0">Un pezzo della Demo, qui nella pagina: cambia chi guarda e prova a rivelare.</p></div></div>
  </section>
  <section class="wrap" style="padding-bottom:48px"><div class="st"><span class="folio">01</span><h2>Per chi gioca</h2><span class="rule"></span></div>${roles()}</section>
  <section class="wrap" style="padding-bottom:48px"><div class="st"><span class="folio">02</span><h2>Invece di…</h2><span class="rule"></span></div>${phone ? cmpPhone() : cmpTable()}</section>
  <section class="wrap" style="padding-bottom:48px"><div class="st"><span class="folio">03</span><h2>Cosa puoi fare</h2><span class="rule"></span></div>${feats()}</section>
  <section class="wrap" style="padding-bottom:8px">${endcta()}${footer()}</section></main>`;
}

// ---------- direction B: Il segreto al centro ----------
function pageB(phone) {
  const tools = [['Un documento condiviso', 'tutti leggono tutto.'], ['Una chat di gruppo', 'un canale per ogni segreto, e si perde scorrendo.'], ['Una wiki', 'permessi per pagina, e niente si rivela al momento giusto.']];
  return `${topbar(phone)}<main>
  <section class="wrap" style="text-align:center;padding-top:${phone ? 24 : 52}px;padding-bottom:24px">
    <h1 class="hero" style="margin:0 auto 12px;max-width:760px;font-size:${phone ? 30 : 34}px">Ogni campagna ha i suoi segreti.<br>Ex Libris sa a chi mostrarli.</h1>
    <p class="lead" style="margin:0 auto;max-width:620px">Il taccuino condiviso del tuo gruppo di gioco di ruolo: si scrive insieme, e ognuno vede solo ciò che il suo personaggio sa.</p>
    <div style="display:flex;gap:14px;align-items:center;justify-content:center;margin-top:20px;flex-wrap:wrap">${demoBtn()}<span class="note-small">Senza account</span></div>
  </section>
  <section class="wrap" style="max-width:${phone ? 'none' : '920px'};padding-bottom:${phone ? 32 : 56}px">
    <div class="eyebrow" style="text-align:center;margin-bottom:10px">Provalo qui: scegli chi guarda</div>${preview(phone ? 'pb-p' : 'pb')}</section>
  <section class="wrap" style="padding-bottom:48px"><div class="st"><span class="folio">01</span><h2>Invece di…</h2><span class="rule"></span></div>
    <div style="display:grid;grid-template-columns:${phone ? '1fr' : 'repeat(3,1fr)'};gap:${phone ? 12 : 24}px">${tools.map(([h, p]) => `<div style="border-left:2px solid var(--d4);padding:2px 0 2px 14px"><b style="font:600 19px var(--font-display)">${h}</b><p style="margin:4px 0 0;color:var(--text-muted);font-size:15px">${p}</p></div>`).join('')}</div>
    <p style="margin:18px 0 0;font-size:17px;max-width:820px">Con <b>Ex Libris</b> ogni Documento, Nota e Commento ha la sua visibilità, il Master rivela con un clic, e tutto resta collegato da menzioni e mappe.</p></section>
  <section class="wrap" style="padding-bottom:48px"><div class="st"><span class="folio">02</span><h2>Per chi gioca</h2><span class="rule"></span></div>${roles()}</section>
  <section class="wrap" style="padding-bottom:40px"><div class="st"><span class="folio">03</span><h2>E poi</h2><span class="rule"></span></div>
    <p style="margin:0;font-size:16px;line-height:2;color:var(--text-muted)">${FEATS.map(([i, t]) => `<a href="#" style="color:var(--text-primary);border-bottom:1px solid var(--d4);white-space:nowrap">${t}</a>`).join(' · ')}</p>
    <p class="note-small" style="margin:6px 0 0">Ognuna apre la Demo al passo del tour che la mostra.</p></section>
  <section class="wrap" style="padding-bottom:8px">${endcta()}${footer()}</section></main>`;
}

// ---------- direction C: Due sguardi ----------
function twin(phone) {
  // static two-pane view: the Master's and a Player's view of the same Document side by side
  const pane = (who, master) => `<div style="flex:1;min-width:0;border:1px solid var(--border-default);border-radius:8px;background:var(--bg-surface);overflow:hidden">
    <div style="display:flex;align-items:center;gap:8px;padding:8px 12px;border-bottom:1px solid var(--border-default);background:var(--bg-raised);font-size:14px">${ic(master ? 'crown' : 'mask', 's')}<b>${who}</b><span class="muted">${master ? 'Master' : 'gioca Jun'}</span>${master ? '' : `<span class="seg" style="margin-left:auto"><button aria-checked="true">Marco</button><button aria-checked="false">Giulia</button></span>`}</div>
    <div class="pv-doc" style="padding:14px">
      <div class="dh"><img src="${IMG.mirai}" alt="" style="width:56px;height:56px"><div><h3 style="font-size:21px">Hoshino Mirai</h3><div class="sub">Il volto perfetto</div></div></div>
      <section class="pvn" style="margin-top:12px"><div class="nh"><h4>Legami</h4></div><p>Mirai si fida di Lobn e sta cercando il Registro.</p></section>
      ${master ? `<section class="pvn secret"><div class="nh"><h4>Cosa nasconde</h4><span class="badge master">Solo Master</span><button class="btn sm warn">${ic('sparkle', 's')}Rivela</button></div><p>Mirai ha scritto lei l'ultima pagina del Registro, un secolo fa.</p></section>`
        : `<div style="margin-top:10px;border:1px dashed var(--d4);border-radius:6px;padding:16px 12px;color:var(--text-muted);font-size:14px;text-align:center">Qui, per Marco, non c'è niente.<br>Comparirà quando Morgan la rivela.</div>`}
    </div></div>`;
  return `<div style="display:flex;gap:${phone ? 10 : 16}px;flex-direction:${phone ? 'column' : 'row'};align-items:stretch">${pane('Morgan', true)}${phone ? '' : `<div style="align-self:center;color:var(--text-muted)">${ic('arrow', 'l')}</div>`}${pane('Marco', false)}</div>`;
}
function pageC(phone) {
  return `${topbar(phone)}<main>
  <section class="wrap" style="padding-top:${phone ? 24 : 48}px;padding-bottom:${phone ? 28 : 48}px">
    <div style="display:flex;gap:40px;align-items:flex-end;flex-wrap:wrap;margin-bottom:24px">
      <div style="flex:1;min-width:300px"><div class="eyebrow">Ex Libris</div><h1 class="hero" style="max-width:640px">Lo stesso Documento, due sguardi.</h1>
      <p class="lead">Il Master vede tutta la campagna; ogni Player solo ciò che il suo personaggio sa. Quando è il momento, il Master rivela, e il segreto compare.</p></div>
      <div style="display:flex;flex-direction:column;gap:6px;align-items:flex-start">${demoBtn()}<span class="note-small">Senza account. Niente viene salvato.</span></div></div>
    ${twin(phone)}
  </section>
  <section class="wrap" style="padding-bottom:48px"><div class="st"><span class="folio">01</span><h2>Per chi gioca</h2><span class="rule"></span></div>${roles()}</section>
  <section class="wrap" style="padding-bottom:48px"><div class="st"><span class="folio">02</span><h2>Invece di…</h2><span class="rule"></span></div>${phone ? cmpPhone() : cmpTable()}</section>
  <section class="wrap" style="padding-bottom:48px"><div class="st"><span class="folio">03</span><h2>Cosa puoi fare</h2><span class="rule"></span></div>${feats()}</section>
  <section class="wrap" style="padding-bottom:8px">${endcta()}${footer()}</section></main>`;
}

// ---------- preview states sheet ----------
function states() {
  const cell = (id, o, cap) => `<div style="width:620px">${preview(id, o)}<p class="cap">${cap}</p></div>`;
  return `<h1 class="sheet">Anteprima viva: gli stati</h1>
<p class="sheet">Lo stesso componente in tutte le direzioni (in C è diviso in due riquadri). Funziona davvero: clic, frecce della tastiera tra i membri, Rivela, Ricomincia. Dati: la Stanza della Demo, nel browser, nessuna chiamata al backend.</p>
<div class="row">
${cell('s1', { as: 'master' }, '<b>1. All\'apertura: il Master.</b> Vede tutti e 5 i Documenti e la Nota "Cosa nasconde", Solo Master, con il pulsante Rivela.')}
${cell('s2', { as: 'marco' }, '<b>2. Marco (gioca Jun).</b> La Nota segreta e La Collezionista spariscono; vede il manga kissa, che è privato suo. Niente indica che esista altro: è così anche nell\'app.')}
${cell('s3', { as: 'giulia' }, '<b>3. Giulia (gioca Yui).</b> Neanche il manga kissa: il segreto di Marco resta suo. Mostra che anche tra Player la visibilità cambia.')}
${cell('s4', { as: 'marco', revealed: true }, '<b>4. Dopo Rivela, visto da Marco.</b> La Nota compare con il bordo e il segno "Rivelato" (--state-warning), come nell\'app. Ricomincia torna allo stato 1; anche ricaricare la pagina.')}
</div>
<div class="row" style="margin-top:32px">
<div style="width:620px" class="reduce">${preview('s5', { as: 'master' })}<p class="cap"><b>5. Tastiera e lettori di schermo.</b> Il selettore è un gruppo di radio: Tab entra sul membro scelto, le frecce cambiano membro, Spazio o Invio su Rivela. La riga in basso è una regione "polite": chi usa un lettore di schermo sente cosa è cambiato. Con "riduci animazioni" la Nota compare senza dissolvenza.</p></div>
<div class="phone frame" style="padding:12px;position:relative;margin-top:40px">${preview('s6', { as: 'marco' })}<p class="cap" style="padding:0 4px">Telefono: niente elenco a sinistra, il selettore occupa tutta la larghezza (solo i nomi), Ricomincia è l’icona a destra.</p></div>
</div>`;
}

// ---------- write ----------
const page = (title, body, bare) => `<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><meta name="claude:search" content="Mockup della landing page pubblica di Ex Libris, un taccuino condiviso per campagne di gioco di ruolo: tre direzioni di design a tema scuro, con un'anteprima interattiva in cui si cambia chi guarda (Master o Player) e si rivela una Nota segreta."><style>${CSS}</style></head><body${bare ? ' class="bare"' : ''}>${body}${SCRIPT}</body></html>`;
const sheet = (title, intro, fn) => page(title, `<h1 class="sheet">${title}</h1><p class="sheet">${intro}</p>
<div class="row"><div><div class="frame desk">${fn(false)}</div><p class="cap">Desktop, 1280 px</p></div>
<div><div class="frame phone">${fn(true)}</div><p class="cap">Telefono, 375 px</p></div></div>`);

const files = {
  'A-archivio.html': sheet('A · Archivio', 'Hero su due colonne: il messaggio a sinistra, l\'anteprima viva a destra come una finestra dell\'app. Sotto, sezioni rigate con numeri di folio: Per chi gioca (Master e Player affiancati), Invece di… (tabella di confronto), Cosa puoi fare (le 9 funzioni, ognuna apre il tour), poi l\'unico invito ad accedere.', pageA),
  'B-segreto.html': sheet('B · Il segreto al centro', 'Hero centrata e breve; l\'anteprima viva è il pezzo grande della pagina, subito sotto. Il confronto è in tre frasi invece che in tabella, le funzioni diventano una riga di link. È la più breve e la più "racconto".', pageB),
  'C-due-sguardi.html': sheet('C · Due sguardi', 'L\'anteprima mostra insieme la vista del Master e quella di un Player, uno accanto all\'altro: la differenza si vede senza cliccare. Rivela nel riquadro del Master fa comparire la Nota in quello del Player. Sul telefono i riquadri vanno uno sotto l\'altro.', pageC),
  'D-stati-anteprima.html': page('Anteprima: stati', states()),
};
for (const [f, html] of Object.entries(files)) fs.writeFileSync(path.join(out, f), html);
fs.writeFileSync(path.join(out, 'index.html'), page('#459 Landing page: mockup', `<h1 class="sheet">#459 · Landing page: mockup v1</h1>
<p class="sheet">Tre direzioni per la landing pubblica (<code>/</code>), più gli stati dell'anteprima viva. Tema e font dell'app, testi in italiano, dati della Stanza della Demo ("La notte del Registro"). Le anteprime funzionano: prova a cambiare chi guarda e a rivelare.</p>
<ul style="line-height:2">${Object.keys(files).map((f) => `<li><a href="${f}">${f}</a></li>`).join('')}</ul>`));
console.log('written', Object.keys(files).length + 1, 'files to', out);
