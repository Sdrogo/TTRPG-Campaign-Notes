// Generates the #450 bookmark mockups: self-contained HTML, the app's tokens.
const fs = require('fs');
const path = require('path');
const out = process.argv[2];

const CSS = `
:root{--bg-base:#0d0a0f;--bg-surface:#17121c;--bg-raised:#1f1826;--text-primary:#e8e3ea;--text-muted:#9b8ba3;
--accent-primary:#ea3333;--accent-strong:#f75555;--border-default:#2a2230;--d4:#3a3042;--d5:#2c2433;
--state-warning:#c2820a;--state-success:#4f9c6c;--state-error:#dc2626;
--font-display:'EB Garamond',Garamond,Georgia,serif;--font-sans:Inter,'Segoe UI',system-ui,sans-serif;--font-mono:'JetBrains Mono',Consolas,monospace}
*{box-sizing:border-box}body{margin:0;background:#08060a;color:var(--text-primary);font:16px/1.5 var(--font-sans);padding:32px}
h1.sheet{font:600 28px var(--font-display);margin:0 0 4px}p.sheet{color:var(--text-muted);margin:0 0 24px;max-width:900px}
.row{display:flex;gap:32px;align-items:flex-start;flex-wrap:wrap}.cap{color:var(--text-muted);font-size:14px;margin:8px 0 0;max-width:520px}
.frame{background:var(--bg-base);border:1px solid var(--border-default);border-radius:8px;overflow:hidden;position:relative}
.desk{width:1240px;height:760px}.phone{width:390px;height:780px}
.top{height:56px;display:flex;align-items:center;gap:12px;padding:0 16px;border-bottom:1px solid var(--border-default);background:var(--bg-base)}
.top .app{font:600 20px var(--font-display);margin-right:auto;display:flex;align-items:center;gap:10px}
.btn{display:inline-flex;align-items:center;gap:8px;height:36px;padding:0 14px;border-radius:4px;border:1px solid var(--d4);background:var(--bg-raised);color:var(--text-primary);font:500 15px var(--font-sans)}
.btn.primary{background:var(--accent-primary);border-color:var(--accent-primary);color:#fff}.btn.subtle{background:none;border-color:transparent;color:var(--text-muted)}
.btn.danger{background:none;border-color:var(--state-error);color:#f87171}
.kbd{font:12px var(--font-mono);border:1px solid var(--d4);border-bottom-width:2px;border-radius:4px;padding:0 5px;color:var(--text-muted)}
.ai{width:36px;height:36px;display:inline-flex;align-items:center;justify-content:center;border-radius:4px;color:var(--text-muted);border:1px solid transparent}
.ai.on{color:var(--accent-primary)}.ai.box{border-color:var(--d4);background:var(--bg-raised)}
.ai.hl{outline:2px dashed var(--state-warning);outline-offset:3px}
.avatar{width:32px;height:32px;border-radius:50%;background:#4a3556;display:inline-flex;align-items:center;justify-content:center;font-size:13px;font-weight:600}
svg.i{width:18px;height:18px;flex:none}svg.i.l{width:24px;height:24px}
.page{padding:24px 48px}.crumb{color:var(--text-muted);font-size:14px}
.dtitle{display:flex;align-items:center;gap:12px;margin:4px 0 4px}.dtitle h2{font:600 34px var(--font-display);margin:0}
.badge{display:inline-flex;align-items:center;gap:4px;height:22px;padding:0 8px;border-radius:4px;font-size:12px;font-weight:600;letter-spacing:.02em;border:1px solid var(--d4);color:var(--text-muted);text-transform:uppercase}
.card{background:var(--bg-surface);border:1px solid var(--border-default);border-radius:6px;padding:16px}
.muted{color:var(--text-muted)}.xs{font-size:14px}.sb{font-weight:600}
.lines div{height:10px;background:var(--d5);border-radius:3px;margin:10px 0}
.drawer{position:absolute;top:56px;right:0;bottom:0;width:340px;background:var(--bg-surface);border-left:1px solid var(--border-default);box-shadow:-12px 0 32px rgba(0,0,0,.45);display:flex;flex-direction:column}
.frame:not(.desk) .drawer{top:0}.phone .drawer{width:100%;border:none}.row>div{width:min-content}.row>div>.frame{flex:none}
.overlay{position:absolute;inset:56px 0 0 0;background:rgba(5,3,7,.55)}
.dhead{display:flex;align-items:center;gap:8px;padding:14px 16px;border-bottom:1px solid var(--border-default)}
.dhead h3{font:600 22px var(--font-display);margin:0;margin-right:auto}
.dbody{padding:8px 8px 16px;overflow:auto;flex:1}
.grp{margin-top:10px}.gh{display:flex;align-items:center;gap:6px;padding:6px 8px;color:var(--text-muted);font-size:13px;font-weight:600;letter-spacing:.06em;text-transform:uppercase}
.gh .n{font:12px var(--font-mono);letter-spacing:0}.gh .sp{margin-left:auto;display:flex;gap:2px}
.gh.spot{color:#e0b25a}
.bm{display:flex;align-items:center;gap:8px;padding:7px 8px;border-radius:4px;font-size:16px;min-height:40px}
.bm:hover,.bm.hover{background:var(--d5)}.bm .t{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bm .h{color:#5d4f66}.bm .tag{font-size:12px;color:var(--text-muted)}
.bm.cur{box-shadow:inset 2px 0 0 var(--accent-primary)}.bm.cur .t{font-weight:600}
.bm.drag{background:var(--bg-raised);border:1px solid var(--d4);box-shadow:0 8px 20px rgba(0,0,0,.5);transform:rotate(-1deg)}
.drop{height:2px;background:var(--accent-primary);margin:0 8px;border-radius:2px}
.new{width:7px;height:7px;border-radius:50%;background:#e0b25a;flex:none}
.thumb{width:28px;height:28px;border-radius:4px;background:linear-gradient(135deg,#3b2a44,#241b2b);flex:none;border:1px solid var(--border-default)}
.addg{display:flex;align-items:center;gap:8px;margin:14px 8px 0;color:var(--text-muted);font-size:15px}
.input{height:36px;border:1px solid var(--accent-primary);border-radius:4px;background:var(--bg-raised);padding:0 10px;display:flex;align-items:center;color:var(--text-primary);flex:1}
.menu{position:absolute;background:var(--bg-raised);border:1px solid var(--d4);border-radius:6px;box-shadow:0 10px 28px rgba(0,0,0,.55);padding:4px;min-width:220px;z-index:5}
.mi{display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:4px;font-size:15px}.mi.hover{background:var(--d5)}.mi.d{color:#f87171}
.ml{font-size:12px;color:var(--text-muted);padding:6px 10px 2px;text-transform:uppercase;letter-spacing:.06em}
.sep{height:1px;background:var(--border-default);margin:4px 0}
.modal{position:absolute;left:50%;top:90px;transform:translateX(-50%);width:520px;background:var(--bg-raised);border:1px solid var(--d4);border-radius:8px;box-shadow:0 20px 50px rgba(0,0,0,.6)}
.mh{display:flex;align-items:center;padding:16px 20px;border-bottom:1px solid var(--border-default)}.mh h3{margin:0;font:600 22px var(--font-display);flex:1}
.mb{padding:16px 20px}.mf{display:flex;justify-content:flex-end;gap:8px;padding:12px 20px;border-top:1px solid var(--border-default)}
.seg{display:flex;border:1px solid var(--d4);border-radius:4px;overflow:hidden}.seg div{flex:1;text-align:center;padding:7px;font-size:15px;color:var(--text-muted)}.seg .a{background:var(--d5);color:var(--text-primary);font-weight:600}
.chk{display:flex;align-items:center;gap:10px;padding:8px 4px;border-bottom:1px solid var(--border-default)}
.box{width:18px;height:18px;border:1px solid var(--d4);border-radius:4px;display:inline-flex;align-items:center;justify-content:center;flex:none}
.box.on{background:var(--accent-primary);border-color:var(--accent-primary)}
.note{display:flex;gap:10px;align-items:flex-start;border:1px solid #5a4313;background:rgba(194,130,10,.08);border-radius:6px;padding:10px 12px;font-size:14px;color:#e8cf9c;margin-top:12px}
.toast{position:absolute;left:50%;bottom:24px;transform:translateX(-50%);background:var(--bg-raised);border:1px solid var(--d4);border-left:3px solid var(--state-success);border-radius:6px;padding:10px 14px;font-size:15px;box-shadow:0 10px 28px rgba(0,0,0,.5);white-space:nowrap}
.empty{border:1px dashed var(--d4);border-radius:6px;padding:28px 18px;text-align:center;color:var(--text-muted);margin:12px 8px}
.skel{height:34px;border-radius:4px;background:linear-gradient(90deg,var(--d5),#352b3d,var(--d5));margin:8px}
.err{border:1px solid #5b2020;background:rgba(220,38,38,.08);border-radius:6px;padding:12px;margin:12px 8px;color:#fca5a5;font-size:15px}
.tab{position:absolute;top:40%;transform:translateY(-50%);display:flex;flex-direction:column;align-items:center;gap:6px;padding:10px 4px;background:var(--bg-raised);color:var(--text-muted);border:1px solid var(--border-default)}
.tab.l{left:0;border-left:none;border-radius:0 6px 6px 0}.tab.r{right:0;border-right:none;border-radius:6px 0 0 6px}
.tab span{writing-mode:vertical-rl;font-size:14px;font-weight:600;letter-spacing:.08em}
.pill{position:absolute;font:600 12px var(--font-sans);background:var(--state-warning);color:#1a1205;border-radius:4px;padding:2px 7px}
.sheetb{position:absolute;left:0;right:0;bottom:0;background:var(--bg-raised);border-top:1px solid var(--d4);border-radius:8px 8px 0 0;padding:8px 8px 20px;box-shadow:0 -12px 30px rgba(0,0,0,.5)}
.grab{width:40px;height:4px;border-radius:2px;background:var(--d4);margin:4px auto 10px}
.legend{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;max-width:1240px;margin-top:24px}
.legend .card h4{margin:0 0 6px;font:600 18px var(--font-display)}.legend .card p{margin:0;color:var(--text-muted);font-size:15px}
a{color:var(--accent-primary)}
`;

