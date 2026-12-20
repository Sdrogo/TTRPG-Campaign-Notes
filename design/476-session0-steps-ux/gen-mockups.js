// Generates the #476 Session 0 steps mockups (Questions, DDI, Polls, editors,
// tool blocks): self-contained HTML with the app's tokens (context/ui-context.md).
// node gen-mockups.js <outdir>
const fs = require('fs');
const path = require('path');
const out = process.argv[2] || '.';

const CSS = `
:root{--bg-base:#0d0a0f;--bg-surface:#17121c;--bg-raised:#1f1826;--text-primary:#e8e3ea;--text-muted:#9b8ba3;
--accent-primary:#ea3333;--accent-strong:#f75555;--border-default:#2a2230;--d4:#3a3042;--d5:#2c2433;
--state-warning:#c2820a;--state-success:#4f9c6c;--state-error:#dc2626;--grape:#be4bdb;
--font-display:'EB Garamond',Garamond,Georgia,serif;--font-sans:Inter,'Segoe UI',system-ui,sans-serif;--font-mono:'JetBrains Mono',Consolas,monospace}
*{box-sizing:border-box}body{margin:0;background:#08060a;color:var(--text-primary);font:16px/1.5 var(--font-sans);padding:32px}
h1.sheet{font:600 28px var(--font-display);margin:0 0 4px}p.sheet{color:var(--text-muted);margin:0 0 24px;max-width:980px}
.row{display:flex;gap:32px;align-items:flex-start;flex-wrap:wrap;margin-bottom:40px}.row>div{width:min-content}
.cap{color:var(--text-muted);font-size:14px;margin:8px 0 0;max-width:600px}.cap b{color:var(--text-primary)}
.frame{background:var(--bg-base);border:1px solid var(--border-default);border-radius:8px;overflow:hidden;position:relative;flex:none}
.desk{width:1240px}.mid{width:760px}.phone{width:375px}
.top{height:56px;display:grid;grid-template-columns:1fr auto 1fr;align-items:center;padding:0 16px;border-bottom:1px solid var(--border-default)}
.top .l,.top .r{display:flex;align-items:center;gap:8px}.top .r{justify-content:flex-end}.top .app{font:600 20px var(--font-display)}
.page{padding:20px 48px 40px}.phone .page{padding:14px 14px 96px}.mid .page{padding:20px 28px 32px}
.crumb{color:var(--text-muted);font-size:14px}h1.ph{font:600 34px/1.2 var(--font-display);margin:2px 0 14px}.phone h1.ph{font-size:28px}
/* header and steps: unchanged, drawn quiet */
.szh{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:10px;opacity:.75}
.steps{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:18px;opacity:.75}
.unch{font-size:12px;color:var(--text-muted);border:1px dashed var(--d4);border-radius:4px;padding:0 6px}
/* buttons */
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:36px;padding:0 14px;border-radius:4px;border:1px solid var(--d4);background:var(--bg-raised);color:var(--text-primary);font:500 15px var(--font-sans);white-space:nowrap}
.btn.sm{height:30px;padding:0 10px;font-size:14px}.btn.lg{height:44px;padding:0 18px;font-size:16px}
.btn.primary{background:var(--accent-primary);border-color:var(--accent-primary);color:#fff}
.btn.light{background:rgba(234,51,51,.14);border-color:transparent;color:#ff8a8a}
.btn.subtle{background:none;border-color:transparent;color:var(--text-muted)}
.btn.on{border-color:var(--accent-primary);color:var(--text-primary);background:rgba(234,51,51,.08)}
.btn.full{width:100%}.phone .btn{height:44px}.phone .btn.sm{height:40px}.phone .fold .fh .hint{display:none}.btn.dis{opacity:.45}
.ai{width:32px;height:32px;display:inline-flex;align-items:center;justify-content:center;border-radius:4px;color:var(--text-muted);border:1px solid transparent;flex:none}
.ai.box{border-color:var(--d4);background:var(--bg-raised);color:var(--text-primary)}.phone .ai{width:40px;height:40px}
svg.i{width:18px;height:18px;flex:none}svg.i.s{width:16px;height:16px}svg.i.xs{width:14px;height:14px}svg.i.l{width:28px;height:28px}
.badge{display:inline-flex;align-items:center;gap:4px;height:22px;padding:0 7px;border-radius:4px;font:600 12px var(--font-sans);white-space:nowrap}
.b-gray{background:rgba(155,139,163,.16);color:#c9bccf}.b-green{background:rgba(79,156,108,.2);color:#8fd0a6}
.b-yellow{background:rgba(194,130,10,.2);color:#f0bf5c}.b-blue{background:#2f6fb8;color:#fff}.b-blue0{background:rgba(155,139,163,.2);color:#c9bccf}
.b-default{border:1px solid var(--d4);color:var(--text-muted)}.b-red{background:rgba(234,51,51,.16);color:#ff8a8a}
.muted{color:var(--text-muted)}.xs{font-size:14px}.tiny{font-size:13px}
/* the step frame */
.step{display:flex;flex-direction:column;gap:14px}
.sh{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.sh h2{font:600 26px/1.2 var(--font-display);margin:0;margin-right:auto}.phone .sh h2{font-size:24px}
.lead{font-size:16px;color:var(--text-muted);margin:-6px 0 0;max-width:68ch}
/* the table strip */
.tbl{display:flex;align-items:center;gap:12px;flex-wrap:wrap;border:1px solid var(--border-default);border-radius:6px;background:var(--bg-surface);padding:10px 12px}
.tbl .who{display:flex;gap:6px}.tbl .count{font-size:15px}.tbl .count b{font-weight:600}
.tbl .more{margin-left:auto}
.av{position:relative;width:34px;height:34px;border-radius:50%;background:#4a3556;display:inline-flex;align-items:center;justify-content:center;font:600 13px var(--font-sans);flex:none;border:2px solid transparent}
.av.done{border-color:var(--state-success)}.av.again{border-color:var(--state-warning)}.av.part{border-color:var(--d4);border-style:dashed}.av.none{opacity:.55;border-color:var(--d4)}
.av .mk{position:absolute;right:-4px;bottom:-4px;width:16px;height:16px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:var(--bg-base);border:1px solid var(--d4)}
.av.done .mk{background:var(--state-success);border-color:var(--state-success);color:#0d0a0f}.av.again .mk{background:var(--state-warning);border-color:var(--state-warning);color:#0d0a0f}
.av .mk svg{width:10px;height:10px}
.meter{flex:1 1 120px;max-width:220px;height:6px;border-radius:3px;background:var(--d5);overflow:hidden}.meter i{display:block;height:100%;background:var(--state-success)}
.det{border-top:1px solid var(--border-default);margin:2px -12px -10px;padding:8px 12px;width:calc(100% + 24px);display:flex;flex-direction:column}
.det .r{display:flex;align-items:center;gap:10px;padding:6px 0;font-size:15px}.det .r+.r{border-top:1px solid var(--border-default)}
.det .r .st{margin-left:auto}
/* settings panel */
.set{border:1px solid var(--d4);border-radius:6px;background:var(--bg-raised);padding:4px 14px}
.set .it{display:grid;grid-template-columns:1fr auto;gap:4px 16px;align-items:center;padding:12px 0}.set .it+.it{border-top:1px solid var(--border-default)}
.set .it .nm{font-weight:600;font-size:15px}.set .it .ex{grid-column:1;font-size:14px;color:var(--text-muted);max-width:62ch}
.set .it .ctl{grid-row:1/3;grid-column:2}.phone .set .it{grid-template-columns:1fr}.phone .set .it .ctl{grid-row:auto;grid-column:1}
.sel{display:inline-flex;align-items:center;justify-content:space-between;gap:8px;height:36px;min-width:200px;padding:0 10px;border:1px solid var(--d4);border-radius:4px;background:var(--bg-base);font-size:15px}
.sel.ph{color:var(--text-muted)}.phone .sel{width:100%}
.sw{width:40px;height:22px;border-radius:11px;background:var(--d4);position:relative;display:inline-block;flex:none}.sw::after{content:'';position:absolute;left:3px;top:3px;width:16px;height:16px;border-radius:50%;background:#cfc6d4}
.sw.on{background:var(--accent-primary)}.sw.on::after{left:21px;background:#fff}
.lock{display:inline-flex;align-items:center;gap:6px;font-size:13px;color:var(--text-muted)}
/* toolbar of the Master's step actions */
.bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.bar .sp{flex:1}
.fold{border:1px solid var(--border-default);border-radius:6px}
.fold .fh{display:flex;align-items:center;gap:10px;padding:10px 14px;font-size:15px}.fold .fh b{font-weight:600}
.fold .fh .hint{margin-left:auto;color:var(--text-muted);font-size:14px}
.fold .fb{border-top:1px solid var(--border-default);padding:6px 14px 10px}
.q{display:grid;grid-template-columns:28px 1fr;gap:2px 10px;padding:8px 0}.q+.q{border-top:1px solid var(--border-default)}
.q .n{font:500 13px var(--font-mono);color:var(--text-muted);padding-top:2px}.q .t{font-size:15px}.q .g{grid-column:2;font-size:13px;color:var(--text-muted)}
/* answers by Player */
.pl{border:1px solid var(--border-default);border-radius:6px;background:var(--bg-surface)}
.pl+.pl{margin-top:8px}.pl .ph2{display:flex;align-items:center;gap:10px;padding:10px 14px}.pl .ph2 b{font-weight:600}
.pl .ph2 .x{margin-left:auto;display:flex;gap:8px;align-items:center}
.pl .pb{border-top:1px solid var(--border-default);padding:10px 14px 14px;display:flex;flex-direction:column;gap:12px}
/* answer field */
.fld{display:flex;flex-direction:column;gap:6px}
.fld .lb{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}.fld .lb .qt{font-weight:600;font-size:16px}
.fld .lb .num{font:500 13px var(--font-mono);color:var(--text-muted)}
.fld .goes{font-size:13px;color:var(--text-muted);margin-top:-2px}
.inp{border:1px solid var(--d4);border-radius:4px;background:var(--bg-base);padding:8px 10px;font-size:16px;min-height:40px}
.inp.ta{min-height:84px;line-height:1.5}.inp.ph{color:var(--text-muted)}.inp.focus{border-color:var(--accent-primary);box-shadow:0 0 0 1px var(--accent-primary)}
.pvt{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 10px;border:1px solid var(--d4);border-radius:4px;font-size:14px;color:var(--text-muted);align-self:flex-start}
.pvt.on{border-color:var(--grape);color:#e599f7;background:rgba(190,75,219,.1)}.phone .pvt{height:40px}
.qcard{border:1px solid var(--border-default);border-radius:6px;background:var(--bg-surface);padding:14px}
.qlist{display:flex;flex-direction:column;gap:12px;max-width:760px}
.save{display:inline-flex;align-items:center;gap:6px;font-size:14px;color:var(--text-muted)}.save.ok{color:#8fd0a6}
.dock{position:sticky;bottom:0;display:flex;align-items:center;gap:10px;padding:12px 14px;background:rgba(23,18,28,.96);border-top:1px solid var(--d4)}
.phone .dock{position:absolute;left:0;right:0;bottom:0}
.prog{display:flex;gap:4px}.prog i{width:22px;height:4px;border-radius:2px;background:var(--d4)}.prog i.on{background:var(--state-success)}.prog i.cur{background:var(--accent-primary)}
/* DDI */
.doc{border:1px solid var(--border-default);border-radius:6px;background:var(--bg-surface);padding:20px 24px;max-width:760px}
.phone .doc{padding:14px}
.doc h3{font:600 24px/1.25 var(--font-display);margin:0 0 4px}.doc .sub{color:var(--text-muted);font-size:15px;margin-bottom:14px}
.doc p{margin:0 0 10px;line-height:1.6;max-width:66ch}.doc h4{font:600 17px var(--font-sans);margin:16px 0 4px}
.doc ul{margin:0 0 10px;padding-left:20px;line-height:1.6}
.acc{border:1px solid var(--d4);border-radius:6px;background:var(--bg-raised);padding:16px;display:flex;align-items:center;gap:12px;flex-wrap:wrap;max-width:760px}
.acc.ok{border-color:rgba(79,156,108,.5);background:rgba(79,156,108,.08)}.acc .tx{flex:1;min-width:200px}
.alert{border-radius:6px;padding:10px 14px;display:flex;gap:10px;align-items:flex-start;font-size:15px;max-width:760px}
.alert.y{background:rgba(194,130,10,.14);color:#f0d09a;border:1px solid rgba(194,130,10,.35)}
.state{display:inline-flex;align-items:center;gap:8px;font-size:15px}
/* Polls */
.polls{display:grid;grid-template-columns:1fr 1fr;gap:16px}.polls.one{grid-template-columns:1fr}.phone .polls{grid-template-columns:1fr}
.poll{border:1px solid var(--border-default);border-radius:6px;background:var(--bg-surface);padding:16px;display:flex;flex-direction:column;gap:12px}
.poll .pq{display:flex;gap:10px;align-items:flex-start}.poll .pq .t{flex:1;min-width:0}.poll .pq b{font-size:18px;font-weight:600;display:block}
.poll .rules{display:flex;gap:6px 14px;flex-wrap:wrap;font-size:14px;color:var(--text-muted)}.poll .rules span{display:inline-flex;align-items:center;gap:5px}
.opts{display:flex;flex-direction:column;gap:8px}
.opt{position:relative;display:flex;align-items:center;gap:12px;min-height:52px;padding:10px 14px 10px 18px;border:1px solid var(--d4);border-radius:6px;background:var(--bg-raised);overflow:hidden}
.opt .edge{position:absolute;left:0;top:0;bottom:0;width:5px;background:var(--d5)}.opt .edge i{position:absolute;left:0;right:0;bottom:0;background:var(--accent-primary)}
.opt .t{flex:1;min-width:0}.opt .t b{font-weight:600;display:block}.opt .t span{font-size:14px;color:var(--text-muted)}
.opt.mine{border-color:var(--accent-primary)}.opt .cnt{font-size:14px;color:var(--text-muted);white-space:nowrap}
.radio{width:20px;height:20px;border-radius:50%;border:2px solid var(--d4);flex:none}.radio.on{border:6px solid var(--accent-primary)}
.chk{width:20px;height:20px;border-radius:4px;border:2px solid var(--d4);flex:none;display:flex;align-items:center;justify-content:center}.chk.on{background:var(--accent-primary);border-color:var(--accent-primary);color:#fff}
.opt.back{justify-content:space-between;align-items:flex-start}.opt.back .t>span{display:block}.opt.back .t>span.vt{display:flex}.opt.back .vt{font-size:13px;color:var(--text-muted);display:flex;gap:6px;align-items:center;margin-top:4px}.opt.back .vt .av{width:22px;height:22px;font-size:10px;border-width:1px}.opt.back .sh2{font:600 30px/1 var(--font-display);color:var(--accent-strong)}
.opt.win{border-color:var(--accent-primary);box-shadow:0 0 0 1px var(--accent-primary),0 0 18px rgba(234,51,51,.25)}
.pf{display:flex;align-items:center;gap:8px;flex-wrap:wrap;border-top:1px solid var(--border-default);padding-top:12px}.pf .sp{flex:1}
/* menu */
.menu{position:absolute;background:var(--bg-raised);border:1px solid var(--d4);border-radius:8px;padding:4px;min-width:220px;box-shadow:0 12px 28px rgba(0,0,0,.5);z-index:3}
.menu .mi{display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:4px;font-size:15px}.menu .mi.hl{background:var(--d5)}
/* modal (editor) */
.ovl{position:absolute;inset:0;background:rgba(5,3,7,.6)}
.modal{position:relative;background:var(--bg-raised);border:1px solid var(--d4);border-radius:8px;display:flex;flex-direction:column}
.modal .mh{display:flex;align-items:center;gap:8px;padding:14px 18px;border-bottom:1px solid var(--border-default)}.modal .mh h3{font:600 22px var(--font-display);margin:0;flex:1}
.modal .mb{padding:14px 18px;display:flex;flex-direction:column;gap:10px}.modal .mf{display:flex;gap:8px;justify-content:flex-end;align-items:center;padding:12px 18px;border-top:1px solid var(--border-default)}
.erow{border:1px solid var(--d4);border-radius:6px;background:var(--bg-surface)}
.erow .eh{display:flex;align-items:center;gap:10px;padding:10px 12px}.erow .eh .n{font:500 13px var(--font-mono);color:var(--text-muted);width:22px}
.erow .eh .t{flex:1;min-width:0;font-size:15px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.erow .eh .t b{font-weight:600}
.erow .eb{border-top:1px solid var(--border-default);padding:12px;display:flex;flex-direction:column;gap:10px}
.erow.open{border-color:var(--accent-primary)}
.lab{font-size:14px;font-weight:500;margin-bottom:4px;display:block}.two{display:grid;grid-template-columns:1fr 1fr;gap:10px}.phone .two{grid-template-columns:1fr}
.err{color:#f87171;font-size:14px}
/* section tool block */
.secp{display:grid;grid-template-columns:1fr 1fr;gap:24px}
.blk{border-top:1px solid var(--border-default);padding-top:12px}.blk .bh{display:flex;align-items:center;gap:8px;margin-bottom:12px}.blk .bh h3{font:600 20px var(--font-display);margin:0;flex:1}
.notes{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:14px;max-width:1240px;margin-bottom:28px}
.card{border:1px solid var(--border-default);border-radius:6px;background:var(--bg-surface);padding:12px 14px}.card h4{margin:0 0 4px;font-size:15px}.card p{margin:0;font-size:14px;color:var(--text-muted)}
.vtag{display:inline-block;font:600 13px var(--font-sans);color:#fff;background:var(--accent-primary);border-radius:4px;padding:1px 8px;margin-right:6px}
.skel{background:linear-gradient(90deg,var(--bg-surface),var(--d5),var(--bg-surface));border-radius:4px}
.empty{border:1px dashed var(--d4);border-radius:6px;padding:22px;display:flex;flex-direction:column;gap:10px;align-items:flex-start;max-width:760px}
.viewas{background:rgba(234,51,51,.12);border-bottom:1px solid rgba(234,51,51,.3);padding:8px 16px;font-size:14px;display:flex;gap:10px;align-items:center}
`;

