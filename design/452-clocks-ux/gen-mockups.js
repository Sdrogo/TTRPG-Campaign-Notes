// Generates the #452 Clocks mockups: self-contained HTML with the app's tokens.
// node gen-mockups.js <outdir>
const fs = require('fs');
const path = require('path');
const out = process.argv[2] || '.';

const PAL = { green: '#51cf66', red: '#f75555', blue: '#339af0', violet: '#8f76d6', gold: '#fcc419', champagne: '#c1a470', silver: '#b5b5ac', orange: '#ff9500' };

const CSS = `
:root{--bg-base:#0d0a0f;--bg-surface:#17121c;--bg-raised:#1f1826;--text-primary:#e8e3ea;--text-muted:#9b8ba3;
--accent-primary:#ea3333;--accent-strong:#f75555;--border-default:#2a2230;--d4:#3a3042;--d5:#2c2433;
--state-warning:#c2820a;--state-success:#4f9c6c;--state-error:#dc2626;--violet:#8f76d6;
--font-display:'EB Garamond',Garamond,Georgia,serif;--font-sans:Inter,'Segoe UI',system-ui,sans-serif;--font-mono:'JetBrains Mono',Consolas,monospace}
*{box-sizing:border-box}body{margin:0;background:#08060a;color:var(--text-primary);font:16px/1.5 var(--font-sans);padding:32px}
h1.sheet{font:600 28px var(--font-display);margin:0 0 4px}p.sheet{color:var(--text-muted);margin:0 0 24px;max-width:960px}
.row{display:flex;gap:32px;align-items:flex-start;flex-wrap:wrap}.row>div{width:min-content}.row>div>.frame{flex:none}
.cap{color:var(--text-muted);font-size:14px;margin:8px 0 0;max-width:560px}.cap b{color:var(--text-primary)}
.frame{background:var(--bg-base);border:1px solid var(--border-default);border-radius:8px;overflow:hidden;position:relative}
.desk{width:1240px}.phone{width:375px}
.top{height:56px;display:grid;grid-template-columns:1fr auto 1fr;align-items:center;padding:0 16px;border-bottom:1px solid var(--border-default)}
.top .l,.top .r{display:flex;align-items:center;gap:8px}.top .r{justify-content:flex-end}
.top .app{font:600 20px var(--font-display)}
.btn{display:inline-flex;align-items:center;gap:8px;height:36px;padding:0 14px;border-radius:4px;border:1px solid var(--d4);background:var(--bg-raised);color:var(--text-primary);font:500 15px var(--font-sans);white-space:nowrap}
.btn.sm{height:30px;padding:0 10px;font-size:14px}
.btn.primary{background:var(--accent-primary);border-color:var(--accent-primary);color:#fff}
.btn.subtle{background:none;border-color:transparent;color:var(--text-muted)}
.btn.light{background:rgba(234,51,51,.14);border-color:transparent;color:#ff8a8a}
.btn.danger{background:none;border-color:var(--state-error);color:#f87171}
.btn.dis{opacity:.45}
.kbd{font:12px var(--font-mono);border:1px solid var(--d4);border-bottom-width:2px;border-radius:4px;padding:0 5px;color:var(--text-muted)}
.ai{width:32px;height:32px;display:inline-flex;align-items:center;justify-content:center;border-radius:4px;color:var(--text-muted);border:1px solid transparent;flex:none}
.ai.box{border-color:var(--d4);background:var(--bg-raised);color:var(--text-primary)}.ai.sm{width:28px;height:28px}
.avatar{width:32px;height:32px;border-radius:50%;background:#4a3556;display:inline-flex;align-items:center;justify-content:center;font-size:13px;font-weight:600}
svg.i{width:18px;height:18px;flex:none}svg.i.s{width:16px;height:16px}svg.i.xs{width:14px;height:14px}svg.i.l{width:32px;height:32px}
.page{padding:24px 48px 40px}.phone .page{padding:16px 16px 32px}
.crumb{color:var(--text-muted);font-size:14px}
.ph{display:flex;align-items:flex-end;gap:16px;flex-wrap:wrap;padding-bottom:14px;border-bottom:1px solid var(--border-default)}
.ph h1{font:600 26px var(--font-display);margin:2px 0 0}.ph .desc{color:var(--text-muted);font-size:15px;margin:2px 0 0}
.ph .acts{margin-left:auto;display:flex;gap:8px;flex-wrap:wrap}
.phone .ph .acts{margin-left:0}
.legend{display:flex;gap:16px;align-items:center;flex-wrap:wrap;color:var(--text-muted);font-size:14px;margin-top:12px}
.sw{display:inline-block;width:12px;height:12px;border-radius:2px;vertical-align:-1px;margin-right:6px}
.badge{display:inline-flex;align-items:center;gap:4px;height:22px;padding:0 7px;border-radius:4px;font-size:12px;font-weight:600;border:1px solid var(--d4);color:var(--text-muted);white-space:nowrap}
.badge.light{border-color:transparent;background:var(--bg-raised)}
.badge.green{border-color:transparent;background:rgba(79,156,108,.18);color:#8fd3a8}
.badge.yellow{border-color:transparent;background:rgba(194,130,10,.18);color:#f0c36a}
.badge.violet{border-color:transparent;background:rgba(143,118,214,.18);color:#b9a6f0}
.badge.count{border-color:transparent;background:var(--d5);color:var(--text-muted);font-family:var(--font-sans)}
.muted{color:var(--text-muted)}.xs{font-size:14px}.sm{font-size:15px}.sb{font-weight:600}
a,.link{color:var(--accent-primary);text-decoration:none}
.region{margin-top:28px}
.rh{display:flex;align-items:center;gap:10px;margin:0 0 12px}
.rh h2{font:600 20px var(--font-display);margin:0}
.band{border:1px solid var(--border-default);border-radius:6px;background:var(--bg-surface);padding:14px 16px 16px;margin-bottom:14px}
.bh{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.bh h3{font:600 20px var(--font-display);margin:0}
.bh .rule{color:var(--text-muted);font-size:14px;flex-basis:100%}
.bh .ai{margin-left:auto}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(272px,1fr));gap:12px;margin-top:12px}
.phone .grid{grid-template-columns:1fr}
/* the new card */
.cc{background:var(--bg-surface);border:1px solid var(--border-default);border-radius:6px;padding:12px;display:grid;grid-template-columns:auto 1fr;column-gap:14px;row-gap:10px;position:relative}
.band .cc{background:var(--bg-base)}
.cc.sel{border-color:var(--accent-primary);box-shadow:0 0 0 1px var(--accent-primary)}
.cc .info{min-width:0;display:flex;flex-direction:column;gap:4px}
.cc .nm{font:600 18px/1.25 var(--font-display);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;padding-right:26px}
.cc .meta{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:14px;color:var(--text-muted)}
.cc .meta .n{font-family:var(--font-mono);font-size:13px;color:var(--text-primary)}
.cc .step{font-size:14px;line-height:1.35;border-left:2px solid var(--c,var(--d4));padding-left:8px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.cc .step .k{color:var(--text-muted)}
.cc .step.next{color:var(--text-muted);border-left-style:dashed}
.cc .ex{font-size:14px;color:var(--text-muted);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;line-height:1.35}
.cc .ctl{grid-column:1/-1;display:flex;align-items:center;gap:6px;border-top:1px solid var(--border-default);padding-top:10px}
.cc .ctl .more{margin-left:auto}
.cc .menu-ai{position:absolute;top:8px;right:8px}
.cc.glow .step{animation:none;background:rgba(252,196,25,.10)}
.cc.dim{opacity:.62}
.cc.sm2{grid-template-columns:auto 1fr;padding:10px}.cc.sm2 .nm{font-size:16px}
/* face */
.face{position:relative;flex:none}.face svg{display:block}
.fbadge{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:26px;height:26px;border-radius:50%;background:var(--bg-base);display:flex;align-items:center;justify-content:center;border:1px solid var(--d4)}
/* proposals */
.prop{border:1px solid var(--border-default);border-left:3px solid var(--violet);border-radius:6px;background:var(--bg-surface);padding:12px 16px}
.prow{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:8px 0}.prow+.prow{border-top:1px solid var(--border-default)}
.prow .t{flex:1;min-width:180px}.prow .t b{font:600 17px var(--font-display)}
/* folded lists */
.fold{border:1px solid var(--border-default);border-radius:6px;overflow:hidden}
.frow{display:flex;align-items:center;gap:10px;padding:11px 14px;font-size:15px}.frow+.frow{border-top:1px solid var(--border-default)}
.frow .hint{color:var(--text-muted);font-size:14px;margin-left:auto}
.frow.open{background:var(--bg-surface)}
.mini{display:flex;gap:10px;flex-wrap:wrap;padding:4px 14px 14px;background:var(--bg-surface)}
.mini .m{display:flex;align-items:center;gap:8px;border:1px solid var(--border-default);border-radius:4px;padding:6px 10px;font-size:14px;background:var(--bg-base)}
/* drawer */
.overlay{position:absolute;inset:0;background:rgba(5,3,7,.55)}
.drawer{position:absolute;top:0;right:0;bottom:0;width:440px;background:var(--bg-raised);border-left:1px solid var(--d4);box-shadow:-12px 0 32px rgba(0,0,0,.45);display:flex;flex-direction:column}
.drawer.static{position:relative;height:auto;box-shadow:none;border:1px solid var(--d4);border-radius:8px}
.dh{display:flex;align-items:flex-start;gap:8px;padding:16px 18px 12px;border-bottom:1px solid var(--border-default)}
.dh .tt{flex:1;min-width:0}.dh h2{font:600 24px/1.2 var(--font-display);margin:2px 0 6px}
.db{padding:16px 18px;overflow:auto;flex:1;display:flex;flex-direction:column;gap:20px}
.df{display:flex;gap:8px;padding:12px 18px;border-top:1px solid var(--border-default);flex-wrap:wrap}
.dface{display:flex;align-items:center;gap:18px}
.dface .side{display:flex;flex-direction:column;gap:8px}
.dface .big{font:600 15px var(--font-sans)}.dface .big span{font:500 24px var(--font-mono)}
.sec h3{font:600 18px var(--font-display);margin:0 0 6px;display:flex;align-items:center;gap:8px}
.md p{margin:0 0 8px;font-size:16px;line-height:1.55;max-width:62ch}.md p:last-child{margin:0}
.md .men{color:var(--accent-primary)}
.steps{list-style:none;margin:0;padding:0;display:flex;flex-direction:column}
.steps li{display:grid;grid-template-columns:26px 1fr auto;gap:10px;align-items:start;padding:7px 0;position:relative;font-size:15px;line-height:1.35}
.steps li::before{content:'';position:absolute;left:12px;top:0;bottom:0;width:2px;background:var(--d4)}
.steps li:first-child::before{top:14px}.steps li:last-child::before{bottom:calc(100% - 14px)}
.steps li.done::before{background:var(--c)}
.steps .dot{position:relative;z-index:1;width:26px;height:26px;border-radius:50%;display:flex;align-items:center;justify-content:center;font:600 12px var(--font-mono);background:var(--bg-raised);border:2px solid var(--d4);color:var(--text-muted)}
.steps li.done .dot{background:var(--c);border-color:var(--c);color:#14101a}
.steps li.cur .dot{box-shadow:0 0 0 3px rgba(255,255,255,.08)}
.steps li.done .tx{color:var(--text-primary)}.steps li .tx{color:var(--text-muted);padding-top:3px}
.steps li.cur .tx{font-weight:600}
.facts{display:grid;grid-template-columns:132px 1fr;gap:8px 12px;font-size:15px}
.facts dt{color:var(--text-muted)}.facts dd{margin:0}
.master{border:1px solid #5a4313;background:rgba(194,130,10,.08);border-radius:6px;padding:12px 14px}
.master .mh{display:flex;align-items:center;gap:8px;color:#f0c36a;font-weight:600;font-size:14px;margin-bottom:6px}
.master .mh{flex-wrap:wrap}.master .mh .who{flex-basis:100%;font-weight:500;color:#cfae6c;font-size:13px;margin-left:24px}
.inline{grid-column:1/-1;border:1px solid var(--accent-primary);border-radius:6px;background:var(--bg-raised);padding:18px;display:grid;grid-template-columns:1.2fr 1fr;gap:28px}
/* modal */
.mod{background:var(--bg-raised);border:1px solid var(--d4);border-radius:8px;box-shadow:0 20px 50px rgba(0,0,0,.6);width:640px}
.phone .mod,.mod.full{width:100%;border-radius:0;border:none;box-shadow:none}
.mh2{display:flex;align-items:center;padding:16px 20px;border-bottom:1px solid var(--border-default)}.mh2 h3{margin:0;font:600 22px var(--font-display);flex:1}
.mb{padding:16px 20px;display:flex;flex-direction:column;gap:14px}
.mf{display:flex;justify-content:flex-end;gap:8px;padding:12px 20px;border-top:1px solid var(--border-default);flex-wrap:wrap}
.lbl{font-size:15px;font-weight:600;margin-bottom:2px}.hint{font-size:14px;color:var(--text-muted);margin-bottom:6px}
.inp{min-height:36px;border:1px solid var(--d4);border-radius:4px;background:var(--bg-surface);padding:6px 10px;display:flex;align-items:center;gap:8px;font-size:15px}
.inp.ph{color:var(--text-muted)}.inp.ta{align-items:flex-start;min-height:72px}.inp.focus{border-color:var(--accent-primary)}
.tiles{display:flex;gap:8px;flex-wrap:wrap}
.tile{border:1px solid var(--border-default);border-radius:6px;padding:8px 12px;display:flex;align-items:center;gap:10px;min-width:150px;background:var(--bg-surface)}
.tile.on{border-color:var(--accent-primary);background:rgba(234,51,51,.08)}.tile.dash{border-style:dashed}
.tile .dot2{width:14px;height:14px;border-radius:50%}
.tile .n{font-size:15px;font-weight:600;line-height:1.2}.tile .d{font-size:13px;color:var(--text-muted)}
.two{display:grid;grid-template-columns:1fr 1fr;gap:14px}.phone .two{grid-template-columns:1fr}
.acc{border:1px solid var(--border-default);border-radius:6px;overflow:hidden}
.acc+.acc{margin-top:-6px}
.ah{display:flex;align-items:center;gap:10px;padding:11px 14px;background:var(--bg-surface)}
.ah .t{font-weight:600;font-size:15px}.ah .sum{color:var(--text-muted);font-size:14px;flex:1;min-width:0;text-align:right;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.ah{justify-content:flex-start}
.ah.mst{background:rgba(194,130,10,.07)}
.ab{padding:12px 14px 14px;display:flex;flex-direction:column;gap:12px;border-top:1px solid var(--border-default)}
.seg{display:inline-flex;border:1px solid var(--d4);border-radius:4px;overflow:hidden}.seg div{padding:5px 10px;font-size:14px;color:var(--text-muted)}.seg .a{background:var(--d5);color:var(--text-primary);font-weight:600}
.stepin{display:grid;grid-template-columns:26px 1fr;gap:8px;align-items:center}
.stepin .no{font:600 12px var(--font-mono);color:var(--text-muted);text-align:center}
.chk{display:flex;gap:10px;align-items:flex-start}.box{width:18px;height:18px;border:1px solid var(--d4);border-radius:4px;flex:none;margin-top:3px;background:var(--bg-surface)}
.tabs{display:flex;gap:4px;border-bottom:1px solid var(--border-default);padding:0 20px;overflow-x:auto}
.tabs div{padding:10px 12px;font-size:15px;color:var(--text-muted);border-bottom:2px solid transparent;white-space:nowrap;display:flex;gap:6px;align-items:center}
.tabs .a{color:var(--text-primary);border-color:var(--accent-primary);font-weight:600}
.radio{display:flex;flex-direction:column;gap:6px}
.ro{display:flex;gap:10px;align-items:flex-start;border:1px solid var(--border-default);border-radius:6px;padding:9px 12px;background:var(--bg-surface)}
.ro.on{border-color:var(--accent-primary);background:rgba(234,51,51,.06)}
.rd{width:18px;height:18px;border-radius:50%;border:1px solid var(--d4);flex:none;margin-top:2px;background:var(--bg-base)}
.ro.on .rd{border:5px solid var(--accent-primary)}
.ro .n{font-size:15px;font-weight:600;line-height:1.3}.ro .d{font-size:14px;color:var(--text-muted);line-height:1.35}
.rule-h{font:600 18px var(--font-display);margin:4px 0 0}
.irow{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.irow .inp{flex:1 1 140px}
.empty{border:1px dashed var(--d4);border-radius:6px;padding:36px 18px;text-align:center;color:var(--text-muted)}
.loader{display:flex;justify-content:center;padding:48px 0}.spin{width:28px;height:28px;border-radius:50%;border:3px solid var(--d5);border-top-color:var(--accent-primary)}
.err{border:1px solid #5b2020;background:rgba(220,38,38,.08);border-radius:6px;padding:12px 14px;color:#fca5a5;font-size:15px;display:flex;gap:10px;align-items:center}
.toast{position:absolute;left:50%;bottom:18px;transform:translateX(-50%);background:var(--bg-raised);border:1px solid var(--d4);border-radius:6px;padding:10px 14px;font-size:15px;box-shadow:0 10px 28px rgba(0,0,0,.5);white-space:nowrap;display:flex;gap:14px;align-items:center}
.viewas{background:rgba(143,118,214,.14);border-bottom:1px solid rgba(143,118,214,.4);color:#cfc2f5;font-size:14px;padding:8px 16px;display:flex;gap:10px;align-items:center}
.sheetd{position:absolute;left:0;right:0;bottom:0;top:48px;background:var(--bg-raised);border-top:1px solid var(--d4);border-radius:8px 8px 0 0;display:flex;flex-direction:column}
.grab{width:40px;height:4px;border-radius:2px;background:var(--d4);margin:8px auto 0}
.note{font-size:14px;color:var(--text-muted);border-left:2px solid var(--d4);padding-left:10px}
.notes{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;max-width:1240px;margin-top:24px}
.notes .card{background:var(--bg-surface);border:1px solid var(--border-default);border-radius:6px;padding:14px 16px}
.notes h4{margin:0 0 6px;font:600 18px var(--font-display)}.notes p{margin:0;color:var(--text-muted);font-size:15px}
.mark{outline:2px dashed var(--state-warning);outline-offset:3px;border-radius:4px}
.pin{display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;border-radius:50%;background:var(--state-warning);color:#1a1205;font:700 12px var(--font-sans)}
`;