const P = {
  bookmark: '<path d="M184 32H72a16 16 0 0 0-16 16v176l72-48 72 48V48a16 16 0 0 0-16-16Z" fill="none" stroke="currentColor" stroke-width="16" stroke-linejoin="round"/>',
  bookmarkFill: '<path d="M184 32H72a16 16 0 0 0-16 16v176l72-48 72 48V48a16 16 0 0 0-16-16Z" fill="currentColor"/>',
  bookmarks: '<path d="M160 64H48a8 8 0 0 0-8 8v152l64-40 64 40V72a8 8 0 0 0-8-8Z M88 32h120a8 8 0 0 1 8 8v152" fill="none" stroke="currentColor" stroke-width="16" stroke-linejoin="round" stroke-linecap="round"/>',
  grip: '<g fill="currentColor"><circle cx="96" cy="64" r="12"/><circle cx="160" cy="64" r="12"/><circle cx="96" cy="128" r="12"/><circle cx="160" cy="128" r="12"/><circle cx="96" cy="192" r="12"/><circle cx="160" cy="192" r="12"/></g>',
  caretDown: '<path d="m208 96-80 80-80-80" fill="none" stroke="currentColor" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/>',
  caretRight: '<path d="m96 48 80 80-80 80" fill="none" stroke="currentColor" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/>',
  dots: '<g fill="currentColor"><circle cx="64" cy="128" r="14"/><circle cx="128" cy="128" r="14"/><circle cx="192" cy="128" r="14"/></g>',
  plus: '<path d="M40 128h176M128 40v176" stroke="currentColor" stroke-width="16" stroke-linecap="round"/>',
  x: '<path d="M200 56 56 200M200 200 56 56" stroke="currentColor" stroke-width="16" stroke-linecap="round"/>',
  search: '<circle cx="112" cy="112" r="80" fill="none" stroke="currentColor" stroke-width="16"/><path d="m168.6 168.6 55.4 55.4" stroke="currentColor" stroke-width="16" stroke-linecap="round"/>',
  star: '<path d="m128 24 31 66 72 8-54 49 15 71-64-37-64 37 15-71-54-49 72-8Z" fill="none" stroke="currentColor" stroke-width="16" stroke-linejoin="round"/>',
  starFill: '<path d="m128 24 31 66 72 8-54 49 15 71-64-37-64 37 15-71-54-49 72-8Z" fill="currentColor"/>',
  eyeSlash: '<path d="M48 40 208 216M96 74c10-4 21-6 32-6 80 0 112 60 112 60s-12 22-36 40M70 94C38 112 16 128 16 128s32 60 112 60c18 0 34-3 48-8" fill="none" stroke="currentColor" stroke-width="16" stroke-linecap="round"/>',
  pencil: '<path d="m92 216-60 8 8-60L168 36l52 52Z" fill="none" stroke="currentColor" stroke-width="16" stroke-linejoin="round"/>',
  trash: '<path d="M216 56H40M104 104v64M152 104v64M200 56v152a8 8 0 0 1-8 8H64a8 8 0 0 1-8-8V56M168 56V40a16 16 0 0 0-16-16h-48a16 16 0 0 0-16 16v16" fill="none" stroke="currentColor" stroke-width="16" stroke-linecap="round"/>',
  folder: '<path d="M216 72h-88l-28-24H40a8 8 0 0 0-8 8v144a8 8 0 0 0 8 8h176a8 8 0 0 0 8-8V80a8 8 0 0 0-8-8Z" fill="none" stroke="currentColor" stroke-width="16" stroke-linejoin="round"/>',
  arrows: '<path d="M128 24v208M88 64l40-40 40 40M88 192l40 40 40-40" fill="none" stroke="currentColor" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/>',
  check: '<path d="m40 136 56 56 120-128" fill="none" stroke="currentColor" stroke-width="20" stroke-linecap="round" stroke-linejoin="round"/>',
  books: '<path d="M40 40h48v176H40zM88 40h48v176H88zM144 52l46-12 40 168-46 12Z" fill="none" stroke="currentColor" stroke-width="14" stroke-linejoin="round"/>',
  list: '<path d="M40 64h176M40 128h176M40 192h176" stroke="currentColor" stroke-width="16" stroke-linecap="round"/>',
  info: '<circle cx="128" cy="128" r="96" fill="none" stroke="currentColor" stroke-width="16"/><path d="M128 120v56" stroke="currentColor" stroke-width="16" stroke-linecap="round"/><circle cx="128" cy="84" r="12" fill="currentColor"/>',
};
const ic = (n, cls = '', style = '') => `<svg class="i ${cls}" viewBox="0 0 256 256" ${style ? `style="${style}"` : ''}>${P[n]}</svg>`;