const P = {
  check: 'M40 144l56 56L224 72', lock: 'M48 96h160v120H48zM88 96V64a40 40 0 0 1 80 0v32',
  gear: 'M128 168a40 40 0 1 0 0-80 40 40 0 0 0 0 80ZM41 107l-17-9 12-30 19 4a87 87 0 0 1 17-17l-4-19 30-12 9 17a88 88 0 0 1 24 0l9-17 30 12-4 19a87 87 0 0 1 17 17l19-4 12 30-17 9a88 88 0 0 1 0 24l17 9-12 30-19-4a87 87 0 0 1-17 17l4 19-30 12-9-17a88 88 0 0 1-24 0l-9 17-30-12 4-19a87 87 0 0 1-17-17l-19 4-12-30 17-9a88 88 0 0 1 0-24Z',
  caretD: 'M208 96l-80 80-80-80', caretU: 'M48 160l80-80 80 80', caretR: 'M96 48l80 80-80 80', caretL: 'M160 208l-80-80 80-80',
  file: 'M200 224H56a8 8 0 0 1-8-8V40a8 8 0 0 1 8-8h96l56 56v128a8 8 0 0 1-8 8ZM152 32v56h56M96 136h64M96 168h64',
  pencil: 'M92 216H48v-44L168 52l44 44ZM136 84l44 44',
  trash: 'M216 56H40M104 104v64M152 104v64M200 56v152H56V56M168 56V40a16 16 0 0 0-16-16h-48a16 16 0 0 0-16 16v16',
  eye: 'M128 56C48 56 16 128 16 128s32 72 112 72 112-72 112-72-32-72-112-72ZM128 168a40 40 0 1 0 0-80 40 40 0 0 0 0 80Z',
  eyeSlash: 'M48 40l160 176M154 155a40 40 0 0 1-53-53M74 70C34 92 16 128 16 128s40 80 112 80a118 118 0 0 0 55-13M208 176c25-22 32-48 32-48s-40-80-112-80c-6 0-12 0-18 1',
  dots: 'M128 64v.1M128 128v.1M128 192v.1', plus: 'M40 128h176M128 40v176', x: 'M200 56 56 200M56 56l144 144',
  up: 'M128 216V40M56 112l72-72 72 72', down: 'M128 40v176M56 144l72 72 72-72',
  burger: 'M40 64h176M40 128h176M40 192h176', back: 'M216 128H40M112 56l-72 72 72 72', search: 'M112 184a72 72 0 1 0 0-144 72 72 0 0 0 0 144ZM163 163l53 53',
  retry: 'M176 104h48V56M190 190a88 88 0 1 1 2-126l32 40', users: 'M88 152a48 48 0 1 0 0-96 48 48 0 0 0 0 96ZM16 208c16-32 40-48 72-48s56 16 72 48M168 56a48 48 0 0 1 0 96M184 160c32 4 48 24 56 48',
  warn: 'M128 104v40M128 176v.1M114 40 22 200a16 16 0 0 0 14 24h184a16 16 0 0 0 14-24L142 40a16 16 0 0 0-28 0Z',
  trophy: 'M64 48h128v48a64 64 0 0 1-128 0ZM64 72H32v16a32 32 0 0 0 32 32M192 72h32v16a32 32 0 0 1-32 32M128 160v32M88 216h80',
  timer: 'M128 216a80 80 0 1 0 0-160 80 80 0 0 0 0 160ZM128 136V96M104 24h48', toolbox: 'M24 96h208v112H24zM88 96V64a16 16 0 0 1 16-16h48a16 16 0 0 1 16 16v32M24 144h208',
  vote: 'M40 216h176M64 216V104h128v112M96 64l32 32 64-64', mask: 'M32 64h192v56a96 96 0 0 1-192 0ZM88 112h24M144 112h24',
  cloud: 'M80 200a56 56 0 1 1 10-111 72 72 0 0 1 134 31 40 40 0 0 1-16 80Z', cloudCheck: 'M80 200a56 56 0 1 1 10-111 72 72 0 0 1 134 31 40 40 0 0 1-16 80ZM104 152l24 24 40-40',
};
const I = (n, cls = '') => `<svg class="i ${cls}" viewBox="0 0 256 256" fill="none" stroke="currentColor" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"><path d="${P[n]}"/></svg>`;