// Phosphor-like icons (256 viewbox, stroke).
const P = {
  plus: 'M40 128h176M128 40v176', minus: 'M40 128h176',
  caretDown: 'M208 96l-80 80-80-80', caretRight: 'M96 48l80 80-80 80', caretUp: 'M48 160l80-80 80 80',
  dots: 'M128 64v.1M128 128v.1M128 192v.1', x: 'M200 56L56 200M200 200L56 56',
  check: 'M40 144l56 56L224 72', lock: 'M48 96h160v120H48zM88 96V64a40 40 0 0 1 80 0v32',
  eyeSlash: 'M48 40l160 176M154 155a40 40 0 0 1-53-53M74 70C34 92 16 128 16 128s40 80 112 80a118 118 0 0 0 55-13M208 176c25-22 32-48 32-48s-40-80-112-80c-6 0-12 0-18 1',
  file: 'M200 224H56a8 8 0 0 1-8-8V40a8 8 0 0 1 8-8h96l56 56v128a8 8 0 0 1-8 8ZM152 32v56h56M96 136h64M96 168h64',
  hist: 'M128 80v48l40 24M72 104H32V64M67 189a88 88 0 1 0-1-123L32 104',
  pencil: 'M92 216H48v-44L168 52l44 44ZM136 84l44 44',
  archive: 'M32 56h192v40H32zM48 96v104h160V96M104 136h48',
  trash: 'M216 56H40M104 104v64M152 104v64M200 56v152H56V56M168 56V40a16 16 0 0 0-16-16h-48a16 16 0 0 0-16 16v16',
  sliders: 'M64 168V40M64 216v-16M192 104V40M192 216v-80M128 72V40M128 216V104M40 184h48M168 120h48M104 88h48',
  toolbox: 'M24 96h208v112H24zM88 96V64a16 16 0 0 1 16-16h48a16 16 0 0 1 16 16v32M24 144h208M104 144v24h48v-24',
  info: 'M128 224a96 96 0 1 0 0-192 96 96 0 0 0 0 192ZM120 120h8v56h8M126 84v.1',
  sidebar: 'M32 48h192v160H32zM160 48v160',
  clock: 'M128 224a96 96 0 1 0 0-192 96 96 0 0 0 0 192ZM128 72v56h56',
  burger: 'M40 64h176M40 128h176M40 192h176', back: 'M216 128H40M112 56l-72 72 72 72',
  search: 'M112 184a72 72 0 1 0 0-144 72 72 0 0 0 0 144ZM163 163l53 53',
  warn: 'M128 104v40M128 176v.1M114 40 22 200a16 16 0 0 0 14 24h184a16 16 0 0 0 14-24L142 40a16 16 0 0 0-28 0Z',
  stack: 'M32 176l96 56 96-56M32 128l96 56 96-56M128 24 32 80l96 56 96-56Z',
  eye: 'M128 56C48 56 16 128 16 128s32 72 112 72 112-72 112-72-32-72-112-72ZM128 168a40 40 0 1 0 0-80 40 40 0 0 0 0 80Z',
  retry: 'M176 104h48V56M190 190a88 88 0 1 1 2-126l32 40',
  grip: 'M96 64v.1M160 64v.1M96 128v.1M160 128v.1M96 192v.1M160 192v.1',
  bold: 'M72 120h68a36 36 0 0 0 0-72H72v160h80a40 40 0 0 0 0-80',
  italic: 'M152 56 104 200M72 200h64M120 56h64',
  list: 'M88 64h128M88 128h128M88 192h128M44 64v.1M44 128v.1M44 192v.1',
};
const I = (n, cls = '') => `<svg class="i ${cls}" viewBox="0 0 256 256" fill="none" stroke="currentColor" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"><path d="${P[n]}"/></svg>`;