const page = (title, sub, body) => `<!DOCTYPE html><html lang="it"><head><meta charset="utf-8"><title>#450 ${title}</title><style>${CSS}</style></head><body><h1 class="sheet">${title}</h1><p class="sheet">${sub}</p>${body}</body></html>`;

// --- shared pieces ---------------------------------------------------------
const top = ({ variant = 'B', count = true, open = false } = {}) => `<div class="top">
  <span class="ai">${ic('list')}</span><span class="app">${ic('books', 'l', 'color:var(--accent-primary)')}Ex Libris</span>
  <span class="btn">${ic('search')}Cerca <span class="kbd">Ctrl K</span></span>
  ${variant === 'B' ? `<span class="ai box ${open ? 'on' : ''}" title="Segnalibri">${ic('bookmark')}</span>` : ''}
  <span class="avatar">AP</span></div>`;

const docPage = ({ marked = true, master = true } = {}) => `<div class="page">
  <div class="crumb">La Corte di Strahd › Documenti › PNG</div>
  <div class="dtitle"><h2>Ireena Kolyana</h2>
    <span class="ai ${marked ? 'on' : ''}" title="${marked ? 'Togli dai segnalibri' : 'Aggiungi ai segnalibri'}">${ic(marked ? 'bookmarkFill' : 'bookmark', 'l')}</span>
    ${master ? `<span class="ai" title="Metti in evidenza">${ic('star', 'l')}</span>` : ''}
    <span class="ai">${ic('dots', 'l')}</span></div>
  <div class="muted" style="margin-bottom:16px">Figlia adottiva del borgomastro di Barovia</div>
  <div class="row" style="gap:24px"><div class="card" style="width:560px"><div class="lines"><div style="width:95%"></div><div style="width:88%"></div><div style="width:92%"></div><div style="width:60%"></div><div style="width:90%"></div><div style="width:75%"></div></div></div>
  <div class="card" style="width:260px;height:200px"></div></div></div>`;