// --- chrome -------------------------------------------------------------
const top = (phone) => phone
  ? `<div class="top"><div class="l"><span class="ai">${I('burger')}</span><span class="ai">${I('back')}</span></div><div class="app">Ex Libris</div><div class="r"><span class="av" style="width:32px;height:32px">AP</span></div></div>`
  : `<div class="top"><div class="l"><span class="ai">${I('back')}</span><span class="muted xs">Home della Stanza</span></div><div class="app">Ex Libris</div><div class="r"><span class="ai">${I('search')}</span><span class="av" style="width:32px;height:32px">AP</span></div></div>`;
const viewAs = `<div class="viewas">${I('eye', 's')}<span>Stai vedendo la pagina come <b>Giulia</b> (Player).</span><span class="btn sm subtle" style="margin-left:auto">Torna Master</span></div>`;
function pageHead(phone, stepIdx, master) {
  const names = ['Lines & Veils', 'Domande', 'DDI', 'Sondaggi'];
  const steps = names.map((n, i) => `<span class="btn sm ${i === stepIdx ? 'primary' : ''}">${i + 1}. ${n}</span>`).join('');
  return `<div class="crumb">La notte del Registro</div><h1 class="ph">Sessione 0</h1>
  <div class="szh"><span class="btn sm">Sessione 1 ${I('caretD', 'xs')}</span><span class="btn sm subtle">${I('timer', 's')} Timer</span>${master && !phone ? '<span class="btn sm" style="margin-left:auto">Nuova sessione</span><span class="ai box">' + I('dots') + '</span>' : ''}<span class="unch">invariato</span></div>
  <div class="steps">${steps}${master ? `<span class="btn sm" style="margin-left:${phone ? '0' : 'auto'}">Avanti ${I('caretR', 'xs')}</span><span class="btn sm subtle">Modifica step</span>` : ''}</div>`;
}
const frame = (cls, body, opts = {}) => `<div class="frame ${cls}" ${opts.h ? `style="height:${opts.h}px"` : ''}>${opts.noTop ? '' : top(cls.includes('phone'))}${opts.viewAs ? viewAs : ''}<div class="page">${body}</div>${opts.after || ''}</div>`;
const shot = (cls, body, cap, opts) => `<div>${frame(cls, body, opts)}<p class="cap">${cap}</p></div>`;