// A clock face: fills = array of colours for filled segments (in order).
function face(size, segs, fills, badge) {
  const r = size / 2 - 2, c = size / 2;
  let paths = '';
  for (let i = 0; i < segs; i++) {
    const a0 = (-90 + (i * 360) / segs) * Math.PI / 180, a1 = (-90 + ((i + 1) * 360) / segs) * Math.PI / 180;
    const x0 = c + r * Math.cos(a0), y0 = c + r * Math.sin(a0), x1 = c + r * Math.cos(a1), y1 = c + r * Math.sin(a1);
    const large = 360 / segs > 180 ? 1 : 0;
    const fill = fills[i] || 'var(--bg-base)';
    paths += `<path d="M${c} ${c}L${x0.toFixed(2)} ${y0.toFixed(2)}A${r} ${r} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}Z" fill="${fill}" stroke="#3a3042" stroke-width="2"/>`;
  }
  const b = badge ? `<span class="fbadge">${I(badge, 'xs')}</span>` : '';
  return `<span class="face" style="width:${size}px;height:${size}px"><svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${paths}</svg>${b}</span>`;
}

// Demo clocks (Italian).
const S = PAL.green, K = PAL.red;
const CL = {
  fuga: { n: 'Fuga', segs: 6, col: PAL.green, fills: [S, S, PAL.green], cond: "Raggiungere il taxi all'angolo" },
  acc: { n: 'Accerchiati', segs: 6, col: PAL.red, fills: [PAL.red, PAL.red, PAL.red, PAL.red], cond: 'I segugi della Corte bloccano il vicolo' },
  reg: { n: 'Recuperare il Registro', segs: 8, col: PAL.blue, fills: [S, S, S], decisive: 'Il libro è nostro', doc: 'Il Registro dei Debiti' },
  coll: {
    n: 'Il piano della Collezionista', segs: 6, col: PAL.violet, fills: [K, K, S, K], decisive: 'Ogni debito scade',
    steps: ['Un favore riscosso', 'Il primo debitore cede', 'Le porte di Shinjuku si aprono', 'Kenji le deve la vita', 'La Corte tace', 'Ogni debito scade'],
    desc: true, cons: 'Tutta la città le deve qualcosa: ogni PNG incontrato da qui in avanti ha un debito con lei, e la Corte non può più ignorarla.',
  },
  alba: {
    n: "L'alba si avvicina", segs: 6, col: PAL.gold, fills: [PAL.gold, PAL.gold],
    steps: ['Il cielo ingrigisce su Odaiba', 'Partono i primi treni', 'I pendolari riempiono le strade', 'Cominciano a cantare gli uccelli', 'I tetti si illuminano', 'Alba'],
  },
  sosp: { n: 'I sospetti della Corte', segs: 4, col: PAL.champagne, fills: [PAL.champagne], ex: 'Ogni volta che la coterie usa la Disciplina in pubblico, la Corte ne prende nota. Al quarto segno, convoca il Principe.', labels: ['Fazione'] },
  vuoto: { n: 'Turno di guardia', segs: 4, col: PAL.silver, fills: [] },
};