const bm = (t, o = {}) => `<div class="bm ${o.cls || ''}"><span class="h">${ic('grip')}</span>${o.thumb === false ? '' : '<span class="thumb"></span>'}<span class="t">${t}</span>${o.isNew ? '<span class="new" title="Nuovo"></span>' : ''}${o.tag ? `<span class="tag">${o.tag}</span>` : ''}${o.menu ? `<span class="ai" style="width:28px;height:28px">${ic('dots')}</span>` : ''}</div>`;

const gh = (name, n, o = {}) => `<div class="gh ${o.spot ? 'spot' : ''}">${ic(o.closed ? 'caretRight' : 'caretDown')}${o.spot ? ic('starFill') : ''}<span>${name}</span><span class="n">${n}</span>${o.spot ? '' : `<span class="sp"><span class="ai" style="width:28px;height:28px">${ic('dots')}</span></span>`}</div>`;

const drawerList = ({ player = false } = {}) => `
  <div class="grp">${gh('In evidenza dal Master', 2, { spot: true })}
    ${bm('Madam Eva', { isNew: true, tag: 'PNG' })}${bm('Il Tempio di Ambra', { tag: 'Luogo' })}</div>
  <div class="grp">${gh('Barovia', 3)}
    ${bm('Ireena Kolyana', { cls: 'cur', tag: 'PNG' })}${bm('Ismark il Minore', { tag: 'PNG' })}${bm('Taverna Sangue di Vite', { tag: 'Luogo' })}</div>
  <div class="grp">${gh('Indagini', 2)}
    ${bm('Il diario del Conte', { tag: 'Oggetto' })}${bm('Chi ha avvelenato il sindaco? Ipotesi della sessione 12 e indizi raccolti', { tag: 'Evento' })}</div>
  <div class="grp"><div class="gh">Senza gruppo <span class="n">2</span></div>
    ${bm('Castello di Ravenloft', { tag: 'Luogo' })}${bm('Strahd von Zarovich', { tag: 'PNG' })}</div>
  <div class="addg">${ic('plus')}Nuovo gruppo</div>`;