// --- the shared step frame ----------------------------------------------
const PL = { Mo: { n: 'Morgan', i: 'MO', c: '#5a4a2a' }, M: { n: 'Marco', i: 'MA', c: '#3b5a7a' }, G: { n: 'Giulia', i: 'GI', c: '#6a3b5e' } };
const av = (k, st, label) => `<span class="av ${st}" style="background:${PL[k].c}" title="${PL[k].n}">${PL[k].i}${st === 'done' ? `<span class="mk">${I('check')}</span>` : st === 'again' ? `<span class="mk">${I('retry')}</span>` : ''}</span>`;
/** The table strip: who has done the step, how many of how many, details on a tap. */
function tableStrip({ who, done, total, verb, open = false, rows = '', phone = false, anon = false }) {
  const pct = Math.round((done / total) * 100);
  const avatars = anon ? `<span class="muted xs" style="display:inline-flex;gap:6px;align-items:center">${I('mask', 's')} Anonimo</span>` : `<span class="who">${who.map(([k, s]) => av(k, s)).join('')}</span>`;
  return `<div class="tbl">${avatars}<span class="count">${verb}: <b>${done} su ${total}</b></span>${phone ? '' : `<span class="meter"><i style="width:${pct}%"></i></span>`}${anon ? '' : `<span class="btn sm subtle more">${open ? 'Nascondi i dettagli' : 'Dettagli'} ${I(open ? 'caretU' : 'caretD', 'xs')}</span>`}${open ? `<div class="det">${rows}</div>` : ''}</div>`;
}
const stepHead = (title, actions) => `<div class="sh"><h2>${title}</h2>${actions || ''}</div>`;
const setBtn = (open) => `<span class="btn sm ${open ? 'on' : ''}">${I('gear', 's')} Impostazioni ${I(open ? 'caretU' : 'caretD', 'xs')}</span>`;
const setPanel = (items) => `<div class="set">${items.map(([nm, ex, ctl]) => `<div class="it"><span class="nm">${nm}</span><span class="ex">${ex}</span><span class="ctl">${ctl}</span></div>`).join('')}</div>`;

// --- Questions ----------------------------------------------------------
const QS = [
  { t: 'Come si chiama il tuo personaggio?', g: 'Diventa il nome del tuo Documento.', k: 'Nome' },
  { t: 'Quale Clan, e perché lo nascondi?', g: 'Va nella descrizione del tuo Documento.', k: 'Descrizione' },
  { t: 'Chi ti ha Abbracciato, e cosa gli devi?', g: 'Diventa una Nota del tuo Documento.', k: 'Nota', priv: true },
  { t: 'Un luogo di Tokyo che senti tuo', g: 'Diventa un Documento a sé: la prima riga è il nome, il resto la descrizione.', k: 'Nuovo Documento · Luogo' },
];
const A = {
  M: ['Jun Takeda', 'Brujah. Lo nasconde perché la Corte di Shinjuku non tollera ribelli.', '', ''],
  G: ['Yui Sato', 'Toreador, ma dice a tutti di essere Ventrue.', 'Mia sorella. Le devo il silenzio sulla notte di Odaiba.', 'Il Kissa Mimosa\nUn caffè di Shimokitazawa dove nessuno fa domande.'],
};
const qFold = (open) => `<div class="fold"><div class="fh">${I(open ? 'caretD' : 'caretR', 's')}<b>Le domande</b><span class="muted xs">4</span><span class="hint">${open ? '' : 'Nome, Descrizione, Nota, Nuovo Documento'}</span></div>${open ? `<div class="fb">${QS.map((q, i) => `<div class="q"><span class="n">${i + 1}</span><span class="t">${q.t}</span><span class="g">${q.k}</span></div>`).join('')}</div>` : ''}</div>`;
function field(q, i, val, opts = {}) {
  const multi = i > 0;
  const v = val ? val.replace(/\n/g, '<br>') : (opts.ph || 'Scrivi qui…');
  return `<div class="fld"><div class="lb"><span class="num">${i + 1}</span><span class="qt">${q.t}</span></div><span class="goes">${q.g}</span>
  <div class="inp ${multi ? 'ta' : ''} ${val ? '' : 'ph'} ${opts.focus ? 'focus' : ''}">${v}</div>${q.priv ? `<span class="pvt ${opts.priv ? 'on' : ''}">${I(opts.priv ? 'lock' : 'eye', 's')} ${opts.priv ? 'Privata: la leggete solo tu e il Master' : 'Visibile al tavolo quando il Master rivela'}</span>` : ''}</div>`;
}
const playerRow = (k, n, open, body) => `<div class="pl"><div class="ph2">${I(open ? 'caretD' : 'caretR', 's')}${av(k, n === 4 ? 'done' : n ? 'part' : 'none')}<b>${PL[k].n}</b><span class="muted xs">${n}/4 risposte</span><span class="x">${open ? '<span class="btn sm light">' + I('file', 's') + ' Apri il Documento</span>' : ''}</span></div>${open ? `<div class="pb">${body}</div>` : ''}</div>`;

function questionsMaster({ settings = false, strip = false, phone = false, fold = false, open = false } = {}) {
  const actions = `${setBtn(settings)}<span class="btn sm">${I('pencil', 's')} Modifica domande</span>`;
  const set = settings ? setPanel([
    ['Tag dei Documenti dei Player', 'Lo ricevono i Documenti creati dalle risposte, per ritrovarli insieme.', '<span class="sel">PG ' + I('caretD', 'xs') + '</span>'],
    ['I Player creano i propri Documenti', 'Anche se le regole della Stanza non lo permettono, solo per questo step.', '<span class="sw on"></span>'],
  ]) : '';
  const rows = `<div class="r">${av('M', 'part')}<b>Marco</b><span class="muted xs">2 di 4: mancano Nota e Nuovo Documento</span><span class="st badge b-default">In corso</span></div><div class="r">${av('G', 'done')}<b>Giulia</b><span class="muted xs">tutte le risposte</span><span class="st badge b-green">${I('check', 'xs')} Fatto</span></div>`;
  const body = `<div class="step">${stepHead('Domande', actions)}${set}
    ${tableStrip({ who: [['M', 'part'], ['G', 'done']], done: 1, total: 2, verb: 'Hanno risposto a tutto', open: strip, rows, phone })}
    <div class="bar"><span class="badge b-gray">${I('eyeSlash', 'xs')} Ogni Player vede solo le proprie risposte</span><span class="sp"></span><span class="btn sm">${I('eye', 's')} Rivela le risposte</span><span class="btn sm primary">Crea i Documenti di tutti (1)</span></div>
    ${qFold(fold)}
    ${playerRow('G', 4, open, QS.map((q, i) => field(q, i, A.G[i], { priv: q.priv })).join('') + '<span class="save ok">' + I('cloudCheck', 's') + ' Salvato. Giulia vede subito le tue modifiche.</span>')}
    ${playerRow('M', 2, false)}
  </div>`;
  return body;
}
function questionsPlayer({ phone = false, variant = 'A', saving = false, done = false } = {}) {
  const lead = `<p class="lead">Rispondi mentre ne parlate al tavolo: le risposte si salvano da sole e le vedete solo tu e il Master.</p>`;
  if (variant === 'B') {
    const i = 2;
    return `<div class="step">${stepHead('Domande', '')}${lead}
      <div class="bar"><span class="prog"><i class="on"></i><i class="on"></i><i class="cur"></i><i></i></span><span class="muted xs">Domanda 3 di 4</span></div>
      <div class="qcard">${field(QS[i], i, '', { focus: true, ph: 'Scrivi qui…' })}</div>
      <div class="bar"><span class="btn lg">${I('caretL', 's')} Indietro</span><span class="sp"></span><span class="btn lg primary">Avanti ${I('caretR', 's')}</span></div>
      <span class="muted xs">Puoi saltare una domanda e tornarci dopo.</span></div>`;
  }
  const vals = done ? A.G : ['Yui Sato', 'Toreador, ma dice a tutti di essere Ventrue.', '', ''];
  return `<div class="step">${stepHead('Domande', '')}${lead}
    <div class="qlist">${QS.map((q, i) => `<div class="qcard">${field(q, i, vals[i], { focus: i === 2 && !done, priv: done && q.priv })}</div>`).join('')}</div>
    ${phone ? '' : `<div class="acc ${done ? 'ok' : ''}" style="max-width:760px"><span class="tx">${done ? '<b>Il tuo Documento è pronto.</b><br><span class="muted xs">Le risposte nuove entrano nel Documento quando il Master lo aggiorna.</span>' : '<b>Hai risposto alla domanda sul nome:</b> puoi già creare il tuo Documento.<br><span class="muted xs">Le altre risposte puoi finirle anche dopo.</span>'}</span>${done ? '<span class="btn light">' + I('file', 's') + ' Apri il tuo Documento</span>' : '<span class="btn primary">Crea il mio Documento</span>'}</div>`}
  </div>`;
}
const qDock = (saving) => `<div class="dock"><span class="save ${saving ? '' : 'ok'}">${I(saving ? 'cloud' : 'cloudCheck', 's')} ${saving ? 'Salvataggio…' : 'Salvato'}</span><span class="muted tiny">2 di 4</span><span class="btn primary" style="margin-left:auto">Crea il mio Documento</span></div>`;