const top = (phone) => phone
  ? `<div class="top"><div class="l"><span class="ai">${I('burger')}</span><span class="ai">${I('back')}</span></div><div class="app">Ex Libris</div><div class="r"><span class="ai">${I('search')}</span><span class="avatar">AP</span></div></div>`
  : `<div class="top"><div class="l"><span class="ai">${I('burger')}</span><span class="ai">${I('back')}</span></div><div class="app">Ex Libris</div><div class="r"><span class="btn sm">${I('search', 's')} Cerca <span class="kbd">Ctrl K</span></span><span class="avatar">AP</span></div></div>`;

const KINDS = `<div class="legend"><span>Tipi di segno:</span><span><span class="sw" style="background:${PAL.green}"></span>Successo (Tutti)</span><span><span class="sw" style="background:${PAL.red}"></span>Shock (Master)</span></div>`;

// The new card.
function card(c, o = {}) {
  const filled = c.fills.length;
  const size = o.size || 84;
  let line = '';
  if (c.steps && c.steps.length) {
    line = filled > 0
      ? `<div class="step" style="--c:${c.col}"><span class="k">Tappa ${filled}:</span> ${c.steps[filled - 1]}</div>`
      : `<div class="step next"><span class="k">Prossima tappa:</span> ${c.steps[0]}</div>`;
  } else if (c.ex) {
    line = `<div class="ex">${c.ex}</div>`;
  }
  const state = o.state ? ` <span class="badge ${o.state === 'Chiuso' ? 'green' : 'light'}">${o.state}</span>` : '';
  const labels = (c.labels || []).map((l) => `<span class="badge light" style="color:${PAL.champagne}">${l}</span>`).join('');
  const dec = c.decisive && o.group ? `<span class="badge">Decisivo: ${c.decisive}</span>` : '';
  const ctl = o.noCtl ? `<div class="ctl"><span class="muted xs">${o.ctlNote || ''}</span><span class="btn sm subtle more">${I('sidebar', 's')} Dettagli</span></div>`
    : `<div class="ctl">${o.noMinus ? '' : `<span class="ai box sm">${I('minus', 's')}</span>`}<span class="ai box sm">${I('plus', 's')}</span>${o.noKinds ? '' : `<span class="ai sm">${I('caretDown', 'xs')}</span>`}<span class="btn sm subtle more">${I('sidebar', 's')} Dettagli</span></div>`;
  return `<div class="cc ${o.cls || ''}">${o.noMenu ? '' : `<span class="ai sm menu-ai">${I('dots', 's')}</span>`}${face(size, c.segs, c.fills, o.badge)}<div class="info"><div class="nm">${c.n}</div><div class="meta"><span class="n">${filled}/${c.segs}</span>${state}${labels}${dec}</div>${line}</div>${ctl}</div>`;
}

const MODE = {
  race: ['Gara', 'Vince il primo clock che si chiude; il Master conferma il risultato.'],
  turn: ['Svolta', 'Quando si chiude un clock decisivo, la scena gira e gli altri non avvengono.'],
  sequence: ['Sequenza', 'Si segna un clock alla volta: il successivo si sblocca quando si chiude quello prima.'],
  free: ['Libero', 'I clock stanno insieme ma vanno ognuno per conto suo.'],
};
const band = (name, mode, cards, extra = '') => `<section class="band"><div class="bh"><h3>${name}</h3><span class="badge">${MODE[mode][0]}</span>${extra}<span class="ai sm">${I('dots', 's')}</span><div class="rule">${MODE[mode][1]}</div></div><div class="grid">${cards}</div></section>`;

const heading = (phone, master = true) => `<div class="crumb">La Porta Rossa ›</div><div class="ph"><div><h1>Clock</h1><div class="desc">I clock della Stanza: quelli in scena, quelli sullo sfondo e quelli già chiusi.</div></div><div class="acts">${master ? `<span class="btn primary">${I('plus', 's')} Nuovo clock</span><span class="btn">Nuovo gruppo</span><span class="btn">${I('sliders', 's')} Regole</span>` : `<span class="btn primary">${I('plus', 's')} Proponi un clock</span><span class="btn">${I('sliders', 's')} Regole</span>`}</div></div>${KINDS}`;

const proposals = (master = true) => `<section class="region"><div class="rh"><h2>${master ? 'Da approvare' : 'Le tue proposte'}</h2><span class="badge count">1</span></div><div class="prop"><div class="prow">${face(40, 4, [])}<div class="t"><b>Il Registro brucia</b><div class="muted xs">da Marco · 4 segmenti · «Se la Collezionista lo trova, lo distrugge.»</div></div>${master ? `<span class="btn sm subtle">Rifiuta</span><span class="btn sm">Apri e modifica</span><span class="btn sm light">Apri il clock</span>` : `<span class="badge violet">In attesa del Master</span>`}</div></div></section>`;

const folded = (openArchived = false) => `<section class="region"><div class="rh"><h2>Conclusi</h2></div><div class="fold"><div class="frow">${I('caretRight', 's')}<span class="sb">Chiusi e non avvenuti</span><span class="badge count">2</span><span class="hint">Riaprili da qui o archiviali</span></div>${openArchived ? `<div class="frow open">${I('caretDown', 's')}<span class="sb">Archiviati</span><span class="badge count">3</span></div><div class="mini"><div class="m">${face(28, 4, [PAL.red, PAL.red, PAL.red, PAL.red], 'check')}Il debito di Kenji</div><div class="m">${face(28, 6, [PAL.green, PAL.green])}La festa al Club Elysium</div><div class="m">${face(28, 8, [PAL.blue, PAL.blue, PAL.blue, PAL.blue, PAL.blue, PAL.blue, PAL.blue, PAL.blue], 'check')}Trovare il rifugio</div></div>` : `<div class="frow">${I('caretRight', 's')}<span class="sb">Archiviati</span><span class="badge count">3</span><span class="hint">Fuori dal gioco, conservati</span></div>`}</div></section>`;

function pageBody(phone, master = true, opts = {}) {
  const g1 = band('Fuori dalla Porta Rossa', 'race', card(CL.fuga, { group: 1 }) + card(CL.acc, { group: 1 }));
  const g2 = band('La notte del Registro', 'turn', card(CL.reg, { group: 1 }) + card(CL.coll, { group: 1, cls: opts.sel ? 'sel' : '' }));
  const free = `<section class="region"><div class="rh"><h2>Fuori dai gruppi</h2><span class="badge count">3</span></div><div class="grid" style="margin-top:0">${card(CL.alba, { cls: opts.glow ? 'glow' : '' })}${card(CL.sosp)}${card(CL.vuoto, master ? {} : { noMinus: true })}</div></section>`;
  const groups = `<section class="region"><div class="rh"><h2>Gruppi</h2><span class="badge count">2</span></div>${g1}${g2}</section>`;
  return `<div class="page">${heading(phone, master)}${proposals(master)}${groups}${free}${folded(opts.openArchived)}</div>`;
}