const drawer = (inner, o = {}) => `<div class="drawer"><div class="dhead">${ic('bookmarks', 'l', 'color:var(--text-muted)')}<h3>Segnalibri</h3>${o.reorder ? '<span class="btn primary" style="height:32px">Fatto</span>' : `<span class="ai" title="Riordina">${ic('arrows')}</span>`}<span class="ai">${ic('x')}</span></div><div class="dbody">${inner}</div></div>`;

// --- 01 placement ------------------------------------------------------------
const f01 = page('01 · Dove sta la lista: due proposte',
  'La lista deve aprirsi da ogni pagina della Stanza (AC2), anche Documento, mappa e Sessione 0, dove l\'Indice non c\'è. A sinistra c\'è già la linguetta dell\'Indice. Il contorno arancione indica il punto di accesso proposto.',
  `<div class="row">
   <div><div class="frame desk" style="width:600px;height:400px">${top({ variant: 'B' }).replace('class="ai box', 'class="ai box hl')}
     <div class="tab l">${ic('caretRight')}<span>Indice</span></div><div style="transform:scale(.48);transform-origin:0 0;width:1240px">${docPage()}</div></div>
     <p class="cap"><b>A (consigliata) · Pulsante nella barra in alto</b>, accanto a Cerca. La barra c'è su ogni pagina, mappe e telefono compresi, quindi copre tutto l'AC2 senza eccezioni. Scorciatoia <span class="kbd">Ctrl B</span>. Si apre un pannello da destra.</p></div>
   <div><div class="frame desk" style="width:600px;height:400px">${top({ variant: 'none' })}
     <div class="tab l">${ic('caretRight')}<span>Indice</span></div><div class="tab r" style="outline:2px dashed var(--state-warning);outline-offset:3px">${ic('bookmark')}<span>Segnalibri</span></div>
     <div style="transform:scale(.48);transform-origin:0 0;width:1240px">${docPage()}</div></div>
     <p class="cap"><b>B · Linguetta sul bordo destro</b>, speculare all'Indice. È simmetrica e facile da trovare, ma sulla mappa geografica e nella vista affiancata copre i comandi a destra, e su telefono si somma a quella dell'Indice.</p></div>
  </div>`);

// --- 02 desktop panel -----------------------------------------------------------
const f02 = page('02 · Pannello Segnalibri, desktop (Player)',
  'Il Player apre i Segnalibri dalla pagina di un Documento. Il gruppo fisso "In evidenza dal Master" è in alto: oro, stellina, non rinominabile. Il pallino segna un\'evidenza non ancora aperta. Il Documento aperto è segnato in rosso. I nomi lunghi vengono troncati.',
  `<div class="frame desk">${top({ open: true })}${docPage({ master: false })}<div class="overlay" style="background:rgba(5,3,7,.35)"></div>${drawer(drawerList())}</div>
  <div class="legend">
   <div class="card"><h4>Apertura</h4><p>Pulsante segnalibri nella barra o Ctrl B. Si chiude con ×, Esc, clic fuori o scegliendo un Documento (come l'Indice).</p></div>
   <div class="card"><h4>Riordino</h4><p>Su desktop si trascina dalla maniglia ⋮⋮, dentro un gruppo o fra gruppi. Il menu ⋯ di ogni riga offre la stessa cosa da tastiera: Sposta su, Sposta giù, Sposta in gruppo.</p></div>
   <div class="card"><h4>Visibilità</h4><p>I segnalibri nascosti non lasciano traccia: niente righe vuote, e i contatori contano solo ciò che il Player vede (AC12).</p></div>
  </div>`);