// --- DDI ----------------------------------------------------------------
const ddiDoc = (short) => `<div class="doc"><div style="display:flex;gap:8px;align-items:flex-start"><div style="flex:1"><h3>Dichiarazione d'Intenti</h3><div class="sub">La notte del Registro · aggiornata il 18 dicembre</div></div><span class="btn sm light">${I('file', 's')} Apri il Documento</span></div>
  <p>Giochiamo una cronaca di <b>Vampiri: la Masquerade</b> a Tokyo, nel 2026. I personaggi sono neonati legati da un debito con la stessa creditrice.</p>
  <h4>Il tono</h4><p>Notturno, urbano, politico. La violenza c'è ma raramente risolve qualcosa: le scene si vincono con favori, segreti e debiti.</p>
  ${short ? '' : `<h4>Cosa promettiamo al tavolo</h4><ul><li>Ognuno ha almeno una scena per sessione in cui il suo personaggio decide.</li><li>Il Master non uccide un personaggio senza averne parlato prima.</li><li>Fuori dal gioco, chiunque può fermare una scena con «pausa».</li></ul><h4>Linee e veli</h4><p>Valgono quelle della Stanza, nella pagina Lines & Veils.</p>`}</div>`;
function ddiMaster({ settings = false, strip = false, phone = false } = {}) {
  const set = settings ? setPanel([
    ['Documento della DDI', 'Il Documento che il tavolo legge e accetta. Cambiarlo chiede a tutti di accettare di nuovo.', '<span class="sel">Dichiarazione d\'Intenti ' + I('caretD', 'xs') + '</span>'],
    ['Parti dal modello', 'Crea un Documento nuovo con le voci di una DDI già scritte, da completare.', '<span class="btn sm">Crea dal modello</span>'],
  ]) : '';
  const rows = `<div class="r">${av('G', 'done')}<b>Giulia</b><span class="st badge b-green">${I('check', 'xs')} Ha accettato</span></div><div class="r">${av('M', 'again')}<b>Marco</b><span class="muted xs">aveva accettato prima della modifica del 18 dicembre</span><span class="st badge b-yellow">Da riaccettare</span></div>`;
  return `<div class="step">${stepHead('Dichiarazione d\'Intenti', setBtn(settings))}${set}
    ${tableStrip({ who: [['G', 'done'], ['M', 'again']], done: 1, total: 2, verb: 'Hanno accettato', open: strip, rows, phone })}
    ${ddiDoc(phone)}</div>`;
}
function ddiPlayer({ state = 'todo', phone = false } = {}) {
  const changed = state === 'changed' ? `<div class="alert y">${I('warn', 's')}<span>La DDI è cambiata dopo che l'hai accettata. Rileggila e accettala di nuovo.</span></div>` : '';
  const top = state === 'ok' ? `<div class="bar"><span class="badge b-green">${I('check', 'xs')} Accettata</span><span class="muted xs">Hai accettato questa versione.</span></div>` : '';
  const foot = phone && state !== 'ok' ? '' : state === 'ok'
    ? `<div class="acc ok"><span class="tx state">${I('check', 's')} <b>Hai accettato la DDI.</b></span><span class="btn sm subtle">Ritira</span></div>`
    : `<div class="acc"><span class="tx"><b>Hai letto tutto?</b><br><span class="muted xs">Accettando dici al tavolo che sei d'accordo su questa versione.</span></span>${phone ? '' : '<span class="btn lg primary">Ho letto e accetto</span>'}</div>`;
  return `<div class="step">${stepHead('Dichiarazione d\'Intenti', '')}${changed}${top}${ddiDoc(phone)}${foot}</div>`;
}
const ddiDock = `<div class="dock"><span class="muted xs" style="flex:1">Arrivato in fondo?</span><span class="btn lg primary">Ho letto e accetto</span></div>`;

// --- Polls --------------------------------------------------------------
const OPTS1 = [['Shibuya', 'Neon, folla e il negozio di Lobn'], ['Odaiba', 'Container e il ponte'], ['Ikebukuro', '']];
const OPTS2 = [['Ogni settimana', 'Il venerdì sera, da remoto'], ['Ogni due settimane', ''], ['Una volta al mese', 'Di persona, da Morgan']];
const OPTS = OPTS1;
function pollCard({ mode = 'vote', master = false, menu = false, phone = false, secret = false, anon = false, multi = false, mine = 0, second = false } = {}) {
  const OPTS = second ? OPTS2 : OPTS1;
  const Q = second ? ['Quanto spesso giochiamo?', 'Fino a due scelte'] : ['Dove comincia la prima sessione?', 'Scegli un luogo'];
  const counts = [2, 1, 0], total = 3;
  const VOTERS = [['G', 'Mo'], ['M'], []];
  const status = mode === 'results' ? '<span class="badge b-gray">Chiuso</span>' : '<span class="badge b-green">Aperto</span>';
  const left = multi && mode === 'vote' && !master ? '<span class="badge b-blue">1 voto rimasto</span>' : '';
  const rules = `<div class="rules"><span>${I('vote', 'xs')} ${multi ? '2 voti a testa' : 'Un voto a testa'}</span><span>${I(secret ? 'eyeSlash' : 'eye', 'xs')} ${secret ? 'Risultati segreti fino alla rivelazione' : 'Risultati in diretta'}</span><span>${I(anon ? 'mask' : 'users', 'xs')} ${anon ? 'Anonimo' : 'Voti nominativi'}</span></div>`;
  let opts;
  if (mode === 'results') {
    opts = OPTS.map(([n, d], i) => `<div class="opt back ${i === 0 ? 'win' : ''}"><span class="edge"><i style="height:${Math.round(counts[i] / total * 100)}%"></i></span><span class="t"><b>${i === 0 ? I('trophy', 's') + ' ' : ''}${n}</b>${d ? `<span>${d}</span>` : ''}<span class="vt">${counts[i] ? counts[i] + (counts[i] === 1 ? ' voto' : ' voti') : 'Nessun voto'}${anon ? '' : VOTERS[i].map((k) => av(k, '')).join('') + (VOTERS[i].length ? ' ' + VOTERS[i].map((k) => PL[k].n).join(', ') : '')}</span></span><span class="sh2">${Math.round(counts[i] / total * 100)}%</span></div>`).join('');
  } else {
    opts = OPTS.map(([n, d], i) => {
      const on = i === mine && !master;
      const ctl = master ? '' : multi ? `<span class="chk ${on ? 'on' : ''}">${on ? I('check', 'xs') : ''}</span>` : `<span class="radio ${on ? 'on' : ''}"></span>`;
      const tally = secret ? '' : `<span class="cnt">${counts[i] ? counts[i] + (counts[i] === 1 ? ' voto' : ' voti') : ''}</span>`;
      return `<div class="opt ${on ? 'mine' : ''}">${secret ? '' : `<span class="edge"><i style="height:${Math.round(counts[i] / total * 100)}%"></i></span>`}${ctl}<span class="t"><b>${n}</b>${d ? `<span>${d}</span>` : ''}</span>${tally}</div>`;
    }).join('');
  }
  const strip = anon
    ? tableStrip({ done: 2, total: 3, verb: 'Hanno votato', phone, anon: true })
    : tableStrip({ who: [['Mo', 'done'], ['M', 'done'], ['G', mode === 'results' ? 'done' : 'none']], done: mode === 'results' ? 3 : 2, total: 3, verb: 'Hanno votato', phone });
  const mActions = master ? `<span class="btn sm">${mode === 'results' ? 'Riapri' : 'Chiudi sondaggio'}</span>${secret ? '<span class="btn sm">' + I('eye', 's') + ' Rivela i risultati</span>' : ''}` : '';
  const pActions = mode === 'results' ? '<span class="btn sm subtle">Mostra le opzioni</span>' : (!master ? '<span class="btn sm subtle">Ritira il voto</span>' : '');
  return `<div class="poll"><div class="pq"><span class="t"><b>${Q[0]}</b><span class="muted xs">${Q[1]}</span></span>${status}${left}</div>${rules}
    <div class="opts">${opts}</div>
    ${secret && mode !== 'results' ? '<span class="muted tiny">' + I('eyeSlash', 'xs') + ' Risultati segreti finché il Master non li rivela.</span>' : ''}
    <div class="pf">${pActions}<span class="sp"></span>${mActions}</div>${strip}</div>`;
}
function pollsStep({ master = false, phone = false, cards }) {
  return `<div class="step">${stepHead('Sondaggi', master ? `<span class="btn sm">${I('pencil', 's')} Modifica sondaggi</span>` : '')}<div class="polls ${cards.length === 1 ? 'one' : ''}">${cards.join('')}</div></div>`;
}