function details(c, o = {}) {
  const filled = c.fills.length;
  const steps = c.steps ? `<section class="sec"><h3>Tappe <span class="badge count">${filled} di ${c.steps.length}</span></h3><ol class="steps" style="--c:${c.col}">${c.steps.map((s, i) => `<li class="${i < filled ? 'done' : ''} ${i === filled - 1 ? 'cur' : ''}"><span class="dot">${i < filled ? '✓' : i + 1}</span><span class="tx">${s}</span>${i === filled - 1 ? '<span class="badge light">A che punto è</span>' : ''}</li>`).join('')}</ol></section>` : '';
  const desc = c.desc ? `<section class="sec"><h3>Descrizione</h3><div class="md"><p>La Collezionista vuole il <b>Registro</b> prima dell'alba. Ogni segno è un debitore che lei richiama: un favore riscosso, una porta che si apre per lei.</p><p>Se qualcuno la vede a <span class="men">#Shinjuku</span>, il clock sale di uno. <i>Shock</i> segna i colpi che la coterie subisce per mano dei suoi debitori.</p></div></section>` : '';
  const cons = o.master && c.cons ? `<section class="master"><div class="mh">${I('eyeSlash', 's')} Cosa succede quando si chiude<span class="who">Solo Master · i Giocatori non la vedono</span></div><div class="md"><p>${c.cons}</p></div></section>` : '';
  const facts = `<dl class="facts">${o.group ? `<dt>Gruppo</dt><dd>La notte del Registro <span class="badge">Svolta</span></dd><dt>Esito se si chiude</dt><dd>${c.decisive}</dd>` : ''}${c.cond ? `<dt>Si chiude quando</dt><dd>${c.cond}</dd>` : ''}<dt>Documento</dt><dd><a href="#">${I('file', 'xs')} La Collezionista</a></dd><dt>Chi lo segna</dt><dd>Regola della Stanza (Solo il Master)</dd><dt>Chi lo vede</dt><dd>Tutta la Stanza</dd></dl>`;
  const foot = o.master
    ? `<span class="btn sm">${I('hist', 's')} Cronologia</span><span class="btn sm">${I('pencil', 's')} Modifica</span><span class="btn sm" style="margin-left:auto">${I('toolbox', 's')} Azioni ${I('caretDown', 'xs')}</span>`
    : `<span class="btn sm">${I('hist', 's')} Cronologia</span>`;
  return `<div class="dh"><div class="tt"><div class="crumb">${o.group ? 'La notte del Registro' : 'Fuori dai gruppi'}</div><h2>${c.n}</h2><div class="irow"><span class="badge light">Aperto</span>${o.group ? `<span class="badge">Decisivo: ${c.decisive}</span>` : ''}</div></div><span class="ai">${I('x')}</span></div>
  <div class="db"><div class="dface">${face(o.phone ? 112 : 140, c.segs, c.fills)}<div class="side"><div class="big"><span>${filled}</span> su ${c.segs}</div><div class="irow">${o.player ? '' : `<span class="ai box">${I('minus', 's')}</span>`}<span class="ai box">${I('plus', 's')}</span><span class="btn sm">Segna con ${I('caretDown', 'xs')}</span></div>${o.player ? '<div class="muted xs">Tu puoi segnare Successo.</div>' : '<div class="muted xs">Clic su uno spicchio: segna fino a lì.</div>'}</div></div>
  ${desc}${steps}${cons}<section class="sec"><h3>Informazioni</h3>${facts}</section></div><div class="df">${foot}</div>`;
}

const html = (title, body) => `<!doctype html><html lang="it"><head><meta charset="utf-8"><title>#452 ${title}</title><style>${CSS}</style></head><body>${body}</body></html>`;
const W = (f, t, b) => fs.writeFileSync(path.join(out, f + '.html'), html(t, b));

// 01 page
W('01-page-desktop', 'Pagina Clock', `<h1 class="sheet">01 · La pagina Clock, Master, desktop</h1><p class="sheet">Cinque aree distinte, in quest'ordine: <b>Da approvare</b> (solo se c'è qualcosa, perché chiede un'azione), <b>Gruppi</b>, <b>Fuori dai gruppi</b>, poi <b>Conclusi</b> con i due elenchi piegati. Ogni gruppo dice in una riga cosa fa la sua modalità. La card è orizzontale e più bassa: quadrante, nome, n/m, la tappa raggiunta (o un estratto della descrizione), e i comandi in una riga sola.</p>
<div class="row"><div><div class="frame desk">${top()}${pageBody(false)}</div></div></div>`);