// --- 03 actions -----------------------------------------------------------------
const f03 = page('03 · Azioni: trascinamento, menu, gruppi',
  'Tre stati del pannello. Trascinamento con la linea rossa dove cadrà la riga. Menu ⋯ di un segnalibro con "Sposta in gruppo". Creazione di un gruppo e menu di un gruppo esistente.',
  `<div class="row">
   <div><div class="frame" style="width:340px;height:620px">${drawer(`
     <div class="grp">${gh('Barovia', 3)}${bm('Ireena Kolyana', { tag: 'PNG' })}<div style="margin:-6px 0 -6px 22px;position:relative;z-index:2">${bm('Strahd von Zarovich', { cls: 'drag', tag: 'PNG' })}</div><div class="drop" style="margin-top:10px"></div>${bm('Ismark il Minore', { tag: 'PNG' })}</div>
     <div class="grp">${gh('Indagini', 2)}${bm('Il diario del Conte', { tag: 'Oggetto' })}</div>
     <div class="grp"><div class="gh">Senza gruppo <span class="n">1</span></div>${bm('Castello di Ravenloft', { tag: 'Luogo' })}</div>`)}</div>
     <p class="cap">Trascinamento: la riga si solleva, la linea rossa indica dove cadrà. Lasciandola su un gruppo chiuso finisce in fondo a quel gruppo.</p></div>
   <div><div class="frame" style="width:340px;height:620px">${drawer(`
     <div class="grp">${gh('Barovia', 3)}${bm('Ireena Kolyana', { tag: 'PNG' })}${bm('Ismark il Minore', { cls: 'hover', menu: true })}${bm('Taverna Sangue di Vite', { tag: 'Luogo' })}</div>`)}
     <div class="menu" style="left:96px;top:200px"><div class="mi">${ic('arrows')}Sposta su</div><div class="mi">${ic('arrows')}Sposta giù</div><div class="sep"></div><div class="ml">Sposta in gruppo</div>
       <div class="mi">${ic('folder')}Indagini</div><div class="mi">${ic('folder')}Senza gruppo</div><div class="mi">${ic('plus')}Nuovo gruppo…</div><div class="sep"></div><div class="mi d">${ic('bookmark')}Togli dai segnalibri</div></div></div>
     <p class="cap">Menu ⋯ di un segnalibro: la via da tastiera e da screen reader per riordinare e spostare.</p></div>
   <div><div class="frame" style="width:340px;height:620px">${drawer(`
     <div class="grp">${gh('Barovia', 3)}${bm('Ireena Kolyana', { tag: 'PNG' })}</div>
     <div class="grp">${gh('Indagini', 2, { closed: true })}</div>
     <div class="addg" style="margin-top:16px"><div class="input">Viaggio verso Vallaki<span style="border-left:1px solid var(--text-primary);height:18px;margin-left:1px"></span></div><span class="ai">${ic('check')}</span></div>`)}
     <div class="menu" style="left:110px;top:150px"><div class="mi">${ic('pencil')}Rinomina</div><div class="mi">${ic('arrows')}Sposta su / giù</div><div class="sep"></div><div class="mi d">${ic('trash')}Elimina gruppo</div></div></div>
     <p class="cap">"Nuovo gruppo" diventa un campo (Invio conferma, Esc annulla). "Elimina gruppo" chiede conferma: «I 2 segnalibri restano, senza gruppo» (AC4).</p></div>
  </div>`);