// --- editors ------------------------------------------------------------
function questionsEditor(phone) {
  const rows = QS.map((q, i) => {
    const open = i === 2;
    return `<div class="erow ${open ? 'open' : ''}"><div class="eh"><span class="n">${i + 1}</span><span class="t"><b>${q.t}</b></span><span class="badge b-gray">${q.k.split(' · ')[0]}</span>${phone ? '' : `<span class="ai">${I('up', 's')}</span><span class="ai">${I('down', 's')}</span>`}<span class="ai">${I(open ? 'caretU' : 'caretD', 's')}</span></div>
    ${open ? `<div class="eb"><div><span class="lab">Domanda</span><div class="inp">${q.t}</div></div><div><span class="lab">Suggerimento (facoltativo)</span><div class="inp ph">Una riga che aiuta a rispondere</div></div><div class="two"><div><span class="lab">Dove va la risposta</span><span class="sel">Nota ${I('caretD', 'xs')}</span></div><div></div></div><div class="bar">${phone ? `<span class="ai box">${I('up', 's')}</span><span class="ai box">${I('down', 's')}</span>` : ''}<span class="sp"></span><span class="btn sm subtle" style="color:#f87171">${I('trash', 's')} Rimuovi la domanda</span></div></div>` : ''}</div>`;
  }).join('');
  return `<div class="modal" style="${phone ? 'border-radius:0;border:0;min-height:100%' : 'width:860px;margin:30px auto'}"><div class="mh"><h3>Modifica domande</h3><span class="ai">${I('x')}</span></div>
    <div class="mb"><span class="muted xs">Le domande si salvano tutte insieme. Togliere una domanda cancella le sue risposte.</span>${rows}<span class="btn sm" style="align-self:flex-start">${I('plus', 's')} Aggiungi domanda</span></div>
    <div class="mf"><span class="btn subtle">Annulla</span><span class="btn primary">Salva</span></div></div>`;
}
function pollsEditor(phone, locked) {
  const r1 = `<div class="erow open"><div class="eh"><span class="n">1</span><span class="t"><b>Dove comincia la prima sessione?</b></span><span class="muted tiny">3 scelte</span><span class="ai">${I('caretU', 's')}</span></div>
   <div class="eb"><div><span class="lab">Domanda</span><div class="inp">Dove comincia la prima sessione?</div></div>
   <div><span class="lab">Scelte</span>${OPTS.map(([n, d], i) => `<div style="display:flex;gap:6px;align-items:flex-start;margin-bottom:8px"><div style="flex:1;display:flex;flex-direction:column;gap:4px"><div class="inp">${n}</div><div class="inp ph tiny" style="min-height:34px">${d || 'Descrizione (facoltativa)'}</div></div><span class="ai">${I('x', 's')}</span></div>`).join('')}<span class="btn sm subtle">${I('plus', 's')} Aggiungi scelta</span></div>
   <div class="fold"><div class="fh">${I('caretD', 's')}<b>Regole del voto</b><span class="hint">Un voto · in diretta · nominativi</span></div><div class="fb">
   ${locked ? `<p class="lock" style="margin:6px 0 10px">${I('lock', 'xs')} Questo sondaggio ha già dei voti: le regole sono bloccate.</p>` : ''}
   <div class="two" style="${locked ? 'opacity:.5' : ''}"><div><span class="lab">Voti a testa</span><div class="inp" style="width:90px">1</div></div><div><span class="lab">Risultati</span><span class="sel">In diretta ${I('caretD', 'xs')}</span></div><div><span class="lab">Voti nominativi</span><span class="sel">Tutti ${I('caretD', 'xs')}</span></div><div style="display:flex;gap:10px;align-items:center;padding-top:22px"><span class="sw on"></span>Vota anche il Master</div></div></div></div></div></div>`;
  const r2 = `<div class="erow"><div class="eh"><span class="n">2</span><span class="t"><b>Quanto spesso giochiamo?</b></span><span class="muted tiny">4 scelte</span><span class="ai">${I('caretD', 's')}</span></div></div>`;
  return `<div class="modal" style="${phone ? 'border-radius:0;border:0;min-height:100%' : 'width:860px;margin:30px auto'}"><div class="mh"><h3>Modifica sondaggi</h3><span class="ai">${I('x')}</span></div>
    <div class="mb">${r1}${r2}<span class="btn sm" style="align-self:flex-start">${I('plus', 's')} Aggiungi sondaggio</span></div>
    <div class="mf"><span class="btn subtle">Annulla</span><span class="btn primary">Salva</span></div></div>`;
}

// --- writing -------------------------------------------------------------
const html = (t, b) => `<!doctype html><html lang="it"><head><meta charset="utf-8"><title>#476 ${t}</title><style>${CSS}</style></head><body>${b}</body></html>`;
const W = (f, t, b) => fs.writeFileSync(path.join(out, f + '.html'), html(t, b));
const sheet = (t, p) => `<h1 class="sheet">${t}</h1><p class="sheet">${p}</p>`;

W('01-step-frame', 'Cornice comune', sheet('La cornice comune dei tre step', 'Domande, DDI e Sondaggi condividono la stessa struttura: titolo con le azioni del Master a destra, il pannello <b>Impostazioni</b> chiuso di default, la <b>striscia del tavolo</b> (chi ha fatto lo step, quanti su quanti, dettagli a un tap), poi il contenuto: cosa fare adesso. Header e barra degli step restano come oggi.') +
  `<div class="row">${shot('desk', pageHead(false, 1, true) + questionsMaster(), '<b>Master, Domande, all\'apertura.</b> Impostazioni chiuse; la striscia dice subito "1 su 2"; le domande sono ripiegate in una riga (il Master le ha scritte, non serve rileggerle ogni volta); in primo piano le risposte per Player. Rivela e "Crea i Documenti di tutti" stanno su una barra sola, con lo stato di chi legge le risposte come badge a sinistra.')}</div>
  <div class="row">${shot('mid', stepHead('Domande', setBtn(true) + '<span class="btn sm">' + I('pencil', 's') + ' Modifica domande</span>') + setPanel([
    ['Tag dei Documenti dei Player', 'Lo ricevono i Documenti creati dalle risposte, per ritrovarli insieme.', '<span class="sel">PG ' + I('caretD', 'xs') + '</span>'],
    ['I Player creano i propri Documenti', 'Anche se le regole della Stanza non lo permettono, solo per questo step.', '<span class="sw on"></span>']]), '<b>Impostazioni aperte.</b> Ogni voce ha il nome, una riga su cosa cambia e il suo controllo a destra. Si cambia subito, come oggi.', { noTop: true })}
  ${shot('mid', tableStrip({ who: [['M', 'part'], ['G', 'done']], done: 1, total: 2, verb: 'Hanno risposto a tutto', open: true, rows: `<div class="r">${av('M', 'part')}<b>Marco</b><span class="muted xs">2 di 4: mancano Nota e Nuovo Documento</span><span class="st badge b-default">In corso</span></div><div class="r">${av('G', 'done')}<b>Giulia</b><span class="muted xs">tutte le risposte</span><span class="st badge b-green">${I('check', 'xs')} Fatto</span></div>` }) + '<div style="height:18px"></div>' + tableStrip({ who: [['G', 'done'], ['M', 'again']], done: 1, total: 2, verb: 'Hanno accettato' }) + '<div style="height:18px"></div>' + tableStrip({ who: [['Mo', 'done'], ['M', 'done'], ['G', 'none']], done: 2, total: 3, verb: 'Hanno votato' }), '<b>La striscia del tavolo, nei tre step.</b> Avatar con bordo verde e ✓ = fatto; tratteggiato = a metà; giallo con ↻ = da riaccettare; spento = non ancora. "Dettagli" apre una riga per Player (sostituisce l\'accordion delle risposte come riepilogo, le badge della DDI e "Mancano: …" dei sondaggi). Il conteggio dei sondaggi include il Master quando vota.', { noTop: true })}</div>`);