// 02 details
W('02-details', 'Dettagli del clock', `<h1 class="sheet">02 · Dettagli del clock: dove si leggono</h1><p class="sheet">Tutto ciò che è scritto su un clock si legge senza aprire «Modifica». Due proposte: <b>A, pannello laterale</b> (consigliata) e <b>B, espansione nella griglia</b>. Si apre da «Dettagli» sulla card o cliccando il nome.</p>
<div class="row"><div><div class="frame desk" style="height:1380px">${top()}<div style="opacity:.9">${pageBody(false, true, { sel: true })}</div><div class="overlay" style="top:56px"></div><div class="drawer" style="top:56px">${details(CL.coll, { master: true, group: true })}</div></div><p class="cap"><b>A · Pannello laterale (Drawer a destra, 440px), Master.</b> Quadrante grande con −/+ e «Segna con», così si segna anche da qui. Descrizione in Markdown, tappe in ordine con quelle raggiunte piene nel colore del clock e «A che punto è» sull'ultima, conseguenza in un riquadro giallo «Solo Master · i Giocatori non la vedono», poi le informazioni. Il pannello si aggiorna dal vivo come la card. La pagina resta dietro, ferma: chiudendo si torna dov'eri.</p></div></div>
<div class="row" style="margin-top:32px"><div><div class="drawer static" style="width:440px">${details(CL.coll, { master: false, player: true, group: true })}</div><p class="cap"><b>A · Lo stesso pannello visto da un Giocatore.</b> Niente conseguenza (l'API non la manda), niente Modifica né Azioni; −  manca perché la Stanza non permette ai Giocatori di svuotare. Uguale in «Vedi come Giocatore».</p></div>
<div><div class="frame" style="width:760px">${`<div class="page" style="padding:20px"><div class="grid" style="grid-template-columns:repeat(2,1fr);margin:0">${card(CL.reg, { group: 1 })}${card(CL.coll, { group: 1, cls: 'sel' })}<div class="inline"><div style="display:flex;flex-direction:column;gap:16px"><section class="sec"><h3>Descrizione</h3><div class="md"><p>La Collezionista vuole il <b>Registro</b> prima dell'alba. Ogni segno è un debitore che lei richiama…</p></div></section><section class="sec"><h3>Tappe <span class="badge count">4 di 6</span></h3><ol class="steps" style="--c:${PAL.violet}">${CL.coll.steps.map((s, i) => `<li class="${i < 4 ? 'done' : ''} ${i === 3 ? 'cur' : ''}"><span class="dot">${i < 4 ? '✓' : i + 1}</span><span class="tx">${s}</span><span></span></li>`).join('')}</ol></section></div><div style="display:flex;flex-direction:column;gap:16px"><section class="master"><div class="mh">${I('eyeSlash', 's')} Cosa succede quando si chiude</div><div class="md"><p>${CL.coll.cons}</p></div></section><dl class="facts"><dt>Esito</dt><dd>Ogni debito scade</dd><dt>Documento</dt><dd><a href="#">La Collezionista</a></dd></dl><div class="irow"><span class="btn sm">Cronologia</span><span class="btn sm">Modifica</span><span class="btn sm subtle" style="margin-left:auto">Chiudi ${I('caretUp', 'xs')}</span></div></div></div>${card(CL.fuga, { group: 1 })}${card(CL.acc, { group: 1 })}</div></div>`}</div><p class="cap"><b>B · Espansione nella griglia.</b> La riga sotto la card scelta si apre a tutta larghezza. Pro: nessun livello sopra la pagina. Contro: sposta in basso le card che seguono mentre si segna, su telefono diventa una card lunghissima, e dentro un gruppo stretto le due colonne non ci stanno. Per questo consiglio A.</p></div></div>`);

// 03 cards
const cell = (c, o, capt) => `<div><div style="width:320px">${card(c, o)}</div><p class="cap">${capt}</p></div>`;
W('03-card-states', 'Card: stati', `<h1 class="sheet">03 · La card, stato per stato</h1><p class="sheet">Sotto il nome compare una riga sola di contenuto: la tappa raggiunta se il clock ha tappe, altrimenti l'inizio della descrizione (2 righe, testo semplice), altrimenti niente. Etichette e «Decisivo» stanno sulla riga di n/m. Condizione di chiusura e Documento passano nei dettagli.</p>
<div class="row">
${cell(CL.alba, {}, '<b>Con tappe.</b> «Tappa 2:» e il testo, con un filo nel colore del clock.')}
${cell({ ...CL.alba, fills: [] }, {}, '<b>Tappe, nessuna ancora raggiunta.</b> Filo tratteggiato e «Prossima tappa:».')}
${cell(CL.sosp, {}, '<b>Solo descrizione.</b> Due righe, testo senza segni Markdown; il resto nei dettagli.')}
${cell(CL.vuoto, {}, '<b>Niente da leggere</b> (AC6). Nessuna riga vuota né titolo.')}
${cell({ ...CL.reg, n: 'Convincere il Siniscalco a riaprire il caso del sangue rubato al porto di Yokohama', steps: ['Il Siniscalco accetta di ascoltare la coterie durante il ricevimento al piano di sopra, lontano dalla Corte'], fills: [PAL.blue] }, { group: 1 }, '<b>Testi lunghi.</b> Nome e tappa si fermano a 2 righe; il testo intero è nei dettagli.')}
${cell({ ...CL.fuga, fills: Array(6).fill(PAL.green) }, { state: 'Chiuso', badge: 'check', noKinds: true }, '<b>Chiuso.</b> Resta − se si può riaprire; + e «Segna con» spariscono.')}
${cell({ ...CL.acc }, { state: 'Bloccato', badge: 'lock', noCtl: true, ctlNote: 'Si sblocca quando si chiude «Fuga»' }, '<b>Bloccato in una Sequenza.</b> Al posto dei comandi, il perché.')}
${cell(CL.vuoto, { noMinus: true, noMenu: true, noKinds: true }, '<b>Giocatore</b> in una Stanza dove non si svuota: solo +, niente ⋮ se non c\'è nulla da fare oltre la Cronologia (che resta nei dettagli).')}
</div>
<h1 class="sheet" style="margin-top:36px;font-size:22px">La tappa si aggiorna dal vivo (AC3)</h1>
<div class="row"><div><div style="width:320px">${card(CL.alba)}</div><p class="cap">Prima: 2/6, «Partono i primi treni».</p></div>
<div><div class="frame" style="width:420px;height:250px;padding:16px"><div style="width:320px">${card({ ...CL.alba, fills: [PAL.gold, PAL.gold, PAL.gold] }, { cls: 'glow' })}</div><div class="toast" style="bottom:10px">+1 su «L'alba si avvicina» <a href="#">Annulla</a></div></div><p class="cap">Dopo un segno, anche da un'altra finestra: lo spicchio nuovo brilla per 300 ms come oggi, e la riga della tappa ha lo stesso breve lampo (nessuno con movimento ridotto). Il pannello dei dettagli, se aperto, sposta «A che punto è».</p></div>
<div><div style="width:300px;padding:12px;border:1px dashed var(--d4);border-radius:6px"><div class="muted xs" style="margin-bottom:8px">Blocco Clock in una Sezione (AC13)</div>${card(CL.alba, { size: 64, cls: 'sm2' })}</div><p class="cap">La stessa card a taglia <b>sm</b> (quadrante 64 px) nel blocco di una Sezione; «Dettagli» apre lo stesso pannello.</p></div></div>`);

// 04 dialog
const acc = (t, s, open, body, mst) => `<div class="acc"><div class="ah ${mst ? 'mst' : ''}">${I(open ? 'caretDown' : 'caretRight', 's')}<span class="t">${t}</span>${mst ? '<span class="badge yellow">Solo Master</span>' : ''}<span class="sum">${open ? '' : s}</span></div>${open ? `<div class="ab">${body}</div>` : ''}</div>`;
const field = (l, h, v, cls = '') => `<div><div class="lbl">${l}</div>${h ? `<div class="hint">${h}</div>` : ''}<div class="inp ${cls}">${v}</div></div>`;
const essentials = (name, segs, tpl) => `<div><div class="lbl">Parti da un modello</div><div class="tiles">${[['Progresso', '6 · verde', PAL.green], ['Pericolo', '4 · rosso', PAL.red], ['Conto alla rovescia', '6 · tappe', PAL.gold], ['Progetto', '8 · blu', PAL.blue], ['Fazione', '6 · solo Master', PAL.violet], ['Vuoto', '4', 'var(--d4)']].map(([n, d, col]) => `<div class="tile ${tpl === n ? 'on' : ''} ${n === 'Vuoto' ? 'dash' : ''}"><span class="dot2" style="background:${col}"></span><div><div class="n">${n}</div><div class="d">${d}</div></div></div>`).join('')}</div></div>
<div class="two">${field('Nome', "Intitolalo all'ostacolo o all'evento, non al metodo.", name || '', name ? 'focus' : 'ph')}<div><div class="lbl">Calibro (segmenti)</div><div class="hint">Da 2 a 16, anche dispari.</div><div class="irow"><div class="inp" style="width:80px;flex:none">${segs}</div>${[4, 6, 8, 12].map((n) => `<span class="btn sm ${n === segs ? 'light' : ''}">${n}</span>`).join('')}</div></div></div>`;
const tableBody = (filled) => `${field('Descrizione', 'Markdown: si legge nei dettagli del clock, Giocatori compresi.', filled ? "La Collezionista vuole il **Registro** prima dell'alba. Ogni segno è un debitore che lei richiama…" : '', filled ? 'ta' : 'ta ph')}
<div><div class="lbl">Tappe</div><div class="hint">Una per segmento, facoltative: il tavolo vede a che punto è il clock.</div>${(filled ? CL.coll.steps : ['', '', '']).map((s, i) => `<div class="stepin" style="margin-top:6px"><span class="no">${i + 1}</span><div class="inp ${s ? '' : 'ph'}">${s || (i === 0 ? 'Es. Il cielo ingrigisce' : '')}</div></div>`).join('')}${filled ? '' : '<div class="muted xs" style="margin-top:6px">… fino a 6, una per segmento</div>'}</div>
${field('Condizione di chiusura', "Visibile a tutti; l'app non la verifica.", filled ? '' : '', 'ph')}
${field('Documento collegato', '', filled ? 'La Collezionista' : 'Nessuno', filled ? '' : 'ph')}`;
const consBody = (filled) => field('Cosa succede quando si chiude', 'I Giocatori non la vedono mai, nemmeno nei dettagli.', filled ? CL.coll.cons : '', filled ? 'ta' : 'ta ph');
const lookBody = `<div><div class="lbl">Colore</div><div class="irow">${Object.values(PAL).map((c, i) => `<span style="width:24px;height:24px;border-radius:4px;background:${c};${i === 3 ? 'outline:2px solid #fff;outline-offset:2px' : ''}"></span>`).join('')}</div></div>${field('Etichette', 'Scrivi un nome nuovo per crearla: la Stanza la ricorda per i prossimi clock.', 'Scegli o crea…', 'ph')}`;
const whoBody = `<div class="two">${field('Chi lo vede', '', `${I('eye', 's')} Tutta la Stanza`)}${field('Chi lo segna', '', 'Regola della Stanza (Solo il Master)')}</div><div class="chk"><span class="box"></span><div><div class="sb sm">Solo avanti</div><div class="muted xs">I segni di questo clock non si svuotano.</div></div></div>`;
const dialog = (mode, phone) => {
  const edit = mode === 'edit';
  const open1 = mode === 'open1' || edit;
  const head = `<div class="mh2"><h3>${edit ? 'Modifica clock' : 'Nuovo clock'}</h3><span class="ai">${I('x')}</span></div>`;
  const tpl = edit ? '' : essentials(mode === 'create' ? '' : 'Il piano della Collezionista', 6, mode === 'create' ? 'Progresso' : 'Fazione');
  const ess = edit ? `<div class="two">${field('Nome', '', 'Il piano della Collezionista')}<div><div class="lbl">Calibro (segmenti)</div><div class="irow"><div class="inp" style="width:80px;flex:none">6</div>${[4, 6, 8, 12].map((n) => `<span class="btn sm ${n === 6 ? 'light' : ''}">${n}</span>`).join('')}</div></div></div>` : tpl;
  const secs = `<div>${acc('Cosa legge il tavolo', edit ? '' : open1 ? '' : 'Nessuna descrizione · nessuna tappa', open1, tableBody(edit))}${acc('Cosa succede quando si chiude', edit ? '' : 'Vuoto', edit, consBody(edit), true)}${acc('Colore ed etichette', mode === 'create' ? 'Verde · nessuna etichetta' : 'Viola · nessuna etichetta', false, lookBody)}${acc('Chi lo vede e chi lo segna', 'Tutta la Stanza · regola della Stanza', false, whoBody)}</div>`;
  const foot = `<div class="mf">${edit ? '' : '<span class="btn subtle" style="margin-right:auto">Salva come modello</span>'}<span class="btn subtle">Annulla</span><span class="btn primary">${edit ? 'Salva' : 'Crea il clock'}</span></div>`;
  return `<div class="mod ${phone ? 'full' : ''}">${head}<div class="mb">${ess}${secs}</div>${foot}</div>`;
};
W('04-clock-dialog', 'Dialogo del clock', `<h1 class="sheet">04 · Nuovo clock e Modifica</h1><p class="sheet">In cima solo l'essenziale: modello, nome, calibro. Il resto è in quattro sezioni pieghevoli; chiuse, dicono a destra cosa contengono, così niente è nascosto senza saperlo. Nessun campo è stato tolto: sono gli stessi di oggi, riordinati.</p>
<div class="row"><div>${dialog('create')}<p class="cap"><b>Nuovo clock, all'apertura</b> (AC8). Le sezioni sono chiuse; un modello le riempie e i riassunti cambiano («Viola · Fazione»). «Salva come modello» resta in basso a sinistra.</p></div>
<div>${dialog('open1')}<p class="cap"><b>Nuovo clock, «Cosa legge il tavolo» aperta.</b> Descrizione, tappe numerate (tante quanti i segmenti, sempre visibili qui invece del link «Aggiungi le tappe»), condizione di chiusura e Documento: tutto ciò che il tavolo leggerà nei dettagli.</p></div></div>
<div class="row" style="margin-top:32px"><div>${dialog('edit')}<p class="cap"><b>Modifica</b> (AC9): si aprono le sezioni che hanno un valore (qui le prime due); le altre restano chiuse col loro riassunto. «Cosa succede quando si chiude» ha il fondo giallo e «Solo Master», come il riquadro nei dettagli; un Giocatore che propone non vede questa sezione.</p></div>
<div><div class="mod" style="width:460px"><div class="mh2"><h3>Nuovo clock</h3></div><div class="mb">${acc('Colore ed etichette', '', true, lookBody)}${acc('Chi lo vede e chi lo segna', '', true, whoBody + `<div class="note">Con «Selettiva» compare qui sotto «Chi altro lo vede», come oggi.</div>`)}</div></div><p class="cap"><b>Le altre due sezioni aperte.</b> «Solo avanti» compare solo se la Stanza permette di svuotare, come oggi.</p></div></div>`);

// 05 rules
const ro = (n, d, on) => `<div class="ro ${on ? 'on' : ''}"><span class="rd"></span><div><div class="n">${n}</div><div class="d">${d}</div></div></div>`;
const rulesTab = `<div><div class="lbl">Parti da una preimpostazione</div><div class="hint">Riempie le tre regole qui sotto; etichette, tipi di segno e modelli restano come sono.</div><div class="radio" style="flex-direction:row;flex-wrap:wrap">${[['Semplice', 'Il Master apre e segna i clock; i Giocatori li guardano.', 1], ['Tutto il tavolo', 'Chiunque apre un clock e segna quelli che vede.', 0], ['Senza ritorno', 'I Giocatori propongono, tutti segnano, e un segno messo resta.', 0]].map(([n, d, on]) => `<div class="ro ${on ? 'on' : ''}" style="flex:1 1 170px"><span class="rd"></span><div><div class="n">${n}</div><div class="d">${d}</div></div></div>`).join('')}</div></div>
<div class="rule-h">Chi apre un clock</div><div class="radio">${ro('Solo il Master', 'I Giocatori vedono i clock ma non ne creano.', 1)}${ro('Tutti', 'Ogni membro crea un clock senza chiedere.')}${ro('I Giocatori propongono, il Master approva', 'Il clock di un Giocatore aspetta in «Da approvare» finché il Master non lo apre.')}</div>
<div class="rule-h">Chi segna</div><div class="radio">${ro('Solo il Master', 'Solo il Master fa avanzare i clock.', 1)}${ro("Il Master e chi l'ha aperto", 'Anche chi ha creato un clock può segnarlo.')}${ro('Tutti quelli che lo vedono', 'Chiunque veda un clock può segnarlo.')}</div><div class="muted xs">Un singolo clock può avere una regola sua, nel suo dialogo.</div>
<div class="rule-h">Svuotare i segni</div><div class="radio">${ro('Si può svuotare', 'Chi segna può anche togliere un segno con −.', 1)}${ro('Non si torna indietro', "I segni non si cancellano mai, nemmeno dal Master; resta solo l'annulla di un clic sbagliato.")}</div>`;
const tabs = (a, phone) => `<div class="tabs">${[['Regole', ''], ['Etichette e segni', '<span class="badge count">2</span>'], ['Modelli', '<span class="badge count">1</span>']].map(([t, b], i) => `<div class="${i === a ? 'a' : ''}">${t}${b}</div>`).join('')}</div>`;
const itemsTab = `<div><div class="rule-h">Etichette</div><div class="hint">Raggruppano i clock a colpo d'occhio: compaiono sulla card. Un clock ne porta fino a 6.</div><div class="irow"><div class="inp" style="flex:1 1 140px">Fazione</div><div class="inp" style="width:130px;flex:none"><span class="sw" style="background:${PAL.champagne}"></span>Champagne</div><span class="ai" style="color:#f87171">${I('trash', 's')}</span></div><span class="btn sm" style="margin-top:8px">${I('plus', 'xs')} Nuova etichetta</span></div>
<div style="border-top:1px solid var(--border-default);padding-top:12px"><div class="rule-h">Tipi di segno</div><div class="hint">Di cosa è fatto un segno in questo gioco: ogni tipo colora lo spicchio che segna e dice chi può usarlo. Fino a 6, facoltativi.</div>${[['Successo', 'Verde', PAL.green, 'Tutti'], ['Shock', 'Rosso', PAL.red, 'Master']].map(([n, c, h, w]) => `<div class="irow" style="margin-top:6px"><div class="inp" style="flex:1 1 140px">${n}</div><div class="inp" style="width:120px;flex:none"><span class="sw" style="background:${h}"></span>${c}</div><div class="inp" style="width:110px;flex:none">${w}</div><span class="ai" style="color:#f87171">${I('trash', 's')}</span></div>`).join('')}<span class="btn sm" style="margin-top:8px">${I('plus', 'xs')} Nuovo tipo di segno</span></div>`;
const tplTab = `<div class="hint">Un modello riempie il dialogo di un nuovo clock. Si salva da «Salva come modello» nel dialogo del clock.</div><div class="fold"><div class="frow">${face(24, 6, [], null)}<span class="sb">Debito di sangue</span><span class="muted xs">6 · viola · 6 tappe</span><span class="ai" style="margin-left:auto;color:#f87171">${I('trash', 's')}</span></div></div>`;
const rules = (a, body, phone) => `<div class="mod ${phone ? 'full' : ''}" style="${phone ? '' : 'width:640px'}"><div class="mh2"><h3>Regole dei clock</h3><span class="ai">${I('x')}</span></div>${tabs(a)}<div class="mb">${body}</div>${a === 0 ? '<div class="mf"><span class="btn subtle">Annulla</span><span class="btn primary">Salva le regole</span></div>' : ''}</div>`;
W('05-rules-dialog', 'Regole', `<h1 class="sheet">05 · Regole dei clock</h1><p class="sheet">Tre schede per tre cose diverse: le <b>Regole</b> (che si salvano insieme), <b>Etichette e segni</b> e <b>Modelli</b> (che si salvano riga per riga, come oggi). Ogni preimpostazione e ogni scelta dice in una frase cosa cambia al tavolo; le scelte sono radio visibili invece di menu a tendina, così si leggono tutte senza aprire nulla.</p>
<div class="row"><div>${rules(0, rulesTab)}<p class="cap"><b>Scheda Regole</b> (AC10). La preimpostazione che corrisponde alle tre scelte resta evidenziata; cambiando una scelta a mano si spegne, come oggi.</p></div><div><div style="display:flex;flex-direction:column;gap:24px">${rules(1, itemsTab)}${rules(2, tplTab)}</div><p class="cap"><b>Etichette e segni; Modelli.</b> Righe come oggi (nome, colore, chi può usarlo, salva al cambio, cestino); la conferma di un'etichetta in uso non cambia.</p></div></div>`);

// 06 phone
const phoneFrame = (inner, h = 812) => `<div class="frame phone" style="height:${h}px">${inner}</div>`;
W('06-phone', 'Telefono', `<h1 class="sheet">06 · Telefono (375 px)</h1><p class="sheet">Nessuno scorrimento laterale (AC11): una card per riga, le azioni dell'intestazione vanno a capo, il pannello dei dettagli diventa un foglio dal basso a quasi tutto schermo, i dialoghi a tutto schermo (come oggi sotto <code>sm</code>).</p>
<div class="row">
<div>${phoneFrame(top(true) + `<div class="page"><div class="crumb">La Porta Rossa ›</div><div class="ph"><div><h1>Clock</h1></div><div class="acts"><span class="btn primary sm">${I('plus', 's')} Nuovo clock</span><span class="btn sm">Nuovo gruppo</span><span class="btn sm">${I('sliders', 's')} Regole</span></div></div>${KINDS}<section class="region"><div class="rh"><h2>Gruppi</h2><span class="badge count">2</span></div><section class="band" style="padding:12px"><div class="bh"><h3>Fuori dalla Porta Rossa</h3><span class="badge">Gara</span><span class="ai sm">${I('dots', 's')}</span><div class="rule">${MODE.race[1]}</div></div><div class="grid">${card(CL.fuga, { size: 72 })}${card(CL.acc, { size: 72 })}</div></section></section></div>`, 1000)}<p class="cap"><b>Pagina.</b> Le card restano orizzontali anche qui: il quadrante a 72 px, il resto accanto.</p></div>
<div>${phoneFrame(top(true) + `<div class="overlay" style="top:0"></div><div class="sheetd"><div class="grab"></div>${details(CL.coll, { master: true, group: true, phone: true })}</div>`, 1000)}<p class="cap"><b>Dettagli</b>: <code>Drawer</code> dal basso, maniglia in cima, si chiude con ✕, trascinando giù o toccando fuori. Il quadrante resta in alto, così si segna e si legge la tappa insieme.</p></div>
<div>${phoneFrame(dialog('create', true), 1000)}<p class="cap"><b>Nuovo clock</b> a tutto schermo; tessere dei modelli su più righe, Nome e Calibro uno sotto l'altro.</p></div>
<div>${phoneFrame(rules(0, rulesTab, true), 1400)}<p class="cap"><b>Regole</b>: le schede scorrono di lato se serve; le preimpostazioni una sotto l'altra.</p></div>
</div>`);

// 07 states
W('07-states', 'Stati', `<h1 class="sheet">07 · Stati</h1><p class="sheet">Vuoto, caricamento ed errore come nel resto dell'app (<code>EmptyState</code>, <code>SectionLoader</code>, <code>Alert</code>); il Giocatore e «Vedi come Giocatore»; un clock senza niente da leggere.</p>
<div class="row">
<div><div class="frame" style="width:600px"><div class="page" style="padding:20px">${heading(false)}<div class="region"><div class="empty">${I('clock', 'l')}<div style="margin:8px 0 12px">Nessun clock, per ora.</div><span class="btn primary sm">${I('plus', 's')} Nuovo clock</span></div></div></div></div><p class="cap"><b>Vuoto.</b> Al Master col bottone; un Giocatore vede la sola frase (o «Proponi un clock» se la Stanza lo permette). Le aree vuote (Gruppi, Da approvare, Conclusi) non compaiono affatto.</p></div>
<div><div class="frame" style="width:600px"><div class="page" style="padding:20px">${heading(false)}<div class="loader"><div class="spin"></div></div></div></div><p class="cap"><b>Caricamento.</b> Intestazione subito, <code>SectionLoader</code> sotto.</p></div>
<div><div class="frame" style="width:600px"><div class="page" style="padding:20px">${heading(false)}<div class="region"><div class="err">${I('warn', 's')} Impossibile caricare i clock.<span class="btn sm" style="margin-left:auto">${I('retry', 's')} Riprova</span></div></div></div></div><p class="cap"><b>Errore.</b></p></div>
<div><div class="frame" style="width:600px"><div class="viewas">${I('eye', 's')} Stai vedendo la Stanza come un Giocatore <span class="btn sm subtle" style="margin-left:auto;color:#cfc2f5">Esci</span></div><div class="drawer static" style="border:none;border-radius:0">${details(CL.coll, { master: false, player: true, group: true })}</div></div><p class="cap"><b>«Vedi come Giocatore»</b> (AC5): il pannello è quello del Giocatore, senza conseguenza né Modifica.</p></div>
<div><div class="drawer static" style="width:440px"><div class="dh"><div class="tt"><div class="crumb">Fuori dai gruppi</div><h2>Turno di guardia</h2><span class="badge light">Aperto</span></div><span class="ai">${I('x')}</span></div><div class="db"><div class="dface">${face(140, 4, [])}<div class="side"><div class="big"><span>0</span> su 4</div><div class="irow"><span class="ai box">${I('plus', 's')}</span></div></div></div><section class="sec"><h3>Informazioni</h3><dl class="facts"><dt>Chi lo segna</dt><dd>Regola della Stanza (Solo il Master)</dd><dt>Chi lo vede</dt><dd>Tutta la Stanza</dd></dl></section><div class="note">Solo al Master: «Aggiungi una descrizione o le tappe da <a href="#">Modifica</a>.»</div></div><div class="df"><span class="btn sm">${I('hist', 's')} Cronologia</span><span class="btn sm">${I('pencil', 's')} Modifica</span></div></div><p class="cap"><b>Clock senza descrizione, tappe né conseguenza</b> (AC6): niente titoli vuoti; restano quadrante e informazioni. Al Master una riga tenue che porta a Modifica.</p></div>
<div><div class="frame" style="width:600px"><div class="page" style="padding:20px">${heading(false)}${folded(true)}</div></div><p class="cap"><b>Archiviati aperto.</b> Una striscia di mini-card (quadrante 28 px e nome); toccandone una si apre il pannello dei dettagli con Ripristina tra le Azioni.</p></div>
</div>`);

// index
const files = [['01-page-desktop', 'La pagina Clock, Master, desktop'], ['02-details', 'Dettagli: A pannello laterale (consigliata), B espansione; Master e Giocatore'], ['03-card-states', 'La card in ogni stato, tappa dal vivo, blocco di una Sezione'], ['04-clock-dialog', 'Nuovo clock e Modifica a sezioni'], ['05-rules-dialog', 'Regole in tre schede, con una frase per scelta'], ['06-phone', 'Telefono: pagina, dettagli, dialoghi'], ['07-states', 'Vuoto, caricamento, errore, Vedi come Giocatore, clock vuoto, Archiviati']];
fs.writeFileSync(path.join(out, 'index.html'), html('Indice', `<h1 class="sheet">#452 Clock: mockup v1</h1><p class="sheet">Token, font e raggi da <code>context/ui-context.md</code>; testi in italiano; dati del Demo («La notte del Registro»).</p><div class="notes">${files.map(([f, d]) => `<a class="card" href="${f}.html" style="text-decoration:none;color:inherit"><h4>${f}</h4><p>${d}</p></a>`).join('')}</div>`));
console.log('ok');