// --- 04 master spotlight ---------------------------------------------------------
const f04 = page('04 · Il Master mette in evidenza',
  'Sulla pagina di un Documento il Master ha, accanto al segnalibro, la stella "Metti in evidenza" (anche nel menu ⋯ della scheda nella lista Documenti). Il Player non la vede (AC6).',
  `<div class="row"><div><div class="frame desk" style="height:700px">${top()}${docPage({ master: true })}<div class="overlay" style="inset:56px 0 0 0;background:rgba(5,3,7,.6)"></div>
   <div class="modal"><div class="mh"><h3>Metti in evidenza</h3><span class="ai">${ic('x')}</span></div>
    <div class="mb"><div class="muted" style="margin-bottom:12px">«Ireena Kolyana» comparirà tra i segnalibri dei Player scelti, nel gruppo <b style="color:#e0b25a">In evidenza dal Master</b>. Poi ognuno lo gestisce come vuole.</div>
     <div class="seg" style="margin-bottom:12px"><div class="a">Tutti i Player</div><div>Scegli i Player</div></div>
     <div class="chk"><span class="box on">${ic('check', '', 'width:12px;height:12px;color:#fff')}</span><span class="avatar" style="width:28px;height:28px">LV</span>Lucia V.<span class="muted xs" style="margin-left:auto">Rudolph</span></div>
     <div class="chk"><span class="box on">${ic('check', '', 'width:12px;height:12px;color:#fff')}</span><span class="avatar" style="width:28px;height:28px">MR</span>Marco R.<span class="muted xs" style="margin-left:auto">Ezmerelda</span></div>
     <div class="chk"><span class="box on">${ic('check', '', 'width:12px;height:12px;color:#fff')}</span><span class="avatar" style="width:28px;height:28px">GT</span>Giulia T.<span class="muted xs" style="margin-left:auto">${ic('eyeSlash', '', 'width:16px;height:16px;vertical-align:-3px')} non lo vede ancora</span></div>
     <div class="note">${ic('info')}<span>Giulia T. non può ancora vedere questo Documento. Il segnalibro le comparirà quando potrà vederlo: non le viene rivelato nulla prima.</span></div></div>
    <div class="mf"><span class="btn subtle">Annulla</span><span class="btn primary">${ic('starFill')}Metti in evidenza</span></div></div></div>
   <p class="cap">"Scegli i Player" mostra le stesse righe con le caselle libere. Il Master vede chi non può ancora vedere il Documento (lui vede tutto, VR-01), ma non vede cosa ne fa il Player dopo (AC10).</p></div>
   <div><div class="frame" style="width:420px;height:300px">${top()}<div style="padding:20px">${docPage({ master: true }).replace('class="page"', 'class="page" style="padding:0;transform:scale(.7);transform-origin:0 0;width:600px"')}</div>
     <div class="toast" style="bottom:20px">In evidenza per 3 Player</div></div>
   <p class="cap">Dopo la conferma: un avviso breve. Non c'è uno stato "già in evidenza" da gestire: rifarlo è sempre permesso e lo rimette a chi l'aveva tolto (AC9).</p></div></div>`);

// --- 05 phone -------------------------------------------------------------------
const f05 = page('05 · Telefono (sotto 48em)',
  'Il pannello occupa tutto lo schermo. Sul touch il trascinamento libero si confonde con lo scorrimento, quindi l\'ordine si cambia in "Riordina": le maniglie diventano grandi (40px). Lo spostamento in un gruppo avviene da un foglio dal basso.',
  `<div class="row">
   <div><div class="frame phone">${drawer(drawerList())}</div><p class="cap">Lettura: tocca una riga per aprire il Documento. Sul touch le maniglie piccole non trascinano: per riordinare si entra in "Riordina" (icona ↕).</p></div>
   <div><div class="frame phone">${drawer(`
     <div class="grp">${gh('Barovia', 3)}${bm('Ireena Kolyana', { tag: 'PNG', thumb: false })}${bm('Ismark il Minore', { tag: 'PNG', cls: 'drag', thumb: false })}${bm('Taverna Sangue di Vite', { tag: 'Luogo', thumb: false })}</div>
     <div class="grp">${gh('Indagini', 2)}${bm('Il diario del Conte', { tag: 'Oggetto', thumb: false })}</div>`, { reorder: true }).replace(/class="h"/g, 'class="h" style="width:40px;height:40px;display:inline-flex;align-items:center;justify-content:center;color:var(--text-muted)"')}</div><p class="cap">Riordina: si trascina tenendo la maniglia (40px, nessun conflitto con lo scorrimento). "Fatto" esce.</p></div>
   <div><div class="frame phone">${drawer(drawerList())}<div class="overlay" style="inset:0"></div>
     <div class="sheetb"><div class="grab"></div><div class="sb" style="padding:4px 10px 8px">Ismark il Minore</div><div class="ml">Sposta in gruppo</div>
       <div class="mi">${ic('folder')}Barovia ${ic('check', '', 'margin-left:auto;color:var(--accent-primary)')}</div><div class="mi">${ic('folder')}Indagini</div><div class="mi">${ic('folder')}Senza gruppo</div><div class="mi">${ic('plus')}Nuovo gruppo…</div><div class="sep"></div><div class="mi d">${ic('bookmark')}Togli dai segnalibri</div></div></div>
     <p class="cap">Pressione lunga su una riga, o il suo ⋯: foglio dal basso con i gruppi e "Togli".</p></div>
  </div>`);