W('02-questions', 'Domande', sheet('Domande', 'Master e Player, desktop. Il Player vede per prima cosa le domande, con una riga che spiega che si salvano da sole; il pulsante "Crea il mio Documento" arriva in fondo, con il perché.') +
  `<div class="row">${shot('desk', pageHead(false, 1, true) + questionsMaster({ settings: true, strip: true, fold: true, open: true }), '<b>Master, tutto aperto.</b> Impostazioni, dettagli della striscia e le domande aperte insieme, per vedere il caso più pieno. Le risposte di ogni Player sono i suoi campi, modificabili, come oggi (spec 70), con lo stato del salvataggio.')}</div>
  <div class="row">${shot('desk', pageHead(false, 1, false) + questionsPlayer(), '<b>Player, mentre risponde.</b> Una scheda per domanda, numerata (sono davvero una sequenza); sotto la domanda, dove va la risposta. La spunta "Privata" diventa un interruttore con il lucchetto che dice chi la legge, solo sulle domande Nota.')}</div>
  <div class="row">${shot('desk', pageHead(false, 1, false) + questionsPlayer({ done: true }), '<b>Player, finito.</b> Documento creato: il riquadro in fondo diventa verde con "Apri il tuo Documento". La Nota è Privata.')}</div>`);

W('03-ddi', 'DDI', sheet("Dichiarazione d'Intenti", 'Il Documento è il contenuto principale. Il Master sceglie il Documento e il modello dalle Impostazioni; le accettazioni stanno nella striscia del tavolo.') +
  `<div class="row">${shot('desk', pageHead(false, 2, true) + ddiMaster({ strip: true }), '<b>Master.</b> "1 su 2" con Marco da riaccettare (giallo); i dettagli dicono perché. Documento e "Crea dal modello" sono nelle Impostazioni, chiuse.')}</div>
  <div class="row">${shot('mid', ddiMaster({ settings: true }), '<b>Master, Impostazioni aperte.</b>', { noTop: true })}
  ${shot('mid', ddiPlayer({ state: 'todo' }), '<b>Player, da accettare.</b> In fondo al Documento un riquadro con la domanda e "Ho letto e accetto" (grande, 44 px).', { noTop: true })}</div>
  <div class="row">${shot('mid', ddiPlayer({ state: 'changed' }), '<b>Player, cambiata dopo l\'accettazione.</b> Avviso giallo in cima, poi lo stesso riquadro in fondo.', { noTop: true })}
  ${shot('mid', ddiPlayer({ state: 'ok' }), '<b>Player, accettata.</b> Badge verde in cima (si vede subito senza scorrere), riquadro verde in fondo con "Ritira".', { noTop: true })}</div>`);

W('04-polls', 'Sondaggi', sheet('Sondaggi', '<b>v2:</b> nei risultati ogni card tiene la descrizione della scelta e mostra chi l\'ha votata (solo quando i voti sono nominativi). Un solo badge di stato (Aperto / Chiuso) più "voti rimasti" per chi vota; le regole del sondaggio in una riga di testo con icone. Sotto le scelte: le azioni a sinistra per chi vota, a destra per il Master; in fondo la striscia del tavolo.') +
  `<div class="row">${shot('desk', pageHead(false, 3, false) + pollsStep({ cards: [pollCard({ mine: 0 }), pollCard({ multi: true, secret: true, anon: true, mine: 1, second: true })] }), '<b>Player, mentre vota.</b> A sinistra un voto in diretta; a destra due voti a testa, segreto e anonimo: niente conteggi né bordo che si riempie, la striscia mostra solo "2 su 3" senza volti. Le scelte sono alte almeno 52 px e si toccano in qualsiasi punto.')}</div>
  <div class="row">${shot('desk', pageHead(false, 3, true) + pollsStep({ master: true, cards: [pollCard({ master: true, mode: 'results' }), pollCard({ master: true, secret: true, second: true, multi: true, anon: true })] }), '<b>Master.</b> A sinistra un sondaggio chiuso: le card girate sui risultati: titolo, descrizione, percentuale, voti e chi li ha dati; la vincente con il trofeo; "Riapri". A destra uno segreto ancora aperto: "Chiudi sondaggio" e "Rivela i risultati". Il Master non ha radio: vota solo se "Vota anche il Master" è attivo, e allora vede le scelte come un Player.')}</div>`);

W('05-editors', 'Editor', sheet('Modifica domande e Modifica sondaggi', 'Una riga ripiegata per voce: si apre una alla volta. Ogni campo di oggi resta. Le regole del voto stanno in una sezione propria con il riassunto nella riga, bloccata (lucchetto) quando ci sono voti.') +
  `<div class="row"><div><div class="frame desk" style="height:760px"><div class="ovl"></div>${questionsEditor(false)}</div><p class="cap"><b>Modifica domande, desktop.</b> Righe con numero, testo, dove va la risposta, Su/Giù; la terza aperta. Il resto (avviso modifiche non salvate, errori in rosso, Salva disattivo) come oggi.</p></div></div>
  <div class="row"><div><div class="frame desk" style="height:900px"><div class="ovl"></div>${pollsEditor(false, true)}</div><p class="cap"><b>Modifica sondaggi, desktop, sondaggio con voti.</b> Le scelte con la loro descrizione sotto; le regole bloccate con il lucchetto.</p></div></div>`);

const phoneFrame = (body, after, h = 812, opts = {}) => frame('phone', body, Object.assign({ h, after }, opts));
W('06-phone', 'Telefono', sheet('A 375 px', 'Il Player al tavolo con il telefono. Due proposte per le Domande: <b>A</b> tutte in colonna con una barra fissa in basso (stato del salvataggio, quante risposte, "Crea il mio Documento"); <b>B</b> una domanda alla volta con Avanti / Indietro. Le altre schermate valgono per entrambe.') +
  `<div class="row"><div>${phoneFrame(pageHead(true, 1, false) + questionsPlayer({ phone: true }), qDock(false))}<p class="cap"><b>A. Domande in colonna.</b> Si scorre come un modulo; la barra in basso resta visibile. Raccomandata: al tavolo si salta spesso da una domanda all'altra mentre se ne parla.</p></div>
  <div>${phoneFrame(pageHead(true, 1, false) + questionsPlayer({ phone: true, variant: 'B' }), '')}<p class="cap"><b>B. Una domanda alla volta.</b> Più calma, ma si perde la visione d'insieme e servono più tocchi per tornare indietro.</p></div>
  <div>${phoneFrame(pageHead(true, 1, true) + questionsMaster({ phone: true }), '')}<p class="cap"><b>Master, Domande.</b> La striscia senza barra di avanzamento; la barra delle azioni va a capo; le righe dei Player restano chiuse.</p></div></div>
  <div class="row"><div>${phoneFrame(pageHead(true, 2, false) + ddiPlayer({ phone: true }), ddiDock)}<p class="cap"><b>Player, DDI.</b> "Ho letto e accetto" in una barra fissa in basso, sempre a portata di pollice.</p></div>
  <div>${phoneFrame(pageHead(true, 3, false) + pollsStep({ cards: [pollCard({ phone: true, mine: 0 })] }), '')}<p class="cap"><b>Player, Sondaggio.</b> Una colonna; card a tutta larghezza.</p></div>
  <div>${phoneFrame(pageHead(true, 3, true) + pollsStep({ master: true, cards: [pollCard({ phone: true, master: true, mode: 'results' })] }), '')}<p class="cap"><b>Master, Sondaggio chiuso.</b></p></div></div>
  <div class="row"><div><div class="frame phone" style="height:960px">${questionsEditor(true)}</div><p class="cap"><b>Modifica domande a tutto schermo.</b> Su/Giù dentro la riga aperta, così la riga chiusa resta leggibile.</p></div>
  <div><div class="frame phone" style="height:1320px">${pollsEditor(true, false)}</div><p class="cap"><b>Modifica sondaggi a tutto schermo.</b> I campi delle regole uno sotto l'altro.</p></div></div>`);