// --- 06 states ------------------------------------------------------------------
const f06 = page('06 · Stati: vuoto, caricamento, errore, visibilità',
  'Gli stati che il Tester controlla. L\'ultima coppia mostra lo stesso Player prima e dopo che il Master rende visibile un Documento (AC13): la riga compare al suo posto, nel suo gruppo, senza ricaricare.',
  `<div class="row">
   <div><div class="frame" style="width:340px;height:440px">${drawer(`<div class="empty">${ic('bookmarks', '', 'width:40px;height:40px')}<div style="margin-top:8px;color:var(--text-primary)">Nessun segnalibro</div><div class="xs" style="margin-top:4px">Tocca ${ic('bookmark', '', 'width:16px;height:16px;vertical-align:-3px')} su un Documento per ritrovarlo qui da ogni pagina della Stanza.</div></div>`)}</div><p class="cap">Vuoto (anche se esistono segnalibri nascosti: il messaggio è lo stesso).</p></div>
   <div><div class="frame" style="width:340px;height:440px">${drawer('<div class="skel" style="width:50%;height:18px"></div><div class="skel"></div><div class="skel"></div><div class="skel"></div><div class="skel" style="width:50%;height:18px;margin-top:20px"></div><div class="skel"></div>')}</div><p class="cap">Caricamento: righe segnaposto.</p></div>
   <div><div class="frame" style="width:340px;height:440px">${drawer(`<div class="err">Non è stato possibile caricare i segnalibri.<div style="margin-top:8px"><span class="btn" style="height:32px">Riprova</span></div></div>`)}</div><p class="cap">Errore di rete, con "Riprova".</p></div>
  </div>
  <div class="row" style="margin-top:32px">
   <div><div class="frame" style="width:340px;height:420px">${drawer(`<div class="grp">${gh('In evidenza dal Master', 1, { spot: true })}${bm('Il Tempio di Ambra', { tag: 'Luogo' })}</div><div class="grp">${gh('Barovia', 2)}${bm('Ireena Kolyana', { tag: 'PNG' })}${bm('Taverna Sangue di Vite', { tag: 'Luogo' })}</div>`)}</div><p class="cap"><b>Prima</b>: Madam Eva è in evidenza per questo Player, ma è "Solo Master". Non c'è nessuna traccia, e il contatore dice 1.</p></div>
   <div><div class="frame" style="width:340px;height:420px">${drawer(`<div class="grp">${gh('In evidenza dal Master', 2, { spot: true })}${bm('Madam Eva', { isNew: true, tag: 'PNG', cls: 'hover' })}${bm('Il Tempio di Ambra', { tag: 'Luogo' })}</div><div class="grp">${gh('Barovia', 2)}${bm('Ireena Kolyana', { tag: 'PNG' })}${bm('Taverna Sangue di Vite', { tag: 'Luogo' })}</div>`)}</div><p class="cap"><b>Dopo</b> il Reveal del Master: compare da sola, con il pallino "nuovo", anche a pannello aperto.</p></div>
  </div>`);

// --- index -----------------------------------------------------------------------
const files = { '01-placement.html': f01, '02-panel-desktop.html': f02, '03-actions.html': f03, '04-spotlight-master.html': f04, '05-phone.html': f05, '06-states.html': f06 };
for (const [n, html] of Object.entries(files)) fs.writeFileSync(path.join(out, n), html);
fs.writeFileSync(path.join(out, 'index.html'), page('#450 Segnalibri: mockup v1', 'UI/UX Designer, 2026-12-14. Colori, font e raggi da context/ui-context.md. Testi in italiano.',
  `<div class="card" style="max-width:700px">${Object.keys(files).map((n) => `<div style="padding:6px 0"><a href="${n}">${n}</a></div>`).join('')}</div>`));
console.log('ok', Object.keys(files).length + 1, 'files');