const blockBar = (draft) => `<div class="bh"><h3>${draft ? 'Il sondaggio di stasera' : 'Domande sul personaggio'}</h3>${draft ? '<span class="badge b-gray">Bozza</span><span class="btn sm light">' + I('eye', 's') + ' Mostra ai giocatori</span>' : ''}<span class="ai">${I('caretD', 's')}</span></div>`;
W('07-tool-blocks', 'Strumenti in una Sezione', sheet('Gli strumenti in una Sezione', 'Lo stesso step dentro un blocco della Sezione, nella sua colonna: la cornice è la stessa, il titolo dello step lascia il posto a quello del blocco (BlockHeading), le Impostazioni stanno nella riga del titolo.') +
  `<div class="row">${shot('desk', '<div class="crumb">La notte del Registro</div><h1 class="ph">Come giochiamo</h1><div class="secp"><div class="blk">' + blockBar(true) + '<div class="step">' + pollCard({ master: true, secret: true }) + '</div></div><div class="blk">' + blockBar(false) + '<div class="step"><div class="sh" style="justify-content:flex-end">' + setBtn(false) + '<span class="btn sm">' + I('pencil', 's') + ' Modifica domande</span></div>' + tableStrip({ who: [['M', 'part'], ['G', 'done']], done: 1, total: 2, verb: 'Hanno risposto a tutto' }) + playerRow('M', 2, false) + playerRow('G', 4, false) + '</div></div></div>', '<b>Master, Sezione a due colonne.</b> A sinistra un Sondaggio ancora in Bozza (badge e "Mostra ai giocatori" come oggi); a destra le Domande. La striscia si accorcia (niente barra sotto i 480 px di colonna).')}
  <div>${phoneFrame('<div class="crumb">La notte del Registro</div><h1 class="ph">Come giochiamo</h1><div class="blk">' + blockBar(false) + '<div class="step">' + questionsPlayer({ phone: true }).replace(/<div class="sh">.*?<\/div>/, '') + '</div></div>', qDock(true))}<p class="cap"><b>Player, Domande in una Sezione, telefono.</b> Stessa barra fissa; qui mentre salva.</p></div></div>`);

W('08-states', 'Stati', sheet('Stati', 'Vuoto, caricamento, errore, nessun Player, testo lungo, "Vedi come Player".') +
  `<div class="row">${shot('mid', '<div class="step">' + stepHead('Domande', '<span class="btn sm">' + I('pencil', 's') + ' Modifica domande</span>') + '<div class="empty"><b>Ancora nessuna domanda.</b><span class="muted xs">Scrivile prima della sessione: i Player rispondono qui e dalle risposte nascono i loro Documenti.</span><span class="btn primary sm">' + I('pencil', 's') + ' Scrivi le domande</span></div></div>', '<b>Domande vuote, Master.</b> Niente striscia né Impostazioni finché non c\'è nulla da seguire.', { noTop: true })}
  ${shot('mid', '<div class="step">' + stepHead('Dichiarazione d\'Intenti', '') + '<div class="empty"><b>Scegli la DDI del tavolo.</b><span class="muted xs">Un Documento della Stanza che tutti leggono e accettano. Se non l\'hai ancora scritta, parti dal modello.</span><div class="bar"><span class="sel ph">Scegli un Documento ' + I('caretD', 'xs') + '</span><span class="btn sm">Crea dal modello</span></div></div></div>', '<b>DDI senza Documento, Master.</b> Le due azioni delle Impostazioni stanno nel riquadro vuoto, a vista.', { noTop: true })}</div>
  <div class="row">${shot('mid', '<div class="step">' + stepHead('Sondaggi', '') + '<div class="empty"><b>Il Master non ha ancora preparato i sondaggi.</b><span class="muted xs">Quando li aggiunge compaiono qui, senza ricaricare la pagina.</span></div></div>', '<b>Sondaggi vuoti, Player.</b>', { noTop: true })}
  ${shot('mid', '<div class="step">' + stepHead('Domande', setBtn(false)) + '<div class="tbl"><span class="muted xs">' + I('users', 's') + ' Nessun Player nella Stanza. Invita qualcuno dalla pagina della Stanza.</span></div></div>', '<b>Nessun Player.</b> La striscia diventa una riga di testo.', { noTop: true })}</div>
  <div class="row">${shot('mid', '<div class="step">' + stepHead('Domande', '') + '<div class="skel" style="height:58px"></div><div class="skel" style="height:140px"></div><div class="skel" style="height:140px"></div></div>', '<b>Caricamento.</b> Sagome della striscia e delle schede.', { noTop: true })}
  ${shot('mid', '<div class="step">' + stepHead('Dichiarazione d\'Intenti', '') + '<div class="alert y" style="background:rgba(220,38,38,.12);border-color:rgba(220,38,38,.4);color:#fca5a5">' + I('warn', 's') + '<span>Non riesco a leggere la DDI. <u>Riprova</u></span></div></div>', '<b>Errore.</b> Il messaggio di oggi con "Riprova".', { noTop: true })}</div>
  <div class="row">${shot('mid', pollCard({ mine: 0 }).replace('Dove comincia la prima sessione?', 'Dopo la morte di Kenji, la coterie resta a Shinjuku sotto la protezione del Principe oppure accetta l\'offerta della Collezionista e si sposta a Odaiba?').replace('Neon, folla e il negozio di Lobn', 'Neon, folla e il negozio di Lobn, dove si incrociano i messaggeri di tre Clan e nessuno chiede mai il nome di chi compra'), '<b>Testo lungo.</b> La domanda va a capo; le regole restano su una riga che va a capo da sola.', { noTop: true })}
  ${shot('mid', ddiPlayer({ state: 'todo' }), '<b>"Vedi come Player"</b> (Master che guarda come Giulia): la pagina del Player in sola lettura, il pulsante disattivo.', { noTop: false, viewAs: true })}</div>`);

const files = [
  ['01-step-frame', 'La cornice comune: titolo e azioni, Impostazioni chiuse, la striscia del tavolo'],
  ['02-questions', 'Domande: Master (tutto aperto), Player mentre risponde, Player finito'],
  ['03-ddi', 'DDI: Master, Impostazioni, Player da accettare / cambiata / accettata'],
  ['04-polls', 'Sondaggi: Player che vota (diretta; segreto e anonimo), Master (chiuso; segreto aperto)'],
  ['05-editors', 'Modifica domande e Modifica sondaggi: righe ripiegate, regole bloccate'],
  ['06-phone', '375 px: Domande A (colonna) e B (una alla volta), DDI, Sondaggi, editor a tutto schermo'],
  ['07-tool-blocks', 'Gli strumenti in una Sezione, desktop e telefono'],
  ['08-states', 'Vuoti, nessun Player, caricamento, errore, testo lungo, Vedi come Player'],
];
fs.writeFileSync(path.join(out, 'index.html'), html('Indice', sheet('#476 Sessione 0: Domande, DDI e Sondaggi, mockup v2', 'Token, font e raggi da <code>context/ui-context.md</code>; testi in italiano; dati del Demo («La notte del Registro», Morgan Master, Marco e Giulia Player). Header e barra degli step sono disegnati attenuati: non cambiano.') + `<div class="notes">${files.map(([f, d]) => `<a class="card" href="${f}.html" style="text-decoration:none;color:inherit"><h4>${f}</h4><p>${d}</p></a>`).join('')}</div>`));
console.log('ok', files.length + 1, 'files');
