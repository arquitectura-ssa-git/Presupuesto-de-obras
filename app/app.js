/* Presupuesto de Obra – maqueta funcional.
   Modelo encadenado: insumos/jornales → análisis de precios (APU) → cómputo → presupuesto →
   plan de trabajo + curva de inversión → contratos por rubro → mediciones y certificados → compras. */
{
const KEY = 'pdo-v1';
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmM = new Intl.NumberFormat('es-AR', {style:'currency', currency:'ARS', maximumFractionDigits:0});
const fmM2 = new Intl.NumberFormat('es-AR', {style:'currency', currency:'ARS', maximumFractionDigits:2});
const fmQ = new Intl.NumberFormat('es-AR', {maximumFractionDigits:2});
const money = n => fmM.format(Math.round(n || 0));
const money2 = n => fmM2.format(n || 0);
/* Descargas: en el visor de Claude se usa la capacidad "downloads"; abierta como archivo local, un enlace normal. */
let DL = null, DLp = null;
const usarDescargas = () => DLp ||= (async () => { try { if (window.claude?.use) DL = await Promise.race([window.claude.use('downloads'), new Promise(r => setTimeout(() => r(null), 5000))]); } catch (e) { DL = null; } return DL; })();
try { usarDescargas(); } catch (e) {}
const nombreArchivo = n => n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[–—]/g, '-').replace(/°/g, '').replace(/[^\w .,()-]/g, '').replace(/\s+/g, ' ').trim();
async function guardarArchivo(nombre, data) {
  nombre = nombreArchivo(nombre);
  const D = DL || await usarDescargas();
  if (D) { try { await D.save({filename:nombre, data}); toast(`Guardado: ${nombre}`); } catch (e) { toast(e?.code === 'declined' ? 'Descarga cancelada.' : e?.code === 'rate_limited' ? 'Esperá un momento y volvé a intentar.' : 'No se pudo descargar el archivo en esta vista.'); } return; }
  try { const a = document.createElement('a'); a.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data])); a.download = nombre; document.body.appendChild(a); a.click(); a.remove(); toast(`Descargado: ${nombre}`); }
  catch (err) { toast('La descarga no está disponible en esta vista.'); }
}
/* PDF del documento en pantalla, generado en el navegador (html2pdf, en vendor/) */
let PDFlib = null;
async function generarPdf(nombre) {
  const el = document.querySelector('article.doc'); if (!el) return;
  let caja = null; toast('Generando PDF…');
  try {
    PDFlib ||= new Promise((ok, ko) => { const sc = document.createElement('script'); sc.src = 'vendor/html2pdf.bundle.min.js'; sc.onload = ok; sc.onerror = () => { PDFlib = null; ko(new Error('lib')); }; document.head.appendChild(sc); });
    await PDFlib;
    // copia del documento arriba a la izquierda, fuera de la vista, para que no la corte la barra lateral ni el desplazamiento
    caja = document.createElement('div'); caja.style.cssText = 'position:absolute;left:0;top:0;width:718px;max-width:718px;margin:0;padding:0;transform:none;background:#fff;z-index:-1';
    const cl = el.cloneNode(true); cl.classList.add('pdf'); caja.appendChild(cl); document.body.appendChild(caja);
    const y0 = window.scrollY; window.scrollTo(0, 0);
    const blob = await window.html2pdf().set({margin:[10, 10, 12, 10], image:{type:'jpeg', quality:0.95}, html2canvas:{scale:2, backgroundColor:'#ffffff', scrollX:0, scrollY:0, onclone:d => { for (const e of [d.documentElement, d.body]) { e.style.overflow = 'hidden'; e.style.scrollbarWidth = 'none'; } }},
      jsPDF:{unit:'mm', format:'a4', orientation:'portrait'}, pagebreak:{mode:['css', 'legacy'], avoid:['tr', 'h2', 'h3', '.fig-n', '.chart', '.firmas', 'li']}}).from(cl).outputPdf('blob');
    caja.remove(); window.scrollTo(0, y0);
    await guardarArchivo(nombre, blob);
  } catch (e) { caja?.remove(); toast('No se pudo generar el PDF. Probá con Descargar Excel o abrí la app desde el archivo.'); }
}
const qty = n => fmQ.format(n || 0);
const pct = (n, d = 1) => ((n || 0) * 100).toLocaleString('es-AR', {maximumFractionDigits:d, minimumFractionDigits:d}) + ' %';
const inNum = n => (n === '' || n == null) ? '' : Number(n).toLocaleString('es-AR', {maximumFractionDigits:4, useGrouping:false});
const parseNum = s => { s = String(s).trim().replace(/\s|\$|%/g, ''); if (!s) return 0; if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); const n = parseFloat(s); return isFinite(n) ? n : 0; };
const sum = a => a.reduce((x, y) => x + (y || 0), 0);
const pDate = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const fDate = s => s ? pDate(s).toLocaleDateString('es-AR', {day:'2-digit', month:'2-digit', year:'numeric'}) : '';
const addDays = (s, n) => { const d = pDate(s); d.setDate(d.getDate() + n); return iso(d); };
const today = () => iso(new Date());
const MESES = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
const addMonths = (s, n) => { const d = pDate(s); const day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + n); d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); return iso(d); };
/* Período del plan: semanas o meses */
const isMes = o => o.periodo === 'mes';
/* Plazos de contratos y órdenes: días corridos, quincenas (15 días) o meses calendario */
const PLAZO_U = {dias:['día', 'días'], quincenas:['quincena', 'quincenas'], meses:['mes', 'meses']};
const plazoFin = x => { const n = +x.plazoDias || 0, u = x.plazoU || 'dias'; return u === 'meses' ? addMonths(x.fecha, n) : addDays(x.fecha, u === 'quincenas' ? n * 15 : n); };
const plazoTxt = x => { const n = +x.plazoDias || 0, u = PLAZO_U[x.plazoU || 'dias']; return `${qty(n)} ${n === 1 ? u[0] : u[1]}${(x.plazoU || 'dias') === 'dias' ? ' corridos' : ''}`; };
const plazoIn = (path, x) => `<label class="f">Plazo<span style="display:flex;gap:6px">${numIn(path + '.plazoDias', x.plazoDias)}<select data-set="${path}.plazoU" data-t="text" aria-label="Unidad del plazo">${Object.entries(PLAZO_U).map(([k, v]) => `<option value="${k}" ${(x.plazoU || 'dias') === k ? 'selected' : ''}>${v[1][0].toUpperCase() + v[1].slice(1)}</option>`).join('')}</select></span><span class="small">vence ${fDate(plazoFin(x))}</span></label>`;
const isQui = o => o.periodo === 'quincena';
const pIni = (o, w) => isMes(o) ? addMonths(o.inicio, w) : addDays(o.inicio, w * (isQui(o) ? 14 : 7));
const pIdx = (o, fecha) => { let w = 0; while (w < 400 && pIni(o, w + 1) <= fecha) w++; const a = pDate(pIni(o, w)), b = pDate(pIni(o, w + 1)); return w + Math.max(0, (pDate(fecha) - a) / (b - a)); };
const pL = o => isMes(o) ? {c:'M', uno:'Mes', pl:'meses', adj:'mensual', por:'por mes'} : isQui(o) ? {c:'Q', uno:'Quincena', pl:'quincenas', adj:'quincenal', por:'por quincena'} : {c:'S', uno:'Semana', pl:'semanas', adj:'semanal', por:'por semana'};
function cambiarPeriodo(o, nuevo) {
  if ((o.periodo || 'semana') === nuevo) return;
  const viejo = {...o}, fin = pDate(pIni(viejo, viejo.semanas));
  o.periodo = nuevo;
  let n = 1; while (pDate(pIni(o, n)) < fin && n < 400) n++;
  const dias = (a, b) => (pDate(b) - pDate(a)) / 864e5;
  o.items.forEach(it => {
    const np = Array(n).fill(0);
    (it.plan || []).forEach((v, w) => { if (!v) return; const a = pIni(viejo, w), b = pIni(viejo, w + 1), tot = dias(a, b);
      for (let j = 0; j < n; j++) { const x = pIni(o, j) > a ? pIni(o, j) : a, y = pIni(o, j + 1) < b ? pIni(o, j + 1) : b; const d = dias(x, y); if (d > 0) np[j] += v * d / tot; } });
    it.plan = np.map(v => Math.round(v * 1e4) / 1e4);
  });
  o.semanas = n;
}

/* ---------- Estado inicial a partir de las planillas ---------- */
const INDICES_AYC = [ // Valor m² de construcción, revista AyC Tucumán nov-2026 (referencia para redeterminación)
  ['2025-08',1545603],['2025-09',1571997],['2025-10',1609629],['2025-11',1647504],['2025-12',1691604],
  ['2026-01',1721474],['2026-02',1760235],['2026-03',1799970],['2026-04',1856103],['2026-05',1898806],
  ['2026-06',1940783],['2026-07',1989150],['2026-08',2075374],['2026-09',2177495],['2026-10',2177795]];

function planUniforme(W, a, b) { const p = Array(W).fill(0); const n = b - a + 1; for (let w = a; w <= b; w++) p[w - 1] = Math.round(1e4 / n) / 1e4; const d = 1 - sum(p); p[b - 1] = Math.round((p[b - 1] + d) * 1e4) / 1e4; return p; }

function fromSeed() {
  const R = window.SEED_RAW;
  const s = {
    params: {...R.params, anticipoCompraDias: 7},
    jornales: [...R.jornales.map(j => ({...j, cs:true})), {...MOC}],
    insumos: R.insumos.map(i => ({...i})),
    apus: R.apus.map(a => JSON.parse(JSON.stringify(a))),
    pliego: R.pliego,
    indices: INDICES_AYC.map(([mes, valor]) => ({mes, valor})),
    obras: [], obraId: 'prc', ui: {}
  };
  // Obra 1: Casa PRC (planilla de certificados 00–07)
  const W = 28;
  const rangos = {'1':[1,2],'2':[1,4],'3':[6,20],'5':[14,22],'8':[16,24],'9':[20,26],'10':[20,28],'11':[18,24],'29':[1,28],'30':[1,10],'31':[2,12],'32':[12,14]};
  const prc = {
    id:'prc', nombre:'Casa PRC – Country San Pablo', etapa:'1° etapa', comitente:'Comitente Casa PRC',
    ubicacion:'Country San Pablo, Tucumán', sup:506.76, fechaPresu:'2026-07-01', inicio:'2026-08-17', semanas:W,
    rubros: R.raw.rubrosPRC.map(r => ({...r})),
    items: R.raw.itemsPRC.map(i => ({...i, apu:null, plan: planUniforme(W, ...(rangos[i.rubro] || [1, W]))})),
    contratos: [{id:'C1', nombre:'Contrato de mano de obra – 1° etapa', contratista:'Contratista principal', cuit:'', tipo:'MO',
      rubros: R.raw.rubrosPRC.map(r => r.cod), fondoReparo:0.05, anticipo:0, plazoDias:196, fecha:'2026-08-17',
      modalidad:'Unidad de medida', pago:'Certificados quincenales por avance medido, pago a 7 días de aprobado.',
      redet:{activa:false, base:'2026-08'}}],
    certificados: R.raw.certificados.map(c => ({...c, actualizacion:0})),
    ordenes: [{n:1, contrato:'C1', fecha:'2026-11-23', titulo:'Vigas y losa nivel ±0,00 a 3,30',
      items:['3.8','3.10'], plazoDias:21, obs:'Ejemplo de orden de trabajo generada desde el contrato.'}],
    compras:{}, gastos:{}, specs:{},
    obs:['Contrato de mano de obra: los materiales los provee el comitente.','Precios sin IVA.','Planilla de certificados original: 07_CONTRATISTA CERTIF N°07_201126.xlsx'],
    planEjemplo:true
  };
  // Obras 2 y 3: hoja "Presupuesto OPC3 PB" del análisis de precios
  const desdePlanilla = (id, nombre, raw, inicio, obs) => {
    const rubros = []; const rIdx = {};
    const items = raw.map(r => {
      const k = r.rubro.toLowerCase();
      if (!rIdx[k]) { rIdx[k] = String(rubros.length + 1); rubros.push({cod:rIdx[k], nombre:r.rubro}); }
      return {rubro:rIdx[k], desc:r.desc, u:r.u, q:r.q, apu:r.apu, pumat:0, pumo:0, plan:r.plan.map(Number)};
    });
    const cnt = {};
    items.sort((a, b) => a.rubro - b.rubro).forEach(it => { cnt[it.rubro] = (cnt[it.rubro] || 0) + 1; it.cod = `${it.rubro}.${cnt[it.rubro]}`; });
    return {id, nombre, etapa:'', comitente:'Cliente', ubicacion:'San Miguel de Tucumán', sup:0, fechaPresu:inicio, inicio, semanas:3,
      rubros, items, contratos:[], certificados:[], ordenes:[], compras:{}, gastos:{}, specs:{}, obs};
  };
  const obsBano = ['Los precios no incluyen IVA.','Los precios incluyen materiales y mano de obra.','Plazo de entrega: 21 días.','Se unifican los baños existentes.'];
  const bano = desdePlanilla('bano', 'Reforma de baños – Opción 1', R.raw.obraBano, '2021-08-30', obsBano);
  for (const [apu, g] of Object.entries(R.gastosBano)) {
    const it = bano.items.find(i => i.apu == apu); if (!it) continue;
    bano.gastos[it.cod] = {pic: g.pic ?? '', mat: g.comprado || 0, mo: g.mo || 0, estado: g.deposito === 'stock' ? 'En depósito' : (g.comprado ? 'Comprado' : '')};
  }
  const aa = desdePlanilla('aa', 'Mover cuarto de limpieza y AA – PB', R.raw.obraAA, '2021-09-13', ['Los precios no incluyen IVA.','Plazo de entrega: 21 días.']);
  s.obras.push(prc, bano, aa);
  return s;
}

let S; const hist = [];
function load() {
  try { const t = localStorage.getItem(KEY); if (t) { const v = JSON.parse(t); if (v && v.obras) return v; } } catch (e) {}
  return fromSeed();
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
function snapshot() { hist.push(JSON.stringify(S)); if (hist.length > 40) hist.shift(); }
function commit() { save(); queueRender(); }
function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), 2600); }

/* ---------- Cálculo ---------- */
const O = () => S.obras.find(o => o.id === S.obraId) || S.obras[0];
const OI = () => S.obras.indexOf(O());
const insIdx = () => Object.fromEntries(S.insumos.map(i => [i.cod, i]));
const apuIdx = () => Object.fromEntries(S.apus.map(a => [String(a.id), a]));
const jornalHora = j => (j?.basico || 0) * (1 + (j?.cs === false ? 0 : (S.params.cargasSociales || 0)));
const MOC = {cod:'MOC', desc:'Mano de obra contratista (presupuesto global)', u:'gl', basico:0, cs:false};
function generalesDesde(o) { // un certificado general por cada fecha de certificación existente
  const fs = [...new Set(o.certificados.map(c => c.fecha))].sort();
  return fs.map((f, k) => ({n:k, desde:k ? addDays(fs[k - 1], 1) : o.inicio, hasta:f, honorarios:0}));
}
function migrar(s) { s.obras.forEach(o => { if (!o.generales) o.generales = generalesDesde(o); o.indCliente ||= {general:1, rubros:{}, items:{}}; o.contratos.forEach(c => { if (c.indice == null) c.indice = 1; c.indItems ||= {}; }); }); s.jornales.forEach(j => { if (j.cs == null) j.cs = true; if (!j.u) j.u = 'hs'; }); if (!s.jornales.some(j => j.cod === 'MOC')) s.jornales.push({...MOC}); aplicarCatalogo(s); return s; }
/* Catálogo: análisis del cuadernillo de incidencias, mano de obra por tarea y referencias de la revista AyC, precios de internet a aprobar */
function aplicarCatalogo(s) {
  const C = window.CATALOGO; if (!C || (s.catalogo?.version || 0) >= C.version) return;
  const II = Object.fromEntries(s.insumos.map(i => [i.cod, i]));
  // versión 3: el hierro va en barras de 12 m (antes ml)
  s.insumos.filter(i => /^HB\d/.test(i.cod) && i.u === 'ml').forEach(i => { i.u = 'barra'; i.pres = 1; i.pu *= 12; if (i.prop) { i.prop.pu *= 12; i.prop.anterior = (i.prop.anterior || 0) * 12; } const n = C.insumos.find(x => x.cod === i.cod); if (n) i.desc = n.desc; });
  C.insumos.forEach(n => { if (!II[n.cod]) s.insumos.push(n.prop ? {...n, pu:n.prop.pu, prop:{...n.prop, anterior:0}} : JSON.parse(JSON.stringify(n))); });
  for (const [cod, p] of Object.entries(C.existentes)) { const i = II[cod]; if (i && !i.prop && !i.aprob && !s.catalogo) { i.prop = {...p, anterior:i.pu}; i.pu = p.pu; } }
  for (const [cod, p] of Object.entries(C.jornales)) { const j = s.jornales.find(x => x.cod === cod); if (j && !j.prop && !j.aprob && !s.catalogo) { j.prop = {...p, anterior:j.basico}; j.basico = p.pu; } }
  const ids = new Set(s.apus.map(a => String(a.id)));
  C.apus.forEach(a => { if (!ids.has(String(a.id))) return s.apus.push(JSON.parse(JSON.stringify(a)));
    // versión 2: el hierro en kg pasa a barras por diámetro (ml) en los análisis del cuadernillo ya cargados
    const x = s.apus.find(y => String(y.id) === String(a.id)), nuevas = a.mat.filter(l => /^HB/.test(l.cod));
    if (a.arm && !x.arm) { const k = x.mat.findIndex(l => l.cod === C.hierroKg || /^HB/.test(l.cod)); x.mat = x.mat.filter(l => l.cod !== C.hierroKg && !/^HB/.test(l.cod)); x.mat.splice(k < 0 ? x.mat.length : k, 0, ...nuevas.map(l => ({...l}))); x.arm = JSON.parse(JSON.stringify(a.arm)); x.kgCuad = a.kgCuad; }
  });
  // versión 6: el APU de cubierta de panel suma el flete global del proveedor
  { const x = s.apus.find(y => y.id === 'SSA CUB-PANEL'), a = C.apus.find(y => y.id === 'SSA CUB-PANEL'); if (x && a && !x.mat.some(l => l.cod === 'FLETEPANEL')) { x.mat.push({cod:'FLETEPANEL', cc:a.mat.find(l => l.cod === 'FLETEPANEL').cc}); x.desc = a.desc; } }
  // versión 9: se quitan los análisis por tarea AyC de la v8 (confusos), salvo los ya usados en algún cómputo
  { const usados = new Set(s.obras.flatMap(o => o.items.map(it => String(it.apu)))); s.apus = s.apus.filter(a => !(/^AYC\d+$/.test(String(a.id)) && a.origen?.startsWith('Revista AyC') && !usados.has(String(a.id)))); }
  const js = new Set(s.jornales.map(j => j.cod));
  C.tareas.forEach(t => { if (!js.has(t.cod)) s.jornales.push({cod:t.cod, desc:t.desc, u:t.u, basico:t.pu, cs:false, grupo:t.grupo || 'AyC', rubro:t.rubro}); });
  s.refAyC = C.ref; s.fuentes = C.fuentes; s.catalogo = {version:C.version, fecha:C.fecha, nuevo:!s.catalogo};
}
const pendientes = () => [...S.insumos.filter(i => i.prop).map(x => ({x, t:'ins'})), ...S.jornales.filter(j => j.prop).map(x => ({x, t:'jor'}))];
const pendDe = (t, cod) => (t === 'jor' ? S.jornales : S.insumos).find(x => x.cod === cod);
function aprobarPrecio(x, como = 'aprobado') { x.aprob = {fecha:today(), fuente:x.prop.fuente, como}; delete x.prop; }
function rechazarPrecio(x, t) { if (t === 'jor') x.basico = x.prop.anterior; else x.pu = x.prop.anterior; delete x.prop; }
const fuenteTxt = p => { const f = S.fuentes?.[p.fuente] || {}; return f.url ? `<a href="${esc(f.url)}" target="_blank" rel="noopener">${esc(f.nombre)}</a>` : esc(f.nombre || p.fuente || ''); };
const tagPend = x => x.prop ? ` <span class="tag warn" title="Precio de internet a aprobar">${x.prop.fuente === 'E' ? 'estimado · ' : ''}a aprobar</span>` : '';
function panelPendientes() {
  const L = pendientes(); if (!L.length) return '';
  const nE = L.filter(({x}) => x.prop.fuente === 'E').length, f = S.ui.fPend || 'todos';
  const vis = L.filter(({x}) => f === 'todos' || (f === 'E') === (x.prop.fuente === 'E'));
  const btn = (v, l) => `<button type="button" class="ghost" data-act="fPend" data-v="${v}" aria-pressed="${f === v}">${l}</button>`;
  return `<section class="panel pend" id="pendientes"><h3>Precios a aprobar <span class="tag warn">${L.length}</span></h3>
    <p class="small">La revista AyC nov-2026 publica mano de obra por tarea, pero no precios de materiales ni jornales por hora: esos se buscaron en internet el ${fDate(S.catalogo?.fecha)}. Ya se usan en los análisis; los presupuestos bloqueados no cambian. Todos sin IVA (los publicados con IVA se dividieron por 1,21). <b>${nE} son estimados</b> a partir de materiales parecidos: conviene revisarlos primero. Si corregís un precio queda aprobado con tu valor; si rechazás, vuelve el precio anterior (los insumos nuevos quedan en $ 0).</p>
    <div class="tools" style="margin:8px 0">${btn('todos', `Todos (${L.length})`)}${btn('web', `Con fuente web (${L.length - nE})`)}${btn('E', `Estimados (${nE})`)}
      <button type="button" data-act="aprobVis">Aprobar los ${vis.length} que se ven</button></div>
    <div class="scroll" style="max-height:50vh"><table><thead><tr><th>Insumo o jornal</th><th>U.</th><th class="n">Anterior</th><th class="n">Propuesto sin IVA</th><th>Fuente</th><th></th></tr></thead><tbody>
    ${vis.map(({x, t}) => `<tr><td>${esc(x.desc)}${x.prop.nota ? `<br><span class="small mute">${esc(x.prop.nota)}</span>` : ''}</td><td>${esc(x.u || '')}</td>
      <td class="n">${x.prop.anterior ? money2(x.prop.anterior) : '<span class="mute">nuevo</span>'}</td>
      <td class="n"><input class="num" data-act="pendPu" data-t2="${t}" data-cod="${esc(x.cod)}" inputmode="decimal" value="${esc(inNum(t === 'jor' ? x.basico : x.pu))}" aria-label="Precio de ${esc(x.desc)}"></td>
      <td class="small">${x.prop.fuente === 'E' ? '<span class="tag warn">estimado</span> ' : ''}${fuenteTxt(x.prop)}</td>
      <td style="white-space:nowrap"><button type="button" class="ghost" data-act="aprobPend" data-t2="${t}" data-cod="${esc(x.cod)}">Aprobar</button> <button type="button" class="ghost" data-act="rechPend" data-t2="${t}" data-cod="${esc(x.cod)}">Rechazar</button></td></tr>`).join('')}
    </tbody></table></div></section>`;
}
const factorK = () => { const P = S.params; return (1 + P.gg) * (1 + P.gf) * (1 + P.beneficio) * (1 + P.impuestos); };

/* Armadura en barras de 12 m: m de barra por ml × 1,05 (empalmes) ÷ 12 × 1,03 (desperdicio); por m³ ÷ sección */
const KGM = {6:0.222, 8:0.395, 10:0.617, 12:0.888, 16:1.578, 20:2.466, 25:3.853};
const mPorMl = l => l.t === 'long' ? +l.n || 0 : l.t === 'est' ? (+l.largo || 0) / (+l.sep || 1) : (+l.ancho || 1) / (+l.sep || 1);
const barrasMl = l => mPorMl(l) * 1.05 / 12 * 1.03;
const divArm = a => { const u = normU(a.u); return u === 'm3' ? (a.arm.b * a.arm.h || 1) : u === 'm2' ? (a.arm.b || 1) : 1; };
function aplicarArmadura(a) {
  const por = {}; a.arm.lin.forEach(l => { por[l.d] = (por[l.d] || 0) + barrasMl(l); });
  const k = a.mat.findIndex(l => /^HB\d/.test(l.cod)); a.mat = a.mat.filter(l => !/^HB\d/.test(l.cod));
  const div = divArm(a), nuevas = Object.entries(por).filter(([, b]) => b > 0).map(([d, b]) => ({cod:'HB' + String(d).padStart(2, '0'), cc:Math.round(b / div * 1000) / 1000}));
  a.mat.splice(k < 0 ? a.mat.length : k, 0, ...nuevas);
}
function panelArmadura(a, k) {
  if (!a.arm) return `<p class="small mute"><button type="button" class="ghost" data-act="addArm" data-k="${k}">Calcular hierro en barras para este análisis</button></p>`;
  const R = a.arm, div = divArm(a), u = normU(a.u), P = `apus.${k}.arm`;
  const sel = (j, l) => `<select data-set="${P}.lin.${j}.t" aria-label="Tipo"><option value="long">Longit.</option><option value="est" ${l.t === 'est' ? 'selected' : ''}>Estribos</option><option value="malla" ${l.t === 'malla' ? 'selected' : ''}>Malla</option></select>`;
  const dSel = (j, l) => `<select data-set="${P}.lin.${j}.d" data-t="num" aria-label="Diámetro">${Object.keys(KGM).map(d => `<option value="${d}" ${+d === +l.d ? 'selected' : ''}>Ø${d}</option>`).join('')}</select>`;
  const dato = (j, l) => l.t === 'long' ? `${numIn(`${P}.lin.${j}.n`, l.n)} barras` : l.t === 'est' ? `largo ${numIn(`${P}.lin.${j}.largo`, l.largo)} m c/ ${numIn(`${P}.lin.${j}.sep`, l.sep)} m` : `c/ ${numIn(`${P}.lin.${j}.sep`, l.sep)} m en ${numIn(`${P}.lin.${j}.ancho`, l.ancho ?? 1)} m de ancho`;
  const kg = sum(R.lin.map(l => barrasMl(l) * 12 * KGM[l.d])) / div;
  return `<div class="panel soft arm" style="margin-top:12px"><h3 style="margin-top:0">Armadura en barras de 12 m</h3>
    <p class="small">${esc(R.nota || '')}</p>
    <div class="grid-f" style="grid-template-columns:repeat(3,minmax(0,1fr));max-width:640px"><label class="f">${u === 'm3' || u === 'm2' ? 'Ancho b (m)' : 'b (m)'}${numIn(`${P}.b`, R.b)}</label><label class="f">${u === 'm3' ? 'Alto / espesor h (m)' : 'h (m)'}${numIn(`${P}.h`, R.h)}</label><label class="f">Descripción<input class="txt" data-set="${P}.nota" value="${esc(R.nota || '')}"></label></div>
    <div class="scroll"><table><thead><tr><th>Tipo</th><th>Ø</th><th>Datos</th><th class="n">m/ml</th><th class="n">Barras/ml</th><th class="n">Barras/${esc(a.u)}</th><th class="n">kg/${esc(a.u)}</th><th></th></tr></thead><tbody>
    ${R.lin.map((l, j) => `<tr><td>${sel(j, l)}</td><td>${dSel(j, l)}</td><td style="white-space:nowrap">${dato(j, l)}</td><td class="n">${qty(mPorMl(l))}</td><td class="n">${qty(barrasMl(l))}</td><td class="n">${qty(barrasMl(l) / div)}</td><td class="n">${qty(barrasMl(l) * 12 * KGM[l.d] / div)}</td><td><button class="ghost" data-act="delArm" data-k="${k}" data-j="${j}" aria-label="Quitar">×</button></td></tr>`).join('')}
    <tr class="tot"><td colspan="6">Total de hierro (control de cuantía)${a.kgCuad ? ` · el cuadernillo indica ${qty(a.kgCuad)} kg por ${esc(a.u)}` : ''}</td><td class="n">${qty(kg)}${a.kgCuad ? ` <span class="tag ${Math.abs(kg / a.kgCuad - 1) > 0.25 ? 'warn' : 'ok'}">${kg >= a.kgCuad ? '+' : ''}${pct(kg / a.kgCuad - 1, 0)}</span>` : ''}</td><td></td></tr>
    </tbody></table></div>
    <p class="small mute">Longitudinales: cantidad de barras × 1 m. Estribos: (perímetro + ganchos) ÷ separación. Se suma 5 % por empalmes, se pasa a barras de 12 m y se agrega 3 % de desperdicio${u === 'm3' ? '; por m³ se divide por la sección b × h' : ''}. Las barras se cargan solas en los materiales del análisis.
    <button type="button" class="ghost" data-act="addArmLin" data-k="${k}">Agregar armadura</button></p></div>`;
}
function apuCalc(a, II = insIdx()) {
  const P = S.params, inc = P.incremento || 1, iM = inc * (P.incMat || 1), iO = inc * (P.incMO || 1);
  const J = Object.fromEntries(S.jornales.map(j => [j.cod, j]));
  const mat = a.mat.map(l => { const i = II[l.cod]; const pu = (i?.pu || 0) * iM; return {...l, desc:i?.desc || l.cod, u:i?.u || '', pu, parc:pu * l.cc}; });
  const mo = a.mo.map(l => { const j = J[l.cod], i = j ? null : II[l.cod]; const pu = (j ? jornalHora(j) : (i?.pu || 0)) * iO; return {...l, desc:j?.desc || i?.desc || l.cod, u:j ? (j.u || 'hs') : (i?.u || ''), pu, parc:pu * l.cc, sinCargas:j ? j.cs === false : true}; });
  const eq = sum(a.eq.map(e => e.monto * inc));
  const cm = sum(mat.map(l => l.parc)), cmo = sum(mo.map(l => l.parc)), costo = cm + cmo + eq;
  const g = costo * P.gg, f = (costo + g) * P.gf, b = (costo + g + f) * P.beneficio, t = (costo + g + f + b) * P.impuestos;
  const k = factorK();
  return {mat, mo, eq, cm, cmo, costo, g, f, b, t, k, pu:costo + g + f + b + t, pumat:cm * k, pumo:(cmo + eq) * k};
}
function precioItem(it, A, II) {
  if (it.apu != null && A[String(it.apu)]) { const c = apuCalc(A[String(it.apu)], II); return {pumat:c.pumat, pumo:c.pumo, pu:c.pu, desdeApu:true}; }
  return {pumat:it.pumat || 0, pumo:it.pumo || 0, pu:(it.pumat || 0) + (it.pumo || 0), desdeApu:false};
}
function presu(o = O(), libre = false) {
  const A = apuIdx(), II = insIdx(), B = libre ? null : {...(o.bloqueo?.precios || {}), ...Object.assign({}, ...(o.adicionales || []).filter(a => a.aprobado).map(a => a.precios || {}))};
  const rows = o.items.map(it => { let p = B?.[it.cod] ? {...B[it.cod], pu:B[it.cod].pumat + B[it.cod].pumo, desdeApu:it.apu != null} : precioItem(it, A, II); if (o.soloMO && !B?.[it.cod]) p = {...p, pumat:0, pu:p.pumo}; return {it, ...p, parc:p.pu * (it.q || 0), parcMat:p.pumat * (it.q || 0), parcMo:p.pumo * (it.q || 0)}; });
  const total = sum(rows.map(r => r.parc));
  const porRubro = o.rubros.map(r => { const rr = rows.filter(x => x.it.rubro === r.cod); return {r, rows:rr, total:sum(rr.map(x => x.parc))}; }).filter(x => x.rows.length);
  const bRows = rows.filter(r => !r.it.adic), bTotal = sum(bRows.map(r => r.parc));
  const base = {rows:bRows, total:bTotal, porRubro:o.rubros.map(r => { const rr = bRows.filter(x => x.it.rubro === r.cod); return {r, rows:rr, total:sum(rr.map(x => x.parc))}; }).filter(x => x.rows.length)};
  const adic = (o.adicionales || []).map(a => { const rr = rows.filter(x => x.it.adic === a.n); return {a, rows:rr, total:sum(rr.map(x => x.parc))}; });
  return {rows, total, porRubro, base, adic, totalAdic:total - bTotal, mat:sum(rows.map(r => r.parcMat)), mo:sum(rows.map(r => r.parcMo)), iva:total * S.params.iva};
}
function plan(o = O(), cli = false) {
  const P = presu(o), W = o.semanas, pv = r => cli ? r.parc * coefCliente(o, r.it) : r.parc;
  const sem = Array(W).fill(0);
  P.rows.forEach(r => (r.it.plan || []).forEach((p, w) => { if (w < W) sem[w] += pv(r) * (p || 0); }));
  let ac = 0; const acum = sem.map(v => ac += v);
  const real = Array(W).fill(null); const certs = [];
  for (const c of o.contratos) for (const x of certChain(o, c)) certs.push(x);
  certs.sort((a, b) => a.cert.fecha < b.cert.fecha ? -1 : 1);
  let racc = 0; let puntos = certs.map(x => { racc += x.subtotal; const w = x.cert.fecha < o.inicio ? 0 : pIdx(o, x.cert.fecha); return {w, v:racc, cert:x.cert}; });
  // al comitente: avance acumulado de cada certificado general, a precios con índice
  if (cli) puntos = (o.generales || []).slice().sort((a, b) => a.n - b.n).map(g => ({w:g.hasta < o.inicio ? 0 : pIdx(o, g.hasta), v:generalCalc(o, g).avAcum, gen:g}));
  return {P, sem, acum, total:cli ? sum(P.rows.map(pv)) : P.total, puntos, real, cli, pv};
}
// Al comitente con materiales: mano de obra según el plan (precio al comitente) + materiales en el período en que se usan (con su fecha límite de compra)
function planMat(o = O()) {
  const P = presu(o), W = o.semanas, mo = Array(W).fill(0), mat = Array(W).fill(0), C = compras(o), porW = {};
  P.rows.forEach(r => (r.it.plan || []).forEach((p, w) => { if (w < W) mo[w] += r.pumo * (r.it.q || 0) * coefCliente(o, r.it) * (p || 0); }));
  C.forEach(x => { const w = Math.max(0, Math.min(W - 1, x.semana)); mat[w] += x.costo; (porW[w] ||= []).push(x); });
  const sem = mo.map((v, w) => v + mat[w]); let ac = 0; const acum = sem.map(v => ac += v);
  return {mo, mat, sem, acum, total:ac, totMo:sum(mo), totMat:sum(mat), porW, C, puntos:[], antes:C.filter(x => x.comprarAntes < o.inicio).length};
}
function planMatHtml(o, doc) {
  const M = planMat(o), W = o.semanas;
  return `<div class="chart" data-chart="curva" data-modo="mat"></div>
  <div class="legend"><span><i style="background:var(--plan)"></i>Mano de obra prevista</span><span><i style="background:var(--brick)"></i>Compras de materiales</span><span><i style="background:var(--plan);height:2px"></i>Acumulado total</span></div>
  ${doc ? '' : `<div class="figs"><div class="fig-n"><div class="l">Mano de obra</div><div class="v">${money(M.totMo)}</div><div class="d">según el plan, a precio al comitente</div></div><div class="fig-n"><div class="l">Materiales</div><div class="v">${money(M.totMat)}</div><div class="d">${M.C.length} materiales, precio estimado de compra</div></div><div class="fig-n"><div class="l">Total previsto</div><div class="v">${money(M.total)}</div><div class="d">sin IVA</div></div></div>`}
  ${M.antes ? `<p class="small">${M.antes} materiales hay que comprarlos antes del inicio de obra (${S.params.anticipoCompraDias} días de anticipación): figuran en ${pL(o).uno.toLowerCase()} 1, junto con su fecha de compra.</p>` : ''}
  <h2>Desembolsos ${pL(o).por}</h2><table><thead><tr><th>${pL(o).uno}</th><th>Desde</th><th class="n">Mano de obra</th><th class="n">Materiales</th><th class="n">Total</th><th class="n">Acumulado</th><th class="n">% acum.</th></tr></thead><tbody>
  ${M.sem.map((v, w) => `<tr><td>${w + 1}</td><td>${fDate(pIni(o, w))}</td><td class="n">${M.mo[w] ? money(M.mo[w]) : ''}</td><td class="n">${M.mat[w] ? money(M.mat[w]) : ''}</td><td class="n">${money(v)}</td><td class="n">${money(M.acum[w])}</td><td class="n">${pct(M.total ? M.acum[w] / M.total : 0)}</td></tr>`).join('')}
  <tr class="tot"><td colspan="2">Total sin IVA</td><td class="n">${money(M.totMo)}</td><td class="n">${money(M.totMat)}</td><td class="n">${money(M.total)}</td><td></td><td></td></tr></tbody></table>
  <h2>Plan de compras de materiales</h2>${M.C.length ? `<table><thead><tr><th>Comprar antes del</th><th>Material</th><th class="n">Cantidad</th><th>U.</th><th class="n">Envases</th><th class="n">Costo estimado</th></tr></thead><tbody>
  ${Object.keys(M.porW).sort((a, b) => a - b).map(w => `<tr class="rub"><td colspan="5">${pL(o).uno} ${+w + 1} · uso desde ${fDate(pIni(o, +w))}</td><td class="n">${money(M.mat[w])}</td></tr>` + M.porW[w].sort((a, b) => a.comprarAntes < b.comprarAntes ? -1 : 1).map(x => `<tr><td>${fDate(x.comprarAntes)}</td><td>${esc(x.ins.desc)}</td><td class="n">${qty(x.q)}</td><td>${esc(x.ins.u)}</td><td class="n">${x.pres > 1 ? `${x.envases} × ${qty(x.pres)}` : ''}</td><td class="n">${money(x.costo)}</td></tr>`).join('')).join('')}
  </tbody></table>` : '<p class="small">Esta obra no genera materiales: vinculá análisis de precios a los ítems o agregá materiales a mano en Compras anticipadas.</p>'}
  <p class="small mute">La mano de obra sigue el plan de trabajo a precios al comitente. Los materiales salen de los análisis de precios y de los agregados a mano en Compras anticipadas. Se agrupan en el período en que se usan; la columna "Comprar antes del" indica la fecha límite (${S.params.anticipoCompraDias} días antes de su uso). Precio estimado sin IVA.</p>`;
}
function vistasPlan(o) { const v = S.ui.vistaPlan || 'obra', bt = (k, l) => `<button type="button" data-act="vistaPlan" data-v="${k}" class="${v === k ? '' : 'ghost'}" aria-pressed="${v === k}">${l}</button>`;
  return `<div class="tools" role="group" aria-label="Vista del plan" style="margin:4px 0 10px">${bt('obra', 'Obra (costo)')}${bt('cliente', 'Comitente (con índices)')}${bt('materiales', 'Comitente: mano de obra y materiales')}</div>`; }
function precioBase(c, r) { return c.tipo === 'MO' ? r.pumo : r.pu; }
function coefContrato(c, cod) { return c.indItems?.[cod] ?? c.indice ?? 1; }
function precioContrato(c, r) { return precioBase(c, r) * coefContrato(c, r.it.cod); }
function coefCliente(o, it) { const k = o.indCliente || {}; return k.items?.[it.cod] ?? k.rubros?.[it.rubro] ?? k.general ?? 1; }
const coefIn = (map, cod, v, ph) => `<input class="num coef" inputmode="decimal" data-act="coef" data-map="${map}" data-cod="${esc(cod)}" value="${v == null ? '' : inNum(v)}" placeholder="${ph == null ? '' : inNum(ph)}" aria-label="Índice ${esc(cod)}">`;
const coefTxt = k => Math.abs(k - 1) < 1e-9 ? 'sin ajuste' : k < 1 ? `${pct(1 - k, 1)} menos` : `${pct(k - 1, 1)} más`;
function contratoRows(o, c, P = presu(o)) { return P.rows.filter(r => c.rubros.includes(r.it.rubro)); }
function montoContrato(o, c, P) { return sum(contratoRows(o, c, P).map(r => precioContrato(c, r) * (r.it.q || 0))); }
function indiceMes(mes) { const xs = S.indices.filter(i => i.mes <= mes).sort((a, b) => a.mes < b.mes ? 1 : -1); return xs[0]?.valor || 0; }
function certChain(o, c) {
  const P = presu(o), rows = contratoRows(o, c, P), monto = montoContrato(o, c, P);
  const list = o.certificados.filter(x => x.contrato === c.id).sort((a, b) => a.n - b.n);
  let prev = {}, acumPesos = {}, anticipoDesc = 0, acumSub = 0, acumFondo = 0;
  const anticipoMonto = (c.anticipo || 0) * monto;
  return list.map((cert, k) => {
    let sub = 0, over = [];
    const lines = rows.map(r => {
      const cod = r.it.cod, q = r.it.q || 0;
      const pu = cert.precios?.[cod] ?? precioContrato(c, r);
      const acumQ = cert.medicion[cod] || 0, antQ = prev[cod] || 0, actQ = acumQ - antQ;
      const act = actQ * pu, ant = acumPesos[cod] || 0;
      if (acumQ - q > Math.max(1e-6, q * 1e-6)) over.push(cod);
      sub += act;
      return {r, cod, q, pu, antQ, actQ, acumQ, ant, act, acum:ant + act};
    });
    lines.forEach(l => { acumPesos[l.cod] = l.acum; });
    prev = cert.medicion;
    let redPct = cert.actualizacion || 0;
    if (c.redet?.activa) { const b = indiceMes(c.redet.base), v = indiceMes(cert.fecha.slice(0, 7)); redPct = b ? v / b - 1 : 0; }
    const red = sub * redPct, base = sub + red;
    const fondo = -base * (c.fondoReparo || 0);
    const desc = Math.min(anticipoMonto - anticipoDesc, (c.anticipo || 0) * sub);
    anticipoDesc += desc; acumSub += sub; acumFondo += fondo;
    return {cert, lines, subtotal:sub, redPct, red, fondo, anticipoDesc:-desc, saldoAnticipo:anticipoMonto - anticipoDesc,
      total:base + fondo - desc, acumSub, acumFondo, monto, over, ultimo:k === list.length - 1, contrato:c};
  });
}
function compras(o = O()) {
  const A = apuIdx(), II = insIdx(), m = {};
  for (const it of o.items) {
    const a = it.apu != null && A[String(it.apu)]; if (!a) continue;
    const w0 = (it.plan || []).findIndex(p => p > 0);
    for (const l of a.mat) {
      const i = II[l.cod]; if (!i) continue;
      const x = m[l.cod] ||= {ins:i, q:0, semana:9999, items:[]};
      x.q += l.cc * (it.q || 0); x.semana = Math.min(x.semana, w0 < 0 ? 0 : w0); x.items.push(it.cod);
    }
  }
  for (const e of o.comprasExtra || []) { const i = II[e.cod]; if (!i || !(e.q > 0)) continue; // materiales agregados a mano al pedido
    const x = m[e.cod] ||= {ins:i, q:0, semana:9999, items:[]}; x.q += +e.q; x.semana = Math.min(x.semana, +e.semana || 0); x.items.push('a mano'); }
  const inc = (S.params.incremento || 1) * (S.params.incMat || 1);
  return Object.values(m).map(x => {
    const pres = x.ins.pres > 0 ? x.ins.pres : 1;
    const necesidad = pIni(o, x.semana);
    return {...x, pres, envases:Math.ceil(x.q / pres - 1e-9), costo:x.q * x.ins.pu * inc, necesidad,
      comprarAntes:addDays(necesidad, -(S.params.anticipoCompraDias || 0)), estado:o.compras[x.ins.cod]?.estado || 'Pendiente'};
  }).sort((a, b) => a.semana - b.semana || b.costo - a.costo);
}

/* ---------- Alertas ---------- */
function alertas(o = O()) {
  const out = [], P = presu(o);
  const pW = pendientes(); if (pW.length) { const nE = pW.filter(({x}) => x.prop.fuente === 'E').length; out.push(['bad', `${pW.length} precios cargados desde internet esperan tu aprobación (${nE} son estimados). Revisalos en Insumos y jornales → Precios a aprobar.`]); }
  if (!S.params.cargasSociales) out.push(['warn', 'Las cargas sociales están en 0 %: los jornales de los análisis no incluyen cargas (la planilla original también). Revisalo en Insumos y jornales. La mano de obra contratista (MOC) no lleva cargas.']);
  const sinPrecio = P.rows.filter(r => !r.pu);
  if (sinPrecio.length) out.push(['warn', `${sinPrecio.length} ítems sin precio (${sinPrecio.slice(0, 4).map(r => r.it.cod).join(', ')}${sinPrecio.length > 4 ? '…' : ''}).`]);
  const malPlan = o.items.filter(i => i.q && sum(i.plan || []) > 0 && Math.abs(sum(i.plan || []) - 1) > 0.005), sinPlan = o.items.filter(i => i.q && !sum(i.plan || []));
  if (malPlan.length) out.push(['warn', `${malPlan.length} ítems con plan de trabajo que no suma 100 %.`]);
  if (sinPlan.length) out.push(['ok', `${sinPlan.length} ítems todavía sin cargar en el plan de trabajo.`]);
  for (const c of o.contratos) for (const x of certChain(o, c)) {
    if (x.over.length) out.push(['bad', `Certificado N° ${String(x.cert.n).padStart(2, '0')}: ítems por encima del 100 % (${x.over.join(', ')}).`]);
    if (x.cert.subtotalHoja != null && Math.abs(x.subtotal - x.cert.subtotalHoja) > 1)
      out.push(['bad', `Certificado N° ${String(x.cert.n).padStart(2, '0')}: la planilla original certificó ${money(x.cert.subtotalHoja)} y la medición encadenada da ${money(x.subtotal)} (diferencia ${money(x.cert.subtotalHoja - x.subtotal)}).`]);
  }
  if (!o.bloqueo && o.certificados.length) out.push(['warn', 'La obra ya tiene certificados y el presupuesto no está bloqueado: un cambio en insumos o análisis cambia los precios. Bloquealo en Cómputo y presupuesto.']);
  const pend = (o.adicionales || []).filter(a => !a.aprobado);
  if (pend.length) out.push(['warn', `Adicional${pend.length > 1 ? 'es' : ''} sin aprobar: ${pend.map(a => 'N° ' + String(a.n).padStart(2, '0')).join(', ')}. Sus precios siguen cambiando hasta aprobarlos.`]);
  const bajos = clienteFilas(o, P).flatMap(g => g.ls).filter(l => l.parcC > 0 && (l.parcC - l.costo) / l.parcC < 0.05);
  const K = o.indCliente || {}, sinInd = (K.general ?? 1) === 1 && !Object.keys(K.rubros || {}).length && !Object.keys(K.items || {}).length;
  if (sinInd) out.push(['warn', 'No hay índice de ajuste al comitente cargado: se certifica a precio de costo. Cargalo en Cómputo y presupuesto, vista Al comitente.']);
  else if (bajos.length) out.push(['warn', `${bajos.length} ítem${bajos.length > 1 ? 's' : ''} con margen al comitente menor al 5 % (${bajos.slice(0, 5).map(l => l.r.it.cod).join(', ')}${bajos.length > 5 ? '…' : ''}). Revisá los índices en Cómputo y presupuesto, vista Al comitente.`]);
  for (const c of o.contratos) { const b = sum(contratoRows(o, c, P).map(r => precioBase(c, r) * (r.it.q || 0))), m = montoContrato(o, c, P); if (b && m > b * 1.0001) out.push(['warn', `${c.nombre}: el contrato supera al presupuesto en ${money(m - b)} (${pct(m / b - 1, 1)}).`]); }
  const ext = o.items.filter(i => i.nota);
  if (ext.length) out.push(['warn', `Ítems ${ext.map(i => i.cod).join(' y ')}: la planilla los reinició a 0 % y los volvió a certificar. Se modelaron como ampliación de cómputo; confirmá que no sea un doble pago.`]);
  return out;
}

/* ---------- Vistas ---------- */
const views = {};
let observers = [];
function rotulo(o, titulo, extra = '', sinComitente = false) {
  return `<div class="rotulo"><div><span class="k">Obra</span><span class="t">${esc(o.nombre)}</span><br>${esc(o.ubicacion)}${o.etapa ? ' · ' + esc(o.etapa) : ''}</div>
  <div><span class="k">Documento</span><b>${esc(titulo)}</b>${extra ? '<br>' + extra : ''}</div>
  <div>${sinComitente ? '' : `<span class="k">Comitente</span>${esc(o.comitente)}<br>`}<span class="k">Fecha</span>${fDate(today())}</div></div>`;
}
function head(t, sub, tools = '') { return `<div class="head"><div><h1>${t}</h1>${sub ? `<p class="sub">${sub}</p>` : ''}</div><div class="tools no-print">${tools}</div></div>`; }
const P_ = (...k) => ['obras', OI(), ...k].join('.');
const numIn = (path, v, cls = 'num', extra = '') => `<input class="${cls}" inputmode="decimal" data-set="${path}" data-t="${cls === 'pct' ? 'pct' : 'num'}" value="${esc(cls === 'pct' ? inNum(Math.round((v || 0) * 1e6) / 1e4) : inNum(v))}" ${extra}>`;

views.inicio = () => {
  const o = O(), PL = plan(o), P = PL.P;
  const cs = o.contratos.flatMap(c => certChain(o, c));
  const certAcum = sum(cs.map(x => x.subtotal)), fondo = sum(cs.map(x => x.fondo));
  const contratado = sum(o.contratos.map(c => montoContrato(o, c, P)));
  const gastoReal = sum(Object.values(o.gastos).map(g => (g.mat || 0) + (g.mo || 0)));
  const al = alertas(o);
  const G = clienteFilas(o, P), venta = sum(G.map(g => g.total)), costo = sum(G.map(g => g.costo));
  const gens = (o.generales || []).map(g => generalCalc(o, g)), certCli = sum(gens.map(x => x.totalCliente)), costoCert = sum(gens.map(x => x.costo));
  const pend = P.adic.filter(x => !x.a.aprobado);
  return head(esc(o.nombre), `${esc(o.ubicacion)}${o.sup ? ` · ${qty(o.sup)} m²` : ''} · inicio ${fDate(o.inicio)} · ${o.semanas} ${pL(o).pl}`,
    `<button data-doc="presupuesto">Imprimir presupuesto</button><button class="ghost" data-doc="plan">Imprimir plan y curva</button><button data-doc="presupuesto" data-id="cliente">Presupuesto al comitente</button><button class="ghost" data-doc="plan" data-id="cliente">Plan y curva al comitente</button>`) +
  `<div class="figs">
    <div class="fig-n"><div class="l">Presupuesto sin IVA</div><div class="v">${money(P.total)}</div><div class="d">${o.sup ? money(P.total / o.sup) + ' por m²' : `con IVA ${money(P.total + P.iva)}`}</div></div>
    <div class="fig-n"><div class="l">Materiales / mano de obra</div><div class="v">${pct(P.total ? P.mat / P.total : 0, 0)} / ${pct(P.total ? P.mo / P.total : 0, 0)}</div><div class="d">${money(P.mat)} · ${money(P.mo)}</div></div>
    ${o.contratos.length ? `<div class="fig-n"><div class="l">Certificado acumulado</div><div class="v">${money(certAcum)}</div><div class="d">${pct(contratado ? certAcum / contratado : 0)} de ${money(contratado)} contratado</div></div>
    <div class="fig-n"><div class="l">Fondo de reparo retenido</div><div class="v">${money(-fondo)}</div><div class="d">${cs.length} certificados emitidos</div></div>` :
    `<div class="fig-n"><div class="l">Gasto real registrado</div><div class="v">${money(gastoReal)}</div><div class="d">${pct(P.total ? gastoReal / P.total : 0)} del presupuesto</div></div>`}
  </div>
  <h3 style="margin:18px 0 8px">Comitente y margen del estudio</h3>
  <div class="figs">
    <div class="fig-n"><div class="l">Presupuesto ${o.bloqueo ? 'base bloqueado' : 'base'}</div><div class="v">${money(P.base.total)}</div><div class="d">${o.bloqueo ? `bloqueado el ${fDate(o.bloqueo.fecha)}` : '<span style="color:var(--warn)">sin bloquear: sigue los precios vigentes</span>'}</div></div>
    <div class="fig-n"><div class="l">Adicionales</div><div class="v">${money(P.totalAdic)}</div><div class="d">${P.adic.length ? `${P.adic.length} adicional${P.adic.length > 1 ? 'es' : ''} · ${pct(P.base.total ? P.totalAdic / P.base.total : 0, 1)} sobre el base${pend.length ? ` · ${pend.length} a aprobar` : ''}` : 'sin adicionales'}</div></div>
    <div class="fig-n"><div class="l">Al comitente (con índices)</div><div class="v">${money(venta)}</div><div class="d">margen previsto ${money(venta - costo)} · ${pct(venta ? (venta - costo) / venta : 0, 1)}</div></div>
    ${gens.length ? `<div class="fig-n"><div class="l">Certificado al comitente</div><div class="v">${money(certCli)}</div><div class="d">${gens.length} certificados generales · diferencia real ${money(certCli - costoCert)} sobre lo certificado a contratistas</div></div>` : ''}
  </div>
  <div class="cols cols-21">
    <section><h3>Curva de inversión: plan${PL.puntos.length ? ' contra certificado' : ''}</h3>
      <div class="chart" data-chart="curva"></div>
      <div class="legend"><span><i style="background:var(--plan)"></i>Inversión ${pL(o).adj} planificada</span><span><i style="background:var(--plan);height:2px"></i>Acumulado plan</span>${PL.puntos.length ? '<span><i style="background:var(--brick)"></i>Acumulado certificado</span>' : ''}</div>
      ${o.planEjemplo ? '<p class="small mute">El plan de esta obra es un ejemplo armado por rubro; los certificados son los reales de la planilla.</p>' : ''}
    </section>
    <section><h3>Para revisar</h3>
      <ul class="alerts">${al.length ? al.map(([k, t]) => `<li class="${k}">${esc(t)}</li>`).join('') : '<li class="ok">Sin observaciones.</li>'}</ul>
      <h3 style="margin-top:18px">Incidencia por rubro</h3>
      ${P.porRubro.slice().sort((a, b) => b.total - a.total).slice(0, 8).map(x => `<div class="small" style="display:grid;grid-template-columns:minmax(0,9em) minmax(0,1fr) auto;gap:8px;align-items:center;margin:4px 0"><span>${esc(x.r.nombre)}</span><div class="bar plan" style="width:${P.total ? x.total / P.total * 100 : 0}%"></div><span class="n">${pct(P.total ? x.total / P.total : 0)}</span></div>`).join('')}
    </section>
  </div>`;
};

views.insumos = () => {
  const P = S.params, q = (S.ui.qIns || '').toLowerCase();
  const usos = {}; S.apus.forEach(a => a.mat.forEach(l => usos[l.cod] = (usos[l.cod] || 0) + 1));
  const lista = S.insumos.map((i, k) => ({i, k})).filter(({i}) => coincide(i.desc + ' ' + i.cod + ' ' + i.tipo, q));
  const prm = [['cargasSociales','Cargas sociales','65 %'],['gg','Gastos generales','10 %'],['gf','Gastos financieros','3 %'],['beneficio','Beneficio','10 %'],['impuestos','Gastos impositivos (sin IVA)','3,61 %'],['iva','IVA','21 %']];
  const qt = (S.ui.qTar || '').toLowerCase(), tareas = S.jornales.map((j, k) => ({j, k})).filter(({j}) => j.grupo);
  const tarVis = tareas.filter(({j}) => coincide(j.desc + ' ' + j.rubro, qt));
  return head('Insumos y jornales', 'Precios base de materiales y mano de obra. Todo análisis de precios y presupuesto se recalcula al cambiarlos.') +
  `<div class="cols">${bloqInputs(`<section class="panel"><h3 style="display:flex;align-items:center;gap:10px">Parámetros de precio ${P.bloq ? `<span class="tag warn">bloqueados ${fDate(P.bloq)}</span>` : ''}<button type="button" class="ghost xs" data-act="bloqParams" style="margin-left:auto">${P.bloq ? 'Desbloquear' : 'Bloquear parámetros'}</button></h3>
    <div class="grid-f">${prm.map(([k, l, ref]) => `<label class="f">${l} <span>${numIn('params.' + k, P[k], 'pct')} %</span><span class="small">referencia de la planilla: ${ref}</span></label>`).join('')}
    <label class="f">Incremento (coef.) ${numIn('params.incremento', P.incremento)}<span class="small">multiplica todos los precios base</span></label>
    <label class="f">Incremento materiales (coef.) ${numIn('params.incMat', P.incMat ?? 1)}<span class="small">solo sobre los materiales, además del general</span></label>
    <label class="f">Incremento mano de obra (coef.) ${numIn('params.incMO', P.incMO ?? 1)}<span class="small">solo sobre jornales y tareas, además del general</span></label>
    <label class="f">Anticipo de compra (días) ${numIn('params.anticipoCompraDias', P.anticipoCompraDias)}</label></div>
    <p class="small mute">Factor de paso de costo a precio: ${qty(factorK())} (GG, GF, beneficio e impuestos en cascada, como en la planilla).</p></section>`, P.bloq)}
  <section class="panel"><h3>Mano de obra</h3><div class="scroll"><table><thead><tr><th>Código</th><th>Categoría</th><th>U.</th><th class="n">Básico</th><th>Cargas sociales</th><th class="n">Precio usado</th></tr></thead><tbody>
    ${S.jornales.map((j, k) => j.grupo ? '' : `<tr><td>${esc(j.cod)}</td><td><input class="txt" data-set="jornales.${k}.desc" value="${esc(j.desc)}"></td><td><input class="txt" style="width:4em" data-set="jornales.${k}.u" value="${esc(j.u || 'hs')}"></td><td class="n">${numIn(`jornales.${k}.basico`, j.basico)}</td><td><select data-set="jornales.${k}.cs" data-t="bool" aria-label="Cargas sociales de ${esc(j.cod)}"><option value="1">Aplica (UOCRA)</option><option value="0" ${j.cs === false ? 'selected' : ''}>No aplica (contratista)</option></select></td><td class="n">${money2(jornalHora(j))}${tagPend(j)}</td></tr>`).join('')}
    </tbody></table></div><p class="small mute">Jornales UOCRA por hora: escala nov-2026 zona A (Tucumán), a aprobar. Antes eran los de la planilla (13/05/2021). La categoría MOC es para el contratista que cotiza la mano de obra en forma global: no se le imputan cargas sociales. Cargá su precio y usala en el análisis con coeficiente 1 (o la fracción que corresponda). <button class="ghost" data-act="addJornal" type="button">Agregar categoría contratista</button></p>
    <h3 style="margin-top:14px">Índice para redeterminación</h3><div class="scroll" style="max-height:220px"><table><thead><tr><th>Mes</th><th class="n">Valor $/m²</th></tr></thead><tbody>
    ${S.indices.map((x, k) => `<tr><td>${esc(x.mes)}</td><td class="n">${numIn(`indices.${k}.valor`, x.valor)}</td></tr>`).join('')}</tbody></table></div>
    <p class="small mute">Fuente: revista AyC nov-2026, valor del m² de construcción en Tucumán. <button class="ghost" data-act="addIndice" type="button">Agregar mes</button></p></section></div>` + panelPendientes() +
  `
  <h2>Mano de obra por tarea <span class="mute small">${tareas.length} tareas · revista AyC nov-2026, lista N° 102</span></h2>
  <p class="small mute">Precios de mano de obra por unidad de tarea (sin materiales), para comparar cotizaciones de contratistas o usarlos en un análisis como mano de obra sin cargas sociales.</p>
  <div class="tools" style="margin:8px 0"><input id="qTar" type="search" placeholder="Buscar tarea o rubro" value="${esc(S.ui.qTar || '')}" style="min-width:260px"><label class="btn" title="Excel, CSV, PDF o captura de pantalla con descripción y precio">Importar lista de mano de obra (Excel, PDF o captura)<input type="file" accept=".xlsx,.csv,.txt,.xls,.pdf,image/*" data-act="impListaMO" hidden></label></div>
  <div class="scroll" style="max-height:55vh"><table><thead><tr><th>Código</th><th>Rubro</th><th>Tarea</th><th>U.</th><th class="n">Precio</th></tr></thead><tbody>
  ${tarVis.map(({j, k}) => `<tr><td>${esc(j.cod)}</td><td class="small">${esc(j.rubro)}</td><td class="small">${esc(j.desc)}</td><td>${esc(j.u)}</td><td class="n">${numIn(`jornales.${k}.basico`, j.basico)}${j.aprob?.como === 'lista' ? ` <span class="tag ok" title="Actualizado el ${fDate(j.aprob.fecha)}">${esc(j.aprob.fuente)}</span>` : ''}</td></tr>`).join('')}
  </tbody></table></div>` +
  `
  <h2>Materiales <span class="mute small">${S.insumos.length} insumos</span></h2>
  <div class="tools" style="margin:8px 0"><input id="qIns" type="search" placeholder="Buscar insumo, código o tipo" value="${esc(S.ui.qIns || '')}" style="min-width:260px"><button class="ghost" data-act="addInsumo" type="button">Agregar insumo</button><label class="btn" title="Excel, CSV, PDF o captura de pantalla con descripción y precio">Importar lista de precios (Excel, PDF o captura)<input type="file" accept=".xlsx,.csv,.txt,.xls,.pdf,image/*" data-act="impLista" hidden></label></div>
  <div class="scroll" style="max-height:65vh"><table><thead><tr><th>Código</th><th>Tipo</th><th>Insumo</th><th>U.</th><th class="n">Presentación</th><th class="n">P.U. sin IVA</th><th class="n">Precio envase</th><th class="n">En APU</th></tr></thead><tbody>
  ${lista.map(({i, k}) => `<tr class="${i.borrador ? 'mute' : ''}"><td style="white-space:nowrap"><button type="button" class="ghost xs edit" data-act="fichaIns" data-cod="${esc(i.cod)}" title="Editar ficha de ${esc(i.desc)}" aria-label="Editar ficha">✎</button> ${esc(i.cod)}</td><td class="small">${esc(i.tipo)}${i.borrador ? ' <span class="tag warn">borrador</span>' : ''}</td><td><input class="txt" data-set="insumos.${k}.desc" value="${esc(i.desc)}"></td><td>${esc(i.u)}</td><td class="n">${numIn(`insumos.${k}.pres`, i.pres)}</td><td class="n">${numIn(`insumos.${k}.pu`, i.pu)}${tagPend(i)}</td><td class="n">${money(i.pu * (i.pres || 1))}</td><td class="n">${usos[i.cod] || ''}</td></tr>`).join('')}
  </tbody></table></div>`;
};

views.apu = () => {
  const A = S.apus, q = (S.ui.qApu || '').toLowerCase();
  const sel = A.find(a => String(a.id) === String(S.ui.apu)) || A[0];
  const II = insIdx();
  const org = S.ui.apuOrig || '', esCI = a => String(a.id).startsWith('CI ');
  const lista = A.filter(a => (!org || (org === 'ci') === esCI(a)) && coincide(a.desc + ' ' + a.rubro + ' ' + a.id, q));
  const nCI = A.filter(esCI).length, qr = (S.ui.qRef || '').toLowerCase();
  const refs = (S.refAyC || []).filter(r => coincide(r.desc + ' ' + r.rubro + ' ' + r.cod, qr));
  let det = '';
  if (sel) {
    const c = apuCalc(sel, II), k = A.indexOf(sel), dif = sel.puHoja ? c.pu / sel.puHoja - 1 : null;
    const usado = S.obras.flatMap(o => o.items.filter(i => String(i.apu) === String(sel.id)).map(i => `${o.nombre} (${i.cod})`));
    det = `<div class="panel"><div class="head" style="margin:0 0 10px"><div><h2 style="margin:0">${esc(sel.desc)}</h2><p class="sub">APU N° ${esc(sel.id)} · ${esc(sel.rubro)} · por ${esc(sel.u)}${sel.origen ? ` · ${esc(sel.origen)} (coeficientes; precios vigentes de insumos y jornales)` : ''}</p></div>
      <div style="text-align:right"><div class="fig-n" style="padding:0"><div class="l">Precio unitario</div><div class="v">${money2(c.pu)}</div>
      <div class="d">${dif == null ? '' : Math.abs(dif) < 0.001 ? '<span class="tag ok">igual a la planilla</span>' : `<span class="tag warn">planilla ${money2(sel.puHoja)}</span>`}</div></div></div></div>
      <div class="grid-f" style="grid-template-columns:2fr 1fr 1fr"><label class="f">Descripción<input class="txt" data-set="apus.${k}.desc" value="${esc(sel.desc)}"></label><label class="f">Unidad<input class="txt" data-set="apus.${k}.u" value="${esc(sel.u)}"></label><label class="f">Rubro<input class="txt" data-set="apus.${k}.rubro" value="${esc(sel.rubro)}"></label></div>
      <div class="scroll"><table><thead><tr><th>Sección</th><th>Código</th><th>Concepto</th><th>U.</th><th class="n">Coef. (C.C.)</th><th class="n">P.U.</th><th class="n">Parcial</th><th></th></tr></thead><tbody>
      ${c.mat.map((l, j) => `<tr><td class="small mute">${j ? '' : 'Materiales'}</td><td>${esc(l.cod)}</td><td>${esc(l.desc)}${II[l.cod]?.kgm ? ` <span class="small mute">= ${qty(l.cc * 12 * II[l.cod].kgm)} kg</span>` : ''}${tagPend(II[l.cod] || {})}</td><td>${esc(l.u)}</td><td class="n">${numIn(`apus.${k}.mat.${j}.cc`, l.cc)}</td><td class="n">${money2(l.pu)}</td><td class="n">${money2(l.parc)}</td><td><button class="ghost" data-act="delLinea" data-k="${k}" data-s="mat" data-j="${j}" aria-label="Quitar">×</button></td></tr>`).join('')}
      <tr><td></td><td colspan="7"><button type="button" class="ghost" data-act="pickLinea" data-k="${k}" data-s="mat">+ Agregar material (buscar)</button></td></tr>
      ${c.mo.map((l, j) => `<tr><td class="small mute">${j ? '' : 'Mano de obra'}</td><td>${esc(l.cod)}</td><td>${esc(l.desc)}${l.sinCargas ? ' <span class="tag">sin cargas sociales</span>' : ''}</td><td>${esc(l.u)}</td><td class="n">${numIn(`apus.${k}.mo.${j}.cc`, l.cc)}</td><td class="n">${money2(l.pu)}</td><td class="n">${money2(l.parc)}</td><td><button class="ghost" data-act="delLinea" data-k="${k}" data-s="mo" data-j="${j}" aria-label="Quitar">×</button></td></tr>`).join('')}
      <tr><td></td><td colspan="7"><button type="button" class="ghost" data-act="pickLinea" data-k="${k}" data-s="mo">+ Agregar mano de obra (buscar)</button></td></tr>
      ${c.eq ? `<tr><td class="small mute">Transporte y equipo</td><td colspan="5"></td><td class="n">${money2(c.eq)}</td><td></td></tr>` : ''}
      <tr class="tot"><td colspan="6">Costo-costo</td><td class="n">${money2(c.costo)}</td><td></td></tr>
      <tr><td colspan="6">Gastos generales ${pct(S.params.gg)}</td><td class="n">${money2(c.g)}</td><td></td></tr>
      <tr><td colspan="6">Gastos financieros ${pct(S.params.gf)}</td><td class="n">${money2(c.f)}</td><td></td></tr>
      <tr><td colspan="6">Beneficio ${pct(S.params.beneficio)}</td><td class="n">${money2(c.b)}</td><td></td></tr>
      <tr><td colspan="6">Gastos impositivos ${pct(S.params.impuestos)}</td><td class="n">${money2(c.t)}</td><td></td></tr>
      <tr class="tot"><td colspan="6">Precio unitario del ítem (sin IVA) · materiales ${money2(c.pumat)} · mano de obra ${money2(c.pumo)}</td><td class="n">${money2(c.pu)}</td><td></td></tr>
      </tbody></table></div>
      ${/estruct|h°a°|hormig/i.test(sel.rubro + ' ' + sel.desc) || sel.arm ? panelArmadura(sel, k) : ''}
      <p class="small mute">Usado en: ${usado.length ? esc(usado.join(' · ')) : 'ningún presupuesto'}.</p></div>`;
  }
  return head('Análisis de precios unitarios', `${A.length} análisis: ${A.length - nCI} de la planilla 11-2021 y ${nCI} del cuadernillo de incidencias 2010. Elegí uno para ver su desglose y editar coeficientes.`, `${sel ? `<button class="ghost" data-act="dupApu" type="button">Duplicar este análisis</button>` : ''}<button class="ghost" data-act="newApu" type="button">Nuevo análisis</button>`) +
  `<div class="cols-31"><div><input id="qApu" type="search" placeholder="Buscar análisis" value="${esc(S.ui.qApu || '')}" style="width:100%;margin-bottom:6px"><select id="apuOrig" style="width:100%;margin-bottom:8px" aria-label="Origen"><option value="">Todos los análisis (${A.length})</option><option value="pl" ${org === 'pl' ? 'selected' : ''}>Planilla 11-2021 (${A.length - nCI})</option><option value="ci" ${org === 'ci' ? 'selected' : ''}>Cuadernillo de incidencias (${nCI})</option></select><div class="list">${lista.map(a => `<button type="button" data-apu="${esc(a.id)}" aria-pressed="${a === sel}">${esc(a.desc)}<small>N° ${esc(a.id)} · ${esc(a.rubro)} · ${money(apuCalc(a, II).pu)}/${esc(a.u)}</small></button>`).join('')}</div></div>${det}</div>
  <details class="panel" style="margin-top:16px" ${qr ? 'open' : ''}><summary><b>Costos de referencia AyC nov-2026</b> <span class="small mute">${(S.refAyC || []).length} ítems · análisis promedio con 120 % de cargas sociales, a consumidor final (Saksonoff)</span></summary>
    <p class="small mute">Para comparar con nuestros análisis: son precios de costo con IVA, sin gastos generales ni beneficio.</p>
    <input id="qRef" type="search" placeholder="Buscar ítem de referencia" value="${esc(S.ui.qRef || '')}" style="min-width:260px;margin:6px 0">
    <div class="scroll" style="max-height:50vh"><table><thead><tr><th>Código</th><th>Rubro</th><th>Ítem</th><th>U.</th><th class="n">Materiales</th><th class="n">Mano de obra</th><th class="n">Total</th></tr></thead><tbody>
    ${refs.map(r => `<tr><td>${esc(r.cod)}</td><td class="small">${esc(r.rubro)}</td><td class="small">${esc(r.desc)}</td><td>${esc(r.u)}</td><td class="n">${r.mat ? money(r.mat) : ''}</td><td class="n">${r.mo ? money(r.mo) : ''}</td><td class="n">${money(r.total)}</td></tr>`).join('')}
    </tbody></table></div></details>`;
};

const apuNom = sel => { const a = sel == null || sel === '' ? null : S.apus.find(x => String(x.id) === String(sel)); return a ? `${a.id} · ${a.desc}` : 'Precio manual'; };
const borrarItem = (it, bloq) => bloq ? '' : ` <button type="button" class="ghost xs" data-act="delItem" data-cod="${esc(it.cod)}" title="Eliminar ítem ${esc(it.cod)}" aria-label="Eliminar ítem ${esc(it.cod)}">×</button>`;
function eliminarItem(o, cod) {
  const it = o.items.find(i => i.cod === cod); if (!it) return;
  const cert = o.certificados.filter(c => c.medicion?.[cod]);
  if (cert.length) return toast(`El ítem ${cod} ya tiene avance certificado (${cert.length} certificado${cert.length > 1 ? 's' : ''}): no se puede eliminar. Podés dejar su cómputo en lo ya certificado.`);
  snapshot(); o.items.splice(o.items.indexOf(it), 1);
  delete o.gastos[cod]; delete o.indCliente?.items?.[cod]; o.contratos.forEach(c => delete c.indItems?.[cod]);
  o.ordenes?.forEach(t => { t.items = (t.items || []).filter(x => x !== cod); });
  commit(); toast(`Ítem ${cod} eliminado: ${it.desc}. Podés deshacer.`);
}
views.presupuesto = () => {
  const o = O(), P = presu(o), oi = OI(), hasG = Object.keys(o.gastos).length > 0, L = !!o.bloqueo, dis = L ? 'disabled' : '';
  const libre = L ? presu(o, true).base.total : 0, PB = P.base, CL = S.ui.vistaP === 'cliente';
  const apuOpts = sel => { const a = sel == null ? null : S.apus.find(x => String(x.id) === String(sel)); return `<option value="">Precio manual</option>${a ? `<option value="${esc(a.id)}" selected>APU ${esc(a.id)} · ${esc(a.desc.slice(0, 40))}</option>` : ''}`; };
  return head('Cómputo y presupuesto', `${o.items.length} ítems en ${P.porRubro.length} rubros. Los precios vienen del análisis vinculado o se cargan a mano (materiales y mano de obra por separado).`,
    `<button data-doc="presupuesto" data-id="${CL ? 'cliente' : ''}">${CL ? 'Imprimir presupuesto al comitente' : 'Imprimir presupuesto'}</button>${L ? '' : '<button class="ghost" data-act="addItem" type="button">Agregar ítem</button>'}<label class="btn ghost" title="Excel (.xlsx) o CSV con descripción, unidad y cantidad">Importar cómputo (Excel)<input type="file" accept=".xlsx,.csv,.txt,.xls,.pdf" data-act="impComputo" hidden></label><button class="ghost" data-act="plantilla" type="button">Plantilla Excel</button><button class="${L ? 'brick' : 'ghost'}" data-act="bloqueo" type="button" aria-pressed="${L}">${L ? '🔒 Desbloquear presupuesto' : 'Bloquear presupuesto'}</button>`) +
  (L ? `<div class="panel soft" style="margin-bottom:12px"><b>Presupuesto bloqueado el ${fDate(o.bloqueo.fecha)} por ${money(o.bloqueo.total)} sin IVA.</b> Los cambios de precios en insumos, jornales o análisis no lo modifican, y no se pueden editar cantidades ni precios. Contratos, certificados y curva usan estos precios.${Math.abs(libre - PB.total) > 1 ? ` <span class="small">Con los precios actuales el base daría ${money(libre)} (${libre > PB.total ? '+' : ''}${pct(libre / PB.total - 1, 1)}).</span>` : ''}</div>` : '') +
  `<div class="grid-f"><label class="f">Obra<input class="txt" data-set="${P_('nombre')}" value="${esc(o.nombre)}"></label><label class="f">Comitente<input class="txt" data-set="${P_('comitente')}" value="${esc(o.comitente)}"></label>
   <label class="f">Ubicación<input class="txt" data-set="${P_('ubicacion')}" value="${esc(o.ubicacion)}"></label><label class="f">Superficie (m²)${numIn(P_('sup'), o.sup)}</label><label class="f">Alcance<select data-set="${P_('soloMO')}" data-t="bool" ${dis}><option value="0">Materiales y mano de obra</option><option value="1" ${o.soloMO ? 'selected' : ''}>Solo mano de obra (materiales a cargo del comitente)</option></select></label></div>
  <div class="tools" role="group" aria-label="Vista del presupuesto" style="margin:4px 0 10px"><button type="button" data-act="vistaP" data-v="base" class="${CL ? 'ghost' : ''}" aria-pressed="${!CL}">Costo (base)</button><button type="button" data-act="vistaP" data-v="cliente" class="${CL ? '' : 'ghost'}" aria-pressed="${CL}">Al comitente (con índices)</button></div>
  ${CL ? clienteTabla(o, P) : `<div class="scroll" style="max-height:70vh"><table><thead><tr><th>N°</th><th>Ítem</th><th>U.</th><th class="n">Cómputo</th><th>Análisis</th><th class="n">P.U. material</th><th class="n">P.U. mano de obra</th><th class="n">Parcial</th><th class="n">Incid.</th>${hasG ? '<th class="n">Gasto real</th><th class="n">Desvío</th>' : ''}</tr></thead><tbody>
  ${PB.porRubro.map(g => `<tr class="rub"><td>${esc(g.r.cod)}</td><td colspan="6">${esc(g.r.nombre)}</td><td class="n">${money(g.total)}</td><td class="n">${pct(PB.total ? g.total / PB.total : 0)}</td>${hasG ? '<td></td><td></td>' : ''}</tr>` +
    g.rows.map(r => { const i = o.items.indexOf(r.it), gs = o.gastos[r.it.cod], gr = gs ? (gs.mat || 0) + (gs.mo || 0) : 0;
      return `<tr><td style="white-space:nowrap">${esc(r.it.cod)}${borrarItem(r.it, L)}</td><td><input class="txt" data-set="${P_('items', i, 'desc')}" value="${esc(r.it.desc)}" ${dis}>${r.it.nota ? `<span class="tag warn" title="${esc(r.it.nota)}">ampliado</span>` : ''}</td><td>${esc(r.it.u)}</td>
      <td class="n">${numIn(P_('items', i, 'q'), r.it.q, 'num', dis)}</td><td><button type="button" class="ghost pickbtn" data-act="pickApu" data-path="${P_('items', i, 'apu')}" title="${esc(apuNom(r.it.apu))}" ${dis}>${esc(apuNom(r.it.apu))}</button></td>
      <td class="n">${r.desdeApu || L ? money2(r.pumat) : numIn(P_('items', i, 'pumat'), r.it.pumat)}</td><td class="n">${r.desdeApu || L ? money2(r.pumo) : numIn(P_('items', i, 'pumo'), r.it.pumo)}</td>
      <td class="n">${money(r.parc)}</td><td class="n">${pct(PB.total ? r.parc / PB.total : 0, 2)}</td>
      ${hasG ? `<td class="n">${gs ? money(gr) : ''}</td><td class="n ${gr > r.parc ? 'over' : ''}">${gs && gr ? pct(gr / r.parc - 1, 0) : ''}</td>` : ''}</tr>`; }).join('')).join('')}
  <tr class="tot"><td></td><td colspan="4">${o.adicionales?.length ? 'Presupuesto base sin IVA' : 'Total sin IVA'}</td><td class="n" title="Total de materiales">${money(sum(PB.rows.map(r => r.parcMat)))}<br><span class="small mute">materiales ${pct(PB.total ? sum(PB.rows.map(r => r.parcMat)) / PB.total : 0)}</span></td><td class="n" title="Total de mano de obra">${money(sum(PB.rows.map(r => r.parcMo)))}<br><span class="small mute">mano de obra ${pct(PB.total ? sum(PB.rows.map(r => r.parcMo)) / PB.total : 0)}</span></td><td class="n">${money(PB.total)}</td><td class="n">100 %</td>${hasG ? `<td class="n">${money(sum(Object.values(o.gastos).map(g => (g.mat || 0) + (g.mo || 0))))}</td><td></td>` : ''}</tr>
  <tr><td></td><td colspan="6">IVA ${pct(S.params.iva, 0)}</td><td class="n">${money(PB.total * S.params.iva)}</td><td></td>${hasG ? '<td></td><td></td>' : ''}</tr>
  <tr class="tot"><td></td><td colspan="6">Total con IVA</td><td class="n">${money(PB.total * (1 + S.params.iva))}</td><td></td>${hasG ? '<td></td><td></td>' : ''}</tr>
  </tbody></table></div>`}
  ${hasG && !CL ? '<p class="small mute">Gasto real: compras y mano de obra registradas en la hoja "presupuesto vs gastos".</p>' : ''}
  ${adicionalesHtml(o, P, apuOpts)}
  <h3 style="margin-top:18px">Observaciones del presupuesto</h3><textarea data-set="${P_('obsText')}" data-t="lines">${esc((o.obs || []).join('\n'))}</textarea>`;
};

function addAdicItem(o, n) {
  const r = o.rubros[o.rubros.length - 1] || (o.rubros.push({cod:'1', nombre:'General'}), o.rubros[0]), k = o.items.filter(i => i.adic === n).length + 1;
  o.items.push({cod:`A${n}.${k}`, rubro:r.cod, adic:n, desc:'Nuevo ítem adicional', u:'gl', q:1, apu:null, pumat:0, pumo:0, plan:Array(o.semanas).fill(0)});
}
// Presupuesto al comitente: base × índice del estudio, frente al costo contratado (indicador de margen por rubro e ítem)
function costoItem(o, r) {
  const c = o.contratos.find(x => x.rubros.includes(r.it.rubro));
  if (!c) return {pu:r.pu, contratado:false};
  return {pu:precioContrato(c, r) + (c.tipo === 'MO' ? r.pumat : 0), contratado:true};
}
function clienteFilas(o, P) {
  return o.rubros.map(rb => { const ls = P.rows.filter(r => r.it.rubro === rb.cod).map(r => { const k = coefCliente(o, r.it), q = r.it.q || 0, co = costoItem(o, r);
      return {r, k, q, puC:r.pu * k, parcC:r.pu * k * q, costo:co.pu * q, contratado:co.contratado}; });
    const t = sum(ls.map(l => l.parcC)), c = sum(ls.map(l => l.costo)), b = sum(ls.map(l => l.r.parc));
    return {rb, ls, total:t, costo:c, base:b}; }).filter(g => g.ls.length);
}
const margenTd = (venta, costo) => { const m = venta - costo, pc = venta ? m / venta : 0; return `<td class="n">${money(m)}</td><td class="n ${venta && pc < 0.05 ? 'over' : ''}">${venta ? pct(pc, 1) : ''}</td>`; };
function clienteTabla(o, P) {
  const K = o.indCliente || {}, G = clienteFilas(o, P), T = sum(G.map(g => g.total)), C = sum(G.map(g => g.costo)), B = sum(G.map(g => g.base));
  const mapR = P_('indCliente', 'rubros'), mapI = P_('indCliente', 'items');
  return `<div class="panel soft" style="margin-bottom:10px"><div class="grid-f" style="margin:0;align-items:end"><label class="f" style="max-width:220px">Índice general al comitente${numIn(P_('indCliente', 'general'), K.general ?? 1)}</label>
  <div class="small">El índice multiplica el precio base: 1,15 = 15 % más. Se puede fijar por rubro (fila gris) o por ítem; vacío toma el de arriba. <b>Costo</b> es lo contratado con el índice de cada contratista (o el precio base si el rubro no tiene contrato). El <b>margen</b> en rojo marca lo que queda por debajo del 5 %. Es el mismo índice que usa el certificado general.</div></div></div>
  <div class="scroll" style="max-height:70vh"><table><thead><tr><th>N°</th><th>Ítem</th><th>U.</th><th class="n">Cantidad</th><th class="n">P.U. base</th><th class="n">Índice</th><th class="n">P.U. comitente</th><th class="n">Parcial comitente</th><th class="n">Costo</th><th class="n">Margen</th><th class="n">Margen %</th></tr></thead><tbody>
  ${G.map(g => `<tr class="rub"><td>${esc(g.rb.cod)}</td><td colspan="4">${esc(g.rb.nombre)}</td><td class="n">${coefIn(mapR, g.rb.cod, K.rubros?.[g.rb.cod], K.general ?? 1)}</td><td class="n small">${g.base ? coefTxt(g.total / g.base) : ''}</td><td class="n">${money(g.total)}</td><td class="n">${money(g.costo)}</td>${margenTd(g.total, g.costo)}</tr>` +
    g.ls.map(l => `<tr><td>${esc(l.r.it.cod)}</td><td>${esc(l.r.it.desc)}${l.r.it.adic ? ' <span class="tag">adicional</span>' : ''}${l.contratado ? '' : ' <span class="tag warn" title="Sin contrato: costo a precio base">sin contrato</span>'}</td><td>${esc(l.r.it.u)}</td><td class="n">${qty(l.q)}</td><td class="n">${money2(l.r.pu)}</td>
      <td class="n">${coefIn(mapI, l.r.it.cod, K.items?.[l.r.it.cod], K.rubros?.[g.rb.cod] ?? K.general ?? 1)}</td><td class="n">${money2(l.puC)}</td><td class="n">${money(l.parcC)}</td><td class="n">${money(l.costo)}</td>${margenTd(l.parcC, l.costo)}</tr>`).join('')).join('')}
  <tr class="tot"><td></td><td colspan="5">Total al comitente sin IVA</td><td class="n small">${B ? coefTxt(T / B) : ''}</td><td class="n">${money(T)}</td><td class="n">${money(C)}</td>${margenTd(T, C)}</tr>
  <tr><td></td><td colspan="6">IVA ${pct(S.params.iva, 0)}</td><td class="n">${money(T * S.params.iva)}</td><td colspan="3"></td></tr>
  <tr class="tot"><td></td><td colspan="6">Total con IVA</td><td class="n">${money(T * (1 + S.params.iva))}</td><td colspan="3"></td></tr></tbody></table></div>`;
}
function adicionalesHtml(o, P, apuOpts) {
  const L = !!o.bloqueo;
  if (!L && !o.adicionales?.length) return '';
  const rubOpts = sel => o.rubros.map(r => `<option value="${esc(r.cod)}" ${r.cod === sel ? 'selected' : ''}>${esc(r.cod)}. ${esc(r.nombre)}</option>`).join('');
  return `<div class="head" style="margin:22px 0 8px"><div><h2 style="margin:0">Adicionales</h2><p class="sub">Trabajos que se agregan después de bloquear el presupuesto. Van aparte, con su número, y no modifican el presupuesto base. Cada ítem se asigna a un rubro para que entre en contratos, plan y certificados. Al aprobarlo se congelan sus precios.</p></div>
  <div class="tools"><button class="brick" data-act="newAdic" type="button">Nuevo adicional</button></div></div>
  ${P.adic.map(({a, rows, total}) => { const ai = o.adicionales.indexOf(a), dis = a.aprobado ? 'disabled' : '';
    return `<section class="panel" style="margin-bottom:12px"><div class="head" style="margin:0 0 8px"><div style="flex:1"><label class="f">Adicional N° ${String(a.n).padStart(2, '0')} · título<input class="txt" data-set="${P_('adicionales', ai, 'titulo')}" value="${esc(a.titulo || '')}" ${dis}></label>
    <span class="small mute">Pedido el ${fDate(a.fecha)}${a.aprobado ? ` · <span class="tag ok">aprobado el ${fDate(a.aprobado)}</span>` : ' · <span class="tag warn">a aprobar</span>'}</span></div>
    <div class="tools">${a.aprobado ? '' : `<button class="ghost" data-act="addAdicItem" data-n="${a.n}" type="button">Agregar ítem</button>`}<button class="ghost" data-doc="adicional" data-id="${a.n}">Imprimir adicional</button><button class="${a.aprobado ? 'ghost' : ''}" data-act="aprobarAdic" data-n="${a.n}" type="button">${a.aprobado ? 'Reabrir' : 'Aprobar adicional'}</button></div></div>
    ${rows.length ? `<div class="scroll"><table><thead><tr><th>N°</th><th>Ítem</th><th>Rubro</th><th>U.</th><th class="n">Cómputo</th><th>Análisis</th><th class="n">P.U. material</th><th class="n">P.U. mano de obra</th><th class="n">Parcial</th></tr></thead><tbody>
    ${rows.map(r => { const i = o.items.indexOf(r.it); return `<tr><td style="white-space:nowrap">${esc(r.it.cod)}${borrarItem(r.it, !!dis)}</td><td><input class="txt" data-set="${P_('items', i, 'desc')}" value="${esc(r.it.desc)}" ${dis}></td><td><select data-set="${P_('items', i, 'rubro')}" data-t="text" style="max-width:150px" ${dis}>${rubOpts(r.it.rubro)}</select></td><td><input class="txt" style="width:4em" data-set="${P_('items', i, 'u')}" value="${esc(r.it.u)}" ${dis}></td>
      <td class="n">${numIn(P_('items', i, 'q'), r.it.q, 'num', dis)}</td><td><button type="button" class="ghost pickbtn" data-act="pickApu" data-path="${P_('items', i, 'apu')}" title="${esc(apuNom(r.it.apu))}" ${dis}>${esc(apuNom(r.it.apu))}</button></td>
      <td class="n">${r.desdeApu || a.aprobado ? money2(r.pumat) : numIn(P_('items', i, 'pumat'), r.it.pumat)}</td><td class="n">${r.desdeApu || a.aprobado ? money2(r.pumo) : numIn(P_('items', i, 'pumo'), r.it.pumo)}</td><td class="n">${money(r.parc)}</td></tr>`; }).join('')}
    <tr class="tot"><td></td><td colspan="7">Total adicional N° ${String(a.n).padStart(2, '0')} sin IVA</td><td class="n">${money(total)}</td></tr></tbody></table></div>` : '<p class="mute">Sin ítems todavía.</p>'}</section>`; }).join('')}
  ${P.adic.length ? `<div class="scroll" style="max-width:640px;margin-left:auto"><table><tbody><tr><td>Presupuesto base${L ? ' (bloqueado)' : ''}</td><td class="n">${money(P.base.total)}</td></tr>
  ${P.adic.map(x => `<tr><td>Adicional N° ${String(x.a.n).padStart(2, '0')} ${esc(x.a.titulo || '')}${x.a.aprobado ? '' : ' <span class="tag warn">a aprobar</span>'}</td><td class="n">${money(x.total)}</td></tr>`).join('')}
  <tr class="tot"><td>Presupuesto vigente sin IVA</td><td class="n">${money(P.total)}</td></tr><tr><td>Adicionales sobre el base</td><td class="n">${pct(P.base.total ? P.totalAdic / P.base.total : 0, 1)}</td></tr></tbody></table></div>` : ''}`;
}

views.plan = () => {
  const o = O(), MT = S.ui.vistaPlan === 'materiales', CL = S.ui.vistaPlan === 'cliente', PL = plan(o, CL), W = o.semanas, P = PL.P, pv = PL.pv;
  const wk = Array.from({length:W}, (_, w) => w);
  const SUB = 'Avance previsto por ítem e inversión por período.';
  if (MT) return head('Plan de trabajo y curva de inversión', SUB,
    `<button data-doc="plan" data-id="mat">Imprimir</button>`) + vistasPlan(o) + '<p class="small mute" style="margin-top:0">Vista para el comitente: mano de obra según el plan y materiales en el período en que se usan, igual que en el diagrama de barras y en Compras anticipadas. Cada material indica hasta qué fecha hay que comprarlo.</p>' + planMatHtml(o, false) + '<p class="small mute">El plan de cada ítem se edita en la vista Obra (costo).</p>';
  return head('Plan de trabajo y curva de inversión', SUB,
    `<button data-doc="plan" data-id="${CL ? 'cliente' : ''}">Imprimir</button>`) +
  vistasPlan(o) +
  (CL ? `<p class="small mute" style="margin-top:0">Mismo plan de avance, valorizado a precios al comitente (presupuesto × índice del estudio). La curva roja es el avance acumulado de cada certificado general: muestra cuánto se le certificó al comitente frente a lo previsto.</p>` : `<p class="small mute" style="margin-top:0">Cargá el porcentaje de cada ítem ${pL(o).por}. La inversión ${pL(o).adj} sale de multiplicarlo por el parcial del presupuesto. <button class="ghost" data-act="limpiarPlan" type="button">Vaciar el plan</button></p>`) +
  `<div class="grid-f" style="max-width:520px"><label class="f">Inicio de obra<input type="date" data-set="${P_('inicio')}" data-t="text" value="${esc(o.inicio)}"></label><label class="f">Planificar por<select data-act="periodo" aria-label="Período del plan"><option value="semana">Semanas</option><option value="quincena" ${isQui(o) ? 'selected' : ''}>Quincenas (14 días)</option><option value="mes" ${isMes(o) ? 'selected' : ''}>Meses</option></select></label><label class="f">Cantidad de ${pL(o).pl}${numIn(P_('semanas'), W)}</label></div>
  <div class="chart" data-chart="curva" data-modo="${CL ? 'cliente' : ''}"></div>
  <div class="legend"><span><i style="background:var(--plan)"></i>${CL ? 'Certificación al comitente prevista' : `Inversión ${pL(o).adj} planificada`}</span><span><i style="background:var(--plan);height:2px"></i>Acumulado plan</span>${PL.puntos.length ? `<span><i style="background:var(--brick)"></i>${CL ? 'Certificados generales (acumulado)' : 'Acumulado certificado'}</span>` : ''}</div>
  <h2>Diagrama de barras</h2>
  <div class="scroll gantt" style="max-height:70vh"><table><thead><tr><th>N°</th><th>Ítem</th><th class="n">Parcial</th><th class="n">Suma</th>${wk.map(w => `<th class="n" title="${fDate(pIni(o, w))}">${isMes(o) ? MESES[pDate(pIni(o, w)).getMonth()] + ' ' + String(pDate(pIni(o, w)).getFullYear()).slice(2) : pL(o).c + (w + 1)}</th>`).join('')}</tr></thead><tbody>
  ${P.porRubro.map(g => `<tr class="rub"><td>${esc(g.r.cod)}</td><td colspan="${3 + W}">${esc(g.r.nombre)}</td></tr>` + g.rows.map(r => { const i = o.items.indexOf(r.it), s = sum(r.it.plan || []);
    return `<tr><td>${esc(r.it.cod)}</td><td style="min-width:200px">${esc(r.it.desc)}</td><td class="n">${money(pv(r))}</td><td class="n ${Math.abs(s - 1) > 0.005 && r.it.q ? 'over' : ''}">${pct(s, 0)}</td>
    ${wk.map(w => { const v = (r.it.plan || [])[w] || 0; return `<td class="w ${v ? 'on' : ''}"><input data-set="${P_('items', i, 'plan', w)}" data-t="pct" inputmode="decimal" value="${v ? inNum(Math.round(v * 1e4) / 100) : ''}" aria-label="${pL(o).uno} ${w + 1}"></td>`; }).join('')}</tr>`; }).join('')).join('')}
  <tr class="tot"><td></td><td>${CL ? 'Al comitente' : 'Inversión'} ${pL(o).adj}</td><td class="n">${money(PL.total)}</td><td></td>${PL.sem.map(v => `<td class="n small">${v ? qty(v / 1e6) + 'M' : ''}</td>`).join('')}</tr>
  <tr><td></td><td>Acumulado</td><td></td><td></td>${PL.acum.map(v => `<td class="n small">${pct(PL.total ? v / PL.total : 0, 0)}</td>`).join('')}</tr>
  </tbody></table></div><p class="small mute">Valores en % ${pL(o).por}. Montos en millones de pesos. Al cambiar entre semanas, quincenas y meses, los porcentajes se redistribuyen según los días de cada período.</p>`;
};

function extrasHtml(o) {
  const E = o.comprasExtra || [], II = insIdx();
  return `<details class="panel" style="margin-bottom:12px" ${E.length || S.ui.abrirExtras ? 'open' : ''}><summary><b>Materiales agregados a mano</b> <span class="small mute">${E.length ? `${E.length} materiales` : 'para pedir materiales que no salen de ningún análisis de la obra'}</span></summary>
    ${E.length ? `<div class="scroll"><table><thead><tr><th>Material</th><th class="n">Cantidad</th><th>U.</th><th>Se necesita en</th><th></th></tr></thead><tbody>
    ${E.map((e, j) => { const i = II[e.cod]; return `<tr><td>${esc(i?.desc || e.cod)}${i?.borrador ? ' <span class="tag warn">borrador</span>' : ''}</td><td class="n">${numIn(P_('comprasExtra', j, 'q'), e.q)}</td><td>${esc(i?.u || '')}</td>
      <td><select data-set="${P_('comprasExtra', j, 'semana')}" data-t="num">${Array.from({length:o.semanas}, (_, w) => `<option value="${w}" ${+e.semana === w ? 'selected' : ''}>${pL(o).uno} ${w + 1} · ${fDate(pIni(o, w))}</option>`).join('')}</select></td>
      <td><button class="ghost" data-act="delExtra" data-j="${j}" aria-label="Quitar">×</button></td></tr>`; }).join('')}</tbody></table></div>` : ''}
    <p class="small"><button type="button" class="ghost" data-act="addExtra">+ Agregar material al pedido (buscar)</button> <span class="mute">Los materiales de los análisis se calculan solos; acá sumás los que no estén en ningún análisis.</span></p></details>`;
}
views.compras = () => {
  const o = O(), L = compras(o);
  const sinApu = o.items.filter(i => i.apu == null).length;
  const total = sum(L.map(x => x.costo));
  const grupos = {}; L.forEach(x => (grupos[x.semana] ||= []).push(x));
  return head('Compras anticipadas', `Materiales calculados como cómputo × coeficiente de consumo de cada análisis, agrupados por el período del plan en que se necesitan.`,
    L.length ? (() => { const provs = [...new Set(L.map(x => o.compras[x.ins.cod]?.proveedor).filter(Boolean))];
      return `<button data-doc="compras">Listado interno</button><select id="selProv" aria-label="Proveedor del pedido"><option value="">Pedido: todos los pendientes</option>${provs.map(v => `<option ${S.ui.prov === v ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select><button class="brick" data-doc="pedido">Pedido para proveedor</button>`; })() : '') +
  (L.length ? `<div class="figs"><div class="fig-n"><div class="l">Materiales a comprar</div><div class="v">${money(total)}</div><div class="d">${L.length} insumos</div></div>
    <div class="fig-n"><div class="l">Comprados o en depósito</div><div class="v">${L.filter(x => ['Comprado', 'En depósito'].includes(x.estado)).length}</div><div class="d">de ${L.length}</div></div>
    <div class="fig-n"><div class="l">Primera entrega en obra</div><div class="v">${fDate(L[0].comprarAntes)}</div><div class="d">${S.params.anticipoCompraDias} días antes de su uso</div></div></div>` : '') +
  extrasHtml(o) +
  (sinApu ? `<p class="small mute">${sinApu} ítems no tienen análisis de precios vinculado y no generan materiales. Vinculalos en Cómputo y presupuesto.</p>` : '') +
  (L.length ? (() => { const sel = (S.ui.selC ||= []).filter(c => L.some(x => x.ins.cod === c)); S.ui.selC = sel;
    return `<div class="panel soft" style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:10px"><b>${sel.length ? `${sel.length} seleccionados` : 'Seleccioná materiales con las casillas, o un período entero desde su encabezado'}</b>
    ${sel.length ? `<label class="f" style="display:flex;gap:6px;align-items:center">Estado<select id="bulkEstado">${ESTADOS_C.map(e => `<option>${e}</option>`).join('')}</select></label><button type="button" data-act="bulkEstado">Aplicar estado</button>
    <input id="bulkProv" class="txt" style="width:180px" placeholder="Proveedor"><button type="button" class="ghost" data-act="bulkProv">Asignar proveedor</button><button type="button" class="ghost" data-act="bulkNone">Quitar selección</button>` : `<button type="button" class="ghost" data-act="bulkAll">Seleccionar todo</button>`}</div>`; })() : '') +
  (L.length ? `<div class="scroll"><table><thead><tr><th><span class="small">Sel.</span></th><th>Entregar en obra antes del</th><th>Insumo</th><th class="n">Cantidad</th><th>U.</th><th class="n">Envases</th><th class="n">Costo est.</th><th>Para ítems</th><th>Estado</th><th>Proveedor</th></tr></thead><tbody>
  ${Object.entries(grupos).map(([w, xs]) => `<tr class="rub"><td><input type="checkbox" data-act="selGrupo" data-w="${w}" aria-label="Seleccionar ${pL(o).uno.toLowerCase()} ${+w + 1}" ${xs.every(x => S.ui.selC.includes(x.ins.cod)) ? 'checked' : ''}></td><td colspan="9">${pL(o).uno} ${+w + 1} · uso desde ${fDate(pIni(o, w))} · ${money(sum(xs.map(x => x.costo)))}</td></tr>` + xs.map(x => `<tr class="${S.ui.selC.includes(x.ins.cod) ? 'sel' : ''}"><td><input type="checkbox" data-act="selC" value="${esc(x.ins.cod)}" aria-label="Seleccionar ${esc(x.ins.desc)}" ${S.ui.selC.includes(x.ins.cod) ? 'checked' : ''}></td><td>${fDate(x.comprarAntes)}</td><td>${esc(x.ins.desc)}</td><td class="n">${qty(x.q)}</td><td>${esc(x.ins.u)}</td><td class="n">${x.pres > 1 ? `${x.envases} × ${qty(x.pres)}` : ''}</td><td class="n">${money(x.costo)}</td><td class="small">${esc([...new Set(x.items)].join(', '))}</td>
  <td><select data-set="${P_('compras', x.ins.cod, 'estado')}" data-t="text">${ESTADOS_C.map(e => `<option ${e === x.estado ? 'selected' : ''}>${e}</option>`).join('')}</select></td>
  <td><input class="txt" data-set="${P_('compras', x.ins.cod, 'proveedor')}" value="${esc(o.compras[x.ins.cod]?.proveedor || '')}" placeholder="—"></td></tr>`).join('')).join('')}
  </tbody></table></div>` : `<div class="panel soft"><h3>Esta obra todavía no genera listado de materiales</h3><p>Es un contrato de mano de obra: sus ítems tienen precio de contrato pero no análisis con insumos. Vinculá un análisis a cada ítem en <a href="#presupuesto">Cómputo y presupuesto</a> y el listado aparece acá con fechas de compra.</p></div>`);
};

const ESTADOS_C = ['Pendiente', 'Pedido', 'Comprado', 'En depósito'];
const PLIEGO_MAP = [['Movimientos de suelos y trabajos preliminares', /prelim|suelo|demol|limpieza|varios/i], ['Estructura resistente', /hormig|estruct/i], ['Cubierta', /cubierta|techo/i], ['Mampostería', /mampost|tabique/i], ['Aislaciones', /aislac|impermeab/i], ['Revoques', /revoque/i], ['Contrapisos', /contrapiso/i], ['Carpetas', /carpeta/i], ['Pisos', /piso/i], ['Cielorrasos', /cielorr/i], ['Revestimientos', /revestim/i]];
const COND_GEN = [
  'Orden y limpieza: el contratista mantendrá el sector de trabajo ordenado y limpio, retirará escombros y sobrantes al final de cada jornada y dejará la obra limpia al terminar sus trabajos.',
  'Elementos de protección personal: todo el personal usará casco, calzado de seguridad, guantes, protección ocular y auditiva según la tarea, y arnés con línea de vida en trabajos de altura. El contratista los provee y controla su uso.',
  'Higiene y seguridad: cumplimiento de la Ley 19.587 y el Decreto 911/96, con programa de seguridad aprobado por la ART, capacitación del personal y responsable de seguridad designado.',
  'Seguros: ART con nómina del personal y cláusula de no repetición a favor del comitente y la dirección de obra, seguro de vida obligatorio, accidentes personales para quienes no estén en relación de dependencia y responsabilidad civil hacia terceros.',
  'Documentación laboral: alta temprana, inscripción en el IERIC y cumplimiento del convenio UOCRA. Se presentará la nómina actualizada antes del ingreso a obra.',
  'Horarios y accesos: lunes a viernes de 7 a 17 h y sábados de 7 a 13 h, salvo autorización. Se respetará el reglamento del barrio o consorcio.',
  'Obrador y servicios: el contratista usará los espacios que asigne la dirección de obra. El consumo de agua y energía de obra corre por cuenta de quien se indique en el contrato.',
  'Herramientas y equipos: a cargo del contratista, en buen estado y con protecciones reglamentarias.',
  'Daños: el contratista reparará a su costo los daños que cause a la obra, a construcciones existentes o a linderos.',
  'Dirección de obra: los trabajos se ejecutarán según sus indicaciones, asentadas en el libro de órdenes de servicio. Cualquier trabajo adicional requiere orden escrita previa.'];
const SPEC_INTRO = [
  'Los trabajos se ejecutarán según planos, pliego de especificaciones técnicas de la obra, órdenes de la dirección técnica y reglas del buen arte.',
  'El contratista declara conocer el proyecto y el lugar de la obra. Antes de ejecutar cada tarea verificará medidas, niveles y la compatibilidad entre planos, especificaciones e instalaciones existentes, y consultará por escrito a la dirección técnica cualquier error, omisión o discrepancia. No podrá ejecutar ningún trabajo sobre un punto dudoso sin recibir respuesta escrita.',
  'Ningún cambio de proyecto, de materiales, de marcas o de procedimientos, ni ningún trabajo adicional, podrá realizarse sin orden escrita de la dirección técnica asentada en el libro de órdenes de servicio. Las indicaciones verbales no lo autorizan.',
  'Los trabajos ejecutados sin consulta, sin autorización o en contra de la documentación o de las órdenes recibidas serán responsabilidad exclusiva del contratista. A requerimiento de la dirección técnica deberá demolerlos, rehacerlos o corregirlos a su costo y en el plazo que se le indique, sin derecho a reclamo de mayores costos ni ampliación de plazo, y responderá por los daños que ocasionen.',
  'El contratista es responsable técnico de sus trabajos como especialista en el rubro. La aprobación o inspección de la dirección técnica no lo libera de esa responsabilidad ni de los vicios que aparezcan después.'];
const specIntro = o => o.specIntro ?? SPEC_INTRO.join('\n');
const condGen = o => o.condGen ?? COND_GEN.join('\n');
const pliegoBase = r => S.pliego[(PLIEGO_MAP.find(([, re]) => re.test(r.nombre)) || [])[0]] || '';
const specRubro = (o, r) => (o.specs[r.cod] || '').trim();
views.pliego = () => {
  const o = O(), cfg = S.ui.pliego ||= {rubros:o.rubros.map(r => r.cod), cierre:addDays(today(), 10), plazo:30};
  cfg.rubros = cfg.rubros.filter(c => o.rubros.some(r => r.cod === c));
  return head('Pliego resumido para cotizar', 'Elegí los rubros que vas a pedir cotizar. Salen dos documentos: el pedido de cotización (condiciones y planilla con cantidades sin precios) y el pliego de especificaciones técnicas y condiciones generales, que se adjunta.', `<button data-doc="pliego">Pedido de cotización</button><button class="ghost" data-doc="especificaciones">Pliego de especificaciones</button>`) +
  `<div class="cols"><section class="panel"><h3>Rubros incluidos</h3>${o.rubros.map(r => `<label style="display:flex;gap:8px;align-items:center;min-height:36px"><input type="checkbox" data-act="pliegoRubro" value="${esc(r.cod)}" ${cfg.rubros.includes(r.cod) ? 'checked' : ''}> ${esc(r.cod)} · ${esc(r.nombre)} <span class="mute small">(${o.items.filter(i => i.rubro === r.cod).length} ítems)</span></label>`).join('')}
  <div class="grid-f"><label class="f">Cierre de cotización<input type="date" id="plCierre" value="${esc(cfg.cierre)}"></label><label class="f">Plazo de obra<span style="display:flex;gap:6px"><input id="plPlazo" class="num" inputmode="decimal" value="${esc(inNum(cfg.plazo))}"><select id="plPlazoU" aria-label="Unidad del plazo">${Object.entries(PLAZO_U).map(([k, v]) => `<option value="${k}" ${(cfg.plazoU || 'dias') === k ? 'selected' : ''}>${v[1][0].toUpperCase() + v[1].slice(1)}</option>`).join('')}</select></span></label></div></section>
  <section class="panel"><h3>Especificaciones: texto general</h3><p class="small mute">Encabeza la sección de especificaciones. Incluye la obligación de consultar a la dirección técnica antes de ejecutar y la responsabilidad del contratista por trabajos hechos sin autorización. Un párrafo por línea.</p><textarea data-set="${P_('specIntro')}" data-t="text" style="min-height:200px">${esc(specIntro(o))}</textarea>${o.specIntro != null ? '<button class="ghost" type="button" data-act="resetIntro" style="margin-top:4px;min-height:32px;font-size:13px">Volver al texto modelo</button>' : ''}
  <h3 style="margin-top:18px">Condiciones generales</h3><p class="small mute">Una condición por línea. Se imprimen al final de los pedidos de cotización de esta obra.</p><textarea data-set="${P_('condGen')}" data-t="text" style="min-height:220px">${esc(condGen(o))}</textarea>${o.condGen != null ? '<button class="ghost" type="button" data-act="resetCond" style="margin-top:4px;min-height:32px;font-size:13px">Volver al texto modelo</button>' : ''}
  <h3 style="margin-top:18px">Observaciones por rubro</h3><p class="small mute">Escribí solo lo particular de esta obra para cada rubro. Lo que dejes vacío no aparece en el pliego. Si querés partir de un texto, usá "Insertar texto del pliego base".</p>
  ${o.rubros.filter(r => cfg.rubros.includes(r.cod)).map(r => `<label class="f" style="margin-top:10px"><b>${esc(r.nombre)}</b><textarea data-set="${P_('specs', r.cod)}" data-t="text" style="min-height:64px" placeholder="Observaciones para ${esc(r.nombre.toLowerCase())}">${esc(specRubro(o, r))}</textarea></label>${pliegoBase(r) && !specRubro(o, r) ? `<button class="ghost" type="button" data-act="insPliego" data-r="${esc(r.cod)}" style="margin-top:4px;min-height:32px;font-size:13px">Insertar texto del pliego base</button>` : ''}`).join('')}</section></div>`;
};

views.contratos = () => {
  const o = O(), P = presu(o);
  const sel = o.contratos.find(c => c.id === S.ui.contrato) || o.contratos[0];
  const ci = o.contratos.indexOf(sel);
  const C = (...k) => P_('contratos', ci, ...k);
  return head('Contratos y órdenes de trabajo', 'Cada contrato agrupa rubros del presupuesto. De acá salen el contrato imprimible, las órdenes de trabajo y los certificados.', `<button class="ghost" data-act="newContrato" type="button">Nuevo contrato</button>`) +
  (o.contratos.length ? `<div class="scroll"><table><thead><tr><th>Contrato</th><th>Contratista</th><th>Tipo</th><th class="n">Monto presupuesto</th><th class="n">Monto contrato</th><th class="n">Certificado</th><th class="n">Avance</th></tr></thead><tbody>
  ${o.contratos.map(c => { const m = montoContrato(o, c, P), ch = certChain(o, c), ac = ch.length ? ch[ch.length - 1].acumSub : 0;
    return `<tr class="click ${c === sel ? 'sel' : ''}" data-contrato="${esc(c.id)}"><td>${esc(c.nombre)}</td><td>${esc(c.contratista)}</td><td>${c.tipo === 'MO' ? 'Mano de obra' : 'Materiales y mano de obra'}</td><td class="n">${money(sum(contratoRows(o, c, P).map(r => precioBase(c, r) * (r.it.q || 0))))}</td><td class="n">${money(m)}</td><td class="n">${money(ac)}</td><td class="n">${pct(m ? ac / m : 0)}</td></tr>`; }).join('')}</tbody></table></div>` : '<div class="panel soft"><p>Esta obra todavía no tiene contratos. Creá uno y elegí los rubros que abarca.</p></div>') +
  (sel ? `<h2>${esc(sel.nombre)}</h2><div class="cols"><section class="panel">
    <div class="grid-f"><label class="f">Nombre<input class="txt" data-set="${C('nombre')}" value="${esc(sel.nombre)}"></label><label class="f">Contratista<input class="txt" data-set="${C('contratista')}" value="${esc(sel.contratista)}"></label>
    <label class="f">CUIT<input class="txt" data-set="${C('cuit')}" value="${esc(sel.cuit)}"></label>
    <label class="f">Contratante<select data-set="${C('contratante')}" data-t="text"><option value="comitente">Comitente de la obra (${esc(o.comitente || 'sin nombre')})</option><option value="estudio" ${sel.contratante === 'estudio' ? 'selected' : ''}>El estudio (subcontrato)</option></select></label>
    ${sel.contratante === 'estudio' ? `<label class="f">Estudio (contratante)<input class="txt" data-set="params.estudio.nombre" value="${esc(estudio().nombre)}"></label><label class="f">CUIT del estudio<input class="txt" data-set="params.estudio.cuit" value="${esc(estudio().cuit)}"></label><label class="f">Domicilio del estudio<input class="txt" data-set="params.estudio.domicilio" value="${esc(estudio().domicilio)}"></label>` : ''}
    <label class="f">Tipo<select data-set="${C('tipo')}" data-t="text"><option value="MO" ${sel.tipo === 'MO' ? 'selected' : ''}>Mano de obra</option><option value="MATMO" ${sel.tipo !== 'MO' ? 'selected' : ''}>Materiales y mano de obra</option></select></label>
    <label class="f">Fecha de firma<input type="date" data-set="${C('fecha')}" data-t="text" value="${esc(sel.fecha)}"></label>${plazoIn(C(), sel)}
    <label class="f">Fondo de reparo (%)${numIn(C('fondoReparo'), sel.fondoReparo, 'pct')}</label><label class="f">Anticipo financiero (%)${numIn(C('anticipo'), sel.anticipo, 'pct')}</label>
    <label class="f">Redeterminación<select data-set="${C('redet', 'activa')}" data-t="bool"><option value="0">Manual por certificado</option><option value="1" ${sel.redet?.activa ? 'selected' : ''}>Automática por índice</option></select></label>
    <label class="f">Mes base del índice<input type="month" data-set="${C('redet', 'base')}" data-t="text" value="${esc(sel.redet?.base || '')}"></label></div>
    <label class="f">Forma de pago<input class="txt" data-set="${C('pago')}" value="${esc(sel.pago || '')}"></label>
    <label class="f" style="max-width:340px">Índice de ajuste del contrato (coef.)${numIn(C('indice'), sel.indice ?? 1)}<span class="small">Sobre los precios del presupuesto. 0,92 = 8 % de descuento. Cada ítem puede tener el suyo abajo.</span></label>
    <h3 style="margin-top:14px">Rubros del contrato</h3>${o.rubros.map(r => `<label style="display:inline-flex;gap:6px;align-items:center;margin:4px 14px 4px 0"><input type="checkbox" data-act="contratoRubro" value="${esc(r.cod)}" ${sel.rubros.includes(r.cod) ? 'checked' : ''}> ${esc(r.nombre)}</label>`).join('')}
    <div class="tools" style="margin-top:14px"><button data-doc="contrato" data-id="${esc(sel.id)}">Ver contrato</button><button class="ghost" data-act="newOrden" type="button">Nueva orden de trabajo</button><a class="btn ghost" href="#certificados" data-contrato-go="${esc(sel.id)}">Certificados</a></div></section>
    <section class="panel"><h3>Órdenes de trabajo</h3>
    ${o.ordenes.filter(x => x.contrato === sel.id).map(x => { const k = o.ordenes.indexOf(x); return `<div style="border-top:1px solid var(--rule);padding:10px 0"><div class="grid-f" style="margin:0"><label class="f">OT N° ${String(x.n).padStart(2, '0')} · título<input class="txt" data-set="${P_('ordenes', k, 'titulo')}" value="${esc(x.titulo)}"></label><label class="f">Fecha<input type="date" data-set="${P_('ordenes', k, 'fecha')}" data-t="text" value="${esc(x.fecha)}"></label>${plazoIn(P_('ordenes', k), x)}</div>
      <label class="f">Ítems (códigos separados por coma)<input class="txt" data-set="${P_('ordenes', k, 'items')}" data-t="list" value="${esc(x.items.join(', '))}"></label>
      <label class="f">Indicaciones<textarea data-set="${P_('ordenes', k, 'obs')}" data-t="text" style="min-height:60px">${esc(x.obs || '')}</textarea></label>
      <button class="ghost" data-doc="orden" data-id="${k}" style="margin-top:6px">Ver orden de trabajo</button></div>`; }).join('') || '<p class="mute">Sin órdenes todavía.</p>'}</section></div>
    ${tablaPreciosContrato(o, sel, ci, P)}` : '');
};

// Antes de cambiar índices de un contrato, los certificados cerrados guardan el precio con que se emitieron
function congelarPrecios(o, c) {
  if (!c) return; const rows = contratoRows(o, c), cs = o.certificados.filter(x => x.contrato === c.id).sort((a, b) => a.n - b.n).slice(0, -1);
  for (const cert of cs) { cert.precios ||= {}; for (const r of rows) if (cert.precios[r.it.cod] == null) cert.precios[r.it.cod] = precioContrato(c, r); }
}
function tablaPreciosContrato(o, c, ci, P) {
  const rows = contratoRows(o, c, P); if (!rows.length) return '';
  const base = sum(rows.map(r => precioBase(c, r) * (r.it.q || 0))), m = montoContrato(o, c, P), map = P_('contratos', ci, 'indItems');
  return `<h3 style="margin-top:18px">Precios acordados con el contratista</h3><p class="small mute">Los precios del presupuesto son la base. El índice ajusta cada precio una vez arreglado con el contratista: vacío toma el índice del contrato (${inNum(c.indice ?? 1)}). Los certificados ya emitidos conservan sus precios.</p>
  <div class="scroll" style="max-height:52vh"><table><thead><tr><th>N°</th><th>Ítem</th><th>U.</th><th class="n">Cantidad</th><th class="n">P.U. presupuesto</th><th class="n">Índice</th><th class="n">P.U. contrato</th><th class="n">Parcial contrato</th></tr></thead><tbody>
  ${rows.map(r => `<tr><td>${esc(r.it.cod)}</td><td>${esc(r.it.desc)}</td><td>${esc(r.it.u)}</td><td class="n">${qty(r.it.q)}</td><td class="n">${money2(precioBase(c, r))}</td><td class="n">${coefIn(map, r.it.cod, c.indItems?.[r.it.cod], c.indice ?? 1)}</td><td class="n">${money2(precioContrato(c, r))}</td><td class="n">${money(precioContrato(c, r) * (r.it.q || 0))}</td></tr>`).join('')}
  <tr class="tot"><td colspan="4">Presupuesto ${money(base)} · contrato ${money(m)}</td><td colspan="3" class="n">${base ? (m <= base ? `Ahorro ${money(base - m)} (${pct(1 - m / base, 1)})` : `Mayor costo ${money(m - base)} (${pct(m / base - 1, 1)})`) : ''}</td><td class="n">${money(m)}</td></tr></tbody></table></div>`;
}
views.certificados = () => {
  const o = O();
  if (!o.contratos.length) return head('Mediciones y certificados', '') + '<div class="panel soft"><p>Primero creá un contrato en <a href="#contratos">Contratos y órdenes</a>.</p></div>';
  const c = o.contratos.find(x => x.id === S.ui.contrato) || o.contratos[0];
  const ch = certChain(o, c);
  const sel = ch.find(x => x.cert.n === S.ui.cert) || ch[ch.length - 1];
  const tabla = sel ? (() => {
    const ci = o.certificados.indexOf(sel.cert), ed = sel.ultimo && !sel.cert.bloq;
    const grupos = o.rubros.map(r => ({r, ls:sel.lines.filter(l => l.r.it.rubro === r.cod)})).filter(g => g.ls.length);
    return `<div class="head" style="margin:18px 0 8px"><div><h2 style="margin:0">Certificado N° ${String(sel.cert.n).padStart(2, '0')}</h2><p class="sub">${sel.cert.bloq ? `Bloqueado el ${fDate(sel.cert.bloq)}: desbloquealo para corregir la medición.` : ed ? 'Abierto: cargá el avance medido de esta quincena.' : 'Cerrado: los certificados anteriores no se editan para no romper el encadenamiento.'}</p></div>
      <div class="tools"><label class="f" style="display:flex;gap:6px;align-items:center">Fecha <input type="date" data-set="${P_('certificados', ci, 'fecha')}" data-t="text" value="${esc(sel.cert.fecha)}" ${ed ? '' : 'disabled'}></label>
      ${sel.ultimo ? `<button type="button" class="ghost" data-act="bloqCert" data-ci="${ci}">${sel.cert.bloq ? '🔓 Desbloquear' : '🔒 Bloquear certificado'}</button>` : ''}<button data-doc="certificado" data-id="${sel.cert.n}">Imprimir certificado</button><button class="ghost" data-doc="medicion" data-id="${sel.cert.n}">Hoja de medición</button></div></div>
    <div class="scroll" style="max-height:62vh"><table><thead><tr><th>N°</th><th>Ítem</th><th>U.</th><th class="n">Cant. contrato</th><th class="n">P.U.</th><th class="n">Anterior %</th><th class="n">Actual (cant.)</th><th class="n">Acumulado %</th><th class="n">Anterior $</th><th class="n">Actual $</th><th class="n">Acumulado $</th></tr></thead><tbody>
    ${grupos.map(g => `<tr class="rub"><td>${esc(g.r.cod)}</td><td colspan="8">${esc(g.r.nombre)}</td><td class="n">${money(sum(g.ls.map(l => l.act)))}</td><td class="n">${money(sum(g.ls.map(l => l.acum)))}</td></tr>` + g.ls.map(l => {
      const ov = l.acumQ - l.q > 1e-6, ap = l.q ? l.acumQ / l.q : 0;
      return `<tr><td>${esc(l.cod)}</td><td>${esc(l.r.it.desc)}</td><td>${esc(l.r.it.u)}</td><td class="n">${qty(l.q)}</td><td class="n">${money(l.pu)}</td><td class="n">${pct(l.q ? l.antQ / l.q : 0)}</td>
      <td class="n">${ed ? `<input class="num" inputmode="decimal" data-act="medir" data-ci="${ci}" data-cod="${esc(l.cod)}" data-ant="${l.antQ}" value="${l.actQ ? inNum(Math.round(l.actQ * 1e4) / 1e4) : ''}">` : qty(l.actQ)}</td>
      <td class="n ${ov ? 'over' : ''}">${ed ? `<input class="pct" inputmode="decimal" data-act="medirPct" data-ci="${ci}" data-cod="${esc(l.cod)}" data-q="${l.q}" value="${ap ? inNum(Math.round(ap * 1e4) / 100) : ''}">` : pct(ap)}${ov ? ' ⚠' : ''}</td>
      <td class="n">${money(l.ant)}</td><td class="n">${l.act ? money(l.act) : ''}</td><td class="n">${money(l.acum)}</td></tr>`; }).join('')).join('')}
    </tbody></table></div>${pie(sel, ci)}`;
  })() : '<p class="mute">Todavía no hay certificados para este contrato.</p>';
  return head('Mediciones y certificados', 'Cada certificado arranca del acumulado del anterior; solo se carga lo medido en el período. Se controla que ningún ítem pase el 100 %.',
    `<select id="selContrato">${o.contratos.map(x => `<option value="${esc(x.id)}" ${x === c ? 'selected' : ''}>${esc(x.nombre)}</option>`).join('')}</select><button class="brick" data-act="newCert" type="button">Nuevo certificado</button>`) +
  `<div class="scroll"><table><thead><tr><th>N°</th><th>Fecha</th><th class="n">Subtotal</th><th class="n">Redeterminación</th><th class="n">Fondo de reparo</th><th class="n">Desc. anticipo</th><th class="n">Total a pagar</th><th class="n">Avance acum.</th><th>Control con planilla</th></tr></thead><tbody>
  ${ch.map(x => { const d = x.cert.subtotalHoja != null ? x.subtotal - x.cert.subtotalHoja : null;
    return `<tr class="click ${x === sel ? 'sel' : ''}" data-cert="${x.cert.n}"><td>${String(x.cert.n).padStart(2, '0')}</td><td>${fDate(x.cert.fecha)}</td><td class="n">${money(x.subtotal)}</td><td class="n">${x.red ? money(x.red) : ''}</td><td class="n">${money(x.fondo)}</td><td class="n">${x.anticipoDesc ? money(x.anticipoDesc) : ''}</td><td class="n"><b>${money(x.total)}</b></td><td class="n">${pct(x.monto ? x.acumSub / x.monto : 0)}</td>
    <td>${d == null ? '<span class="mute small">nuevo</span>' : Math.abs(d) < 1 ? '<span class="tag ok">coincide</span>' : `<span class="tag bad">dif. ${money(-d)}</span>`}${x.over.length ? ' <span class="tag bad">&gt;100 %</span>' : ''}</td></tr>`; }).join('')}
  </tbody></table></div>${tabla}`;
};
/* ---------- Certificado general (al comitente) ---------- */
function generalCalc(o, g) {
  const P = presu(o), prevG = o.generales.filter(x => x.n < g.n).sort((a, b) => b.n - a.n)[0];
  const contratos = o.contratos.map(c => {
    const ch = certChain(o, c), per = ch.filter(x => x.cert.fecha >= g.desde && x.cert.fecha <= g.hasta), hasta = ch.filter(x => x.cert.fecha <= g.hasta);
    const last = hasta[hasta.length - 1], m = ch[0]?.monto ?? montoContrato(o, c, P);
    return {c, per, monto:m, sub:sum(per.map(x => x.subtotal)), red:sum(per.map(x => x.red)), fondo:sum(per.map(x => x.fondo)), anticipo:sum(per.map(x => x.anticipoDesc)), total:sum(per.map(x => x.total)), acum:last ? last.acumSub : 0};
  });
  // avance físico por ítem: la mayor cantidad medida entre los contratos que lo incluyen
  const medido = hasta => { const m = {}; for (const c of o.contratos) { const xs = o.certificados.filter(x => x.contrato === c.id && x.fecha <= hasta).sort((a, b) => a.n - b.n); const u = xs[xs.length - 1]; if (u) for (const [k, v] of Object.entries(u.medicion)) m[k] = Math.max(m[k] || 0, v); } return m; };
  const mA = medido(g.hasta), mP = prevG ? medido(prevG.hasta) : {};
  // al comitente: precio de presupuesto × índice del estudio (ítem › rubro › general)
  const lineas = r => { const q = r.it.q || 0, k = coefCliente(o, r.it), pu = r.pu * k, antQ = Math.min(mP[r.it.cod] || 0, q), acumQ = Math.min(mA[r.it.cod] || 0, q);
    return {r, q, k, pu, antQ, acumQ, actQ:acumQ - antQ, total:pu * q, base:r.pu * q, ant:antQ * pu, acum:acumQ * pu, act:(acumQ - antQ) * pu}; };
  const rubros = P.porRubro.map(x => { const ls = x.rows.map(lineas); return {r:x.r, ls, base:x.total, total:sum(ls.map(l => l.total)), ant:sum(ls.map(l => l.ant)), acum:sum(ls.map(l => l.acum)), act:sum(ls.map(l => l.act))}; });
  const total = sum(rubros.map(r => r.total)), avAcum = sum(rubros.map(r => r.acum)), avAnt = sum(rubros.map(r => r.ant)), periodo = avAcum - avAnt;
  const act = periodo * (g.actualizacion || 0), hon = (periodo + act) * (g.honorarios || 0), totalCliente = periodo + act + hon;
  const aPagar = sum(contratos.map(x => x.total)), costo = sum(contratos.map(x => x.sub + x.red));
  return {g, contratos, rubros, base:P.total, total, avAcum, avAnt, periodo, act, hon, totalCliente, aPagar, costo, dif:periodo + act - costo};
}
views.general = () => {
  const o = O(); o.generales ||= generalesDesde(o);
  const intro = 'Lo que se le certifica al comitente: avance medido a precios del presupuesto, ajustados por el índice del estudio (general, por rubro o por ítem). Los pagos a contratistas quedan como control interno y no se imprimen.';
  if (!o.generales.length) return head('Certificado general', intro, '<button class="brick" data-act="newGeneral" type="button">Nuevo certificado general</button>') + '<div class="panel soft"><p>Todavía no hay certificados generales en esta obra.</p></div>';
  const sel = o.generales.find(x => x.n === S.ui.gen) || o.generales[o.generales.length - 1], gi = o.generales.indexOf(sel), x = generalCalc(o, sel), G = (...k) => P_('generales', gi, ...k);
  const K = o.indCliente, mapR = P_('indCliente', 'rubros'), mapI = P_('indCliente', 'items');
  return head('Certificado general', intro, `<button class="brick" data-act="newGeneral" type="button">Nuevo certificado general</button>`) +
  `<div class="scroll"><table><thead><tr><th>N°</th><th>Período</th><th class="n">Al comitente</th><th class="n">Contratistas (cert. + act.)</th><th class="n">Diferencia</th><th class="n">Avance acum.</th></tr></thead><tbody>
  ${o.generales.map(g => { const y = generalCalc(o, g); return `<tr class="click ${g === sel ? 'sel' : ''}" data-gen="${g.n}"><td>${String(g.n).padStart(2, '0')}</td><td>${fDate(g.desde)} al ${fDate(g.hasta)}</td><td class="n"><b>${money(y.totalCliente)}</b></td><td class="n">${money(y.costo)}</td><td class="n">${money(y.dif)}</td><td class="n">${pct(y.total ? y.avAcum / y.total : 0)}</td></tr>`; }).join('')}</tbody></table></div>
  <div class="head" style="margin:18px 0 8px"><h2 style="margin:0">Certificado general N° ${String(sel.n).padStart(2, '0')}</h2><div class="tools">${sel.bloq ? `<span class="tag warn">bloqueado ${fDate(sel.bloq)}</span>` : ''}<button type="button" class="ghost" data-act="bloqGen" data-gi="${gi}">${sel.bloq ? '🔓 Desbloquear' : '🔒 Bloquear certificado'}</button><button data-doc="general" data-id="${sel.n}">Imprimir certificado general</button></div></div>
  ${bloqInputs(`<div class="grid-f" style="max-width:900px"><label class="f">Desde<input type="date" data-set="${G('desde')}" data-t="text" value="${esc(sel.desde)}"></label><label class="f">Hasta<input type="date" data-set="${G('hasta')}" data-t="text" value="${esc(sel.hasta)}"></label><label class="f">Actualización (%)${numIn(G('actualizacion'), sel.actualizacion, 'pct')}</label><label class="f">Honorarios de dirección (%)${numIn(G('honorarios'), sel.honorarios, 'pct')}</label></div>`, sel.bloq)}
  <section class="panel"><h3>Índices de ajuste al comitente</h3><p class="small mute">Multiplican los precios del presupuesto en todos los certificados generales de esta obra. 1 = sin ajuste, 1,12 = 12 % más. El índice de un ítem manda sobre el del rubro, y el del rubro sobre el general. Vacío toma el de arriba.</p>
  <label class="f" style="max-width:260px">Índice general${numIn(P_('indCliente', 'general'), K.general ?? 1)}</label>
  <div class="scroll"><table><thead><tr><th>Rubro</th><th class="n">Presupuesto base</th><th class="n">Índice</th><th class="n">Al comitente</th><th></th></tr></thead><tbody>
  ${x.rubros.map(r => `<tr><td>${esc(r.r.cod)}. ${esc(r.r.nombre)}</td><td class="n">${money(r.base)}</td><td class="n">${coefIn(mapR, r.r.cod, K.rubros?.[r.r.cod], K.general ?? 1)}</td><td class="n">${money(r.total)}</td><td class="small mute">${r.ls.some(l => K.items?.[l.r.it.cod] != null) ? 'con ítems ajustados' : coefTxt(K.rubros?.[r.r.cod] ?? K.general ?? 1)}</td></tr>`).join('')}
  <tr class="tot"><td>Total obra</td><td class="n">${money(x.base)}</td><td></td><td class="n">${money(x.total)}</td><td class="small">${coefTxt(x.base ? x.total / x.base : 1)}</td></tr></tbody></table></div>
  <details style="margin-top:10px"><summary>Índice por ítem</summary><div class="scroll" style="max-height:50vh"><table><thead><tr><th>N°</th><th>Ítem</th><th class="n">P.U. presupuesto</th><th class="n">Índice</th><th class="n">P.U. comitente</th></tr></thead><tbody>
  ${x.rubros.map(r => `<tr class="rub"><td>${esc(r.r.cod)}</td><td colspan="4">${esc(r.r.nombre)}</td></tr>` + r.ls.map(l => `<tr><td>${esc(l.r.it.cod)}</td><td>${esc(l.r.it.desc)}</td><td class="n">${money2(l.r.pu)}</td><td class="n">${coefIn(mapI, l.r.it.cod, K.items?.[l.r.it.cod], K.rubros?.[r.r.cod] ?? K.general ?? 1)}</td><td class="n">${money2(l.pu)}</td></tr>`).join('')).join('')}
  </tbody></table></div></details></section>
  ${generalTablas(x)}
  <h3 style="margin-top:18px">Control interno: contratos y subcontratos del período <span class="tag">no se imprime</span></h3><div class="scroll"><table><thead><tr><th>Contratista</th><th>Contrato</th><th>Cert. N°</th><th class="n">Monto contrato</th><th class="n">Certificado período</th><th class="n">Actualización</th><th class="n">Fondo reparo</th><th class="n">Desc. anticipo</th><th class="n">A pagar</th><th class="n">Avance acum.</th></tr></thead><tbody>
  ${x.contratos.map(c => `<tr><td>${esc(c.c.contratista)}</td><td>${esc(c.c.nombre)}</td><td>${c.per.map(p => String(p.cert.n).padStart(2, '0')).join(', ') || '—'}</td><td class="n">${money(c.monto)}</td><td class="n">${money(c.sub)}</td><td class="n">${c.red ? money(c.red) : ''}</td><td class="n">${money(c.fondo)}</td><td class="n">${c.anticipo ? money(c.anticipo) : ''}</td><td class="n"><b>${money(c.total)}</b></td><td class="n">${pct(c.monto ? c.acum / c.monto : 0)}</td></tr>`).join('')}
  <tr class="tot"><td colspan="4">Total contratistas</td><td class="n">${money(sum(x.contratos.map(c => c.sub)))}</td><td class="n">${money(sum(x.contratos.map(c => c.red)))}</td><td class="n">${money(sum(x.contratos.map(c => c.fondo)))}</td><td class="n">${money(sum(x.contratos.map(c => c.anticipo)))}</td><td class="n">${money(x.aPagar)}</td><td></td></tr>
  <tr><td colspan="8">Certificado al comitente (sin honorarios) menos certificado de contratistas</td><td class="n"><b>${money(x.dif)}</b></td><td></td></tr></tbody></table></div>`;
};
function generalTablas(x, detalle) {
  const fila = (r, cls) => `<tr class="${cls}"><td>${esc(r.r.cod)}</td><td>${esc(r.r.nombre)}</td><td class="n">${money(r.total)}</td><td class="n">${money(r.ant)}</td><td class="n">${r.act ? money(r.act) : ''}</td><td class="n">${money(r.acum)}</td><td class="n">${pct(r.total ? r.acum / r.total : 0)}</td></tr>`;
  const item = l => `<tr><td>${esc(l.r.it.cod)}</td><td>${esc(l.r.it.desc)} <span class="mute small">${esc(l.r.it.u)} ${qty(l.q)} × ${money2(l.pu)}</span></td><td class="n">${money(l.total)}</td><td class="n">${l.ant ? money(l.ant) : ''}</td><td class="n">${l.act ? money(l.act) : ''}</td><td class="n">${l.acum ? money(l.acum) : ''}</td><td class="n">${pct(l.q ? l.acumQ / l.q : 0)}</td></tr>`;
  return `<h3 style="margin-top:14px">Avance de obra ${detalle ? 'por ítem' : 'por rubro'}</h3><div class="scroll"><table><thead><tr><th>N°</th><th>${detalle ? 'Rubro / ítem' : 'Rubro'}</th><th class="n">Presupuesto</th><th class="n">Anterior</th><th class="n">Este certificado</th><th class="n">Acumulado</th><th class="n">% avance</th></tr></thead><tbody>
  ${x.rubros.map(r => fila(r, detalle ? 'rub' : '') + (detalle ? r.ls.filter(l => l.acum).map(item).join('') : '')).join('')}
  <tr class="tot"><td></td><td>Total obra</td><td class="n">${money(x.total)}</td><td class="n">${money(x.avAnt)}</td><td class="n">${money(x.periodo)}</td><td class="n">${money(x.avAcum)}</td><td class="n">${pct(x.total ? x.avAcum / x.total : 0)}</td></tr></tbody></table></div>
  <div class="scroll" style="margin-top:12px;max-width:640px;margin-left:auto"><table><tbody>
  <tr><td>Certificado del período</td><td class="n">${money(x.periodo)}</td></tr>
  ${x.act ? `<tr><td>Actualización ${pct(x.g.actualizacion, 2)}</td><td class="n">${money(x.act)}</td></tr>` : ''}
  ${x.hon ? `<tr><td>Honorarios de dirección ${pct(x.g.honorarios, 1)}</td><td class="n">${money(x.hon)}</td></tr>` : ''}
  <tr class="tot"><td>Total del certificado (sin IVA)</td><td class="n">${money(x.totalCliente)}</td></tr></tbody></table></div>`;
}
const docGeneral = (o, n) => { const g = o.generales.find(y => y.n === +n); const x = generalCalc(o, g);
  return rotulo(o, `Certificado general N° ${String(g.n).padStart(2, '0')}`, `Período ${fDate(g.desde)} al ${fDate(g.hasta)}`) + `<h1>Certificado general de obra N° ${String(g.n).padStart(2, '0')}</h1>
  <p>Trabajos ejecutados y medidos entre el ${fDate(g.desde)} y el ${fDate(g.hasta)}, con el avance de obra acumulado a esa fecha.</p>${generalTablas(x, true)}
  <div class="firmas"><div>Dirección técnica</div><div>Conformidad del comitente</div></div>`; };
function pie(x, ci) {
  const ed = x.ultimo && !x.cert.bloq && !x.contrato.redet?.activa;
  return `<div class="scroll" style="margin-top:12px;max-width:640px;margin-left:auto"><table><tbody>
  <tr><td>Subtotal certificado N° ${String(x.cert.n).padStart(2, '0')}</td><td class="n">${money(x.subtotal)}</td></tr>
  <tr><td>Actualización mano de obra ${x.contrato.redet?.activa ? `(índice base ${esc(x.contrato.redet.base)})` : ''} ${ed && ci != null ? `${numIn(P_('certificados', ci, 'actualizacion'), x.cert.actualizacion, 'pct')} %` : pct(x.redPct, 2)}</td><td class="n">${money(x.red)}</td></tr>
  <tr><td>Fondo de reparo ${pct(x.contrato.fondoReparo, 0)}</td><td class="n">${money(x.fondo)}</td></tr>
  ${x.contrato.anticipo ? `<tr><td>Descuento anticipo ${pct(x.contrato.anticipo, 0)} · saldo ${money(x.saldoAnticipo)}</td><td class="n">${money(x.anticipoDesc)}</td></tr>` : ''}
  <tr class="tot"><td>Total a pagar</td><td class="n">${money(x.total)}</td></tr></tbody></table></div>`;
}

/* ---------- Documentos imprimibles ---------- */
const docs = {general: docGeneral};
docs.presupuesto = (o, modo) => { const PP = presu(o); let P = {...PP.base, iva:PP.base.total * S.params.iva};
  if (modo === 'cliente') { const G = clienteFilas(o, PP), rows = G.flatMap(g => g.ls.map(l => ({...l.r, pu:l.puC, parc:l.parcC}))), total = sum(G.map(g => g.total));
    P = {rows, total, iva:total * S.params.iva, porRubro:G.map(g => ({r:g.rb, total:g.total, rows:rows.filter(r => r.it.rubro === g.rb.cod)}))}; }
  return rotulo(o, 'Presupuesto de obra', `Fecha base de precios: ${fDate(o.fechaPresu)}`) + `<h1>Presupuesto</h1>
  <table><thead><tr><th>N°</th><th>Designación</th><th>U.</th><th class="n">Cantidad</th><th class="n">Precio unitario</th><th class="n">Parcial</th><th class="n">Incid.</th></tr></thead><tbody>
  ${P.porRubro.map(g => `<tr class="rub"><td>${esc(g.r.cod)}</td><td colspan="4">${esc(g.r.nombre)}</td><td class="n">${money(g.total)}</td><td class="n">${pct(P.total ? g.total / P.total : 0)}</td></tr>` + g.rows.map(r => `<tr><td>${esc(r.it.cod)}</td><td>${esc(r.it.desc)}</td><td>${esc(r.it.u)}</td><td class="n">${qty(r.it.q)}</td><td class="n">${money2(r.pu)}</td><td class="n">${money(r.parc)}</td><td class="n">${pct(P.total ? r.parc / P.total : 0, 2)}</td></tr>`).join('')).join('')}
  <tr class="tot"><td></td><td colspan="4">Total sin IVA</td><td class="n">${money(P.total)}</td><td></td></tr><tr><td></td><td colspan="4">IVA ${pct(S.params.iva, 0)}</td><td class="n">${money(P.iva)}</td><td></td></tr><tr class="tot"><td></td><td colspan="4">Total con IVA</td><td class="n">${money(P.total + P.iva)}</td><td></td></tr></tbody></table>
  <h2>Resumen por rubro</h2><table><tbody>${P.porRubro.map(g => `<tr><td>${esc(g.r.nombre)}</td><td style="width:45%"><div class="bar plan" style="width:${P.total ? g.total / P.total * 100 : 0}%"></div></td><td class="n">${money(g.total)}</td></tr>`).join('')}</tbody></table>
  ${o.obs?.length ? `<h2>Observaciones</h2><ul>${o.obs.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}<div class="firmas"><div>Dirección técnica</div><div>Conformidad del comitente</div></div>`; };
docs.adicional = (o, n) => { const P = presu(o), x = P.adic.find(y => y.a.n === +n), a = x.a, N = String(a.n).padStart(2, '0');
  return rotulo(o, `Adicional N° ${N}`, `${a.aprobado ? `Aprobado el ${fDate(a.aprobado)}` : `Fecha ${fDate(a.fecha)}`}`) + `<h1>Adicional N° ${N}${a.titulo ? ` · ${esc(a.titulo)}` : ''}</h1>
  <p>Trabajos adicionales no incluidos en el presupuesto base${o.bloqueo ? ` del ${fDate(o.bloqueo.fecha)}` : ''}. Se ejecutarán una vez aprobados por el comitente.</p>
  <table><thead><tr><th>N°</th><th>Designación</th><th>U.</th><th class="n">Cantidad</th><th class="n">Precio unitario</th><th class="n">Parcial</th></tr></thead><tbody>
  ${x.rows.map(r => `<tr><td>${esc(r.it.cod)}</td><td>${esc(r.it.desc)}</td><td>${esc(r.it.u)}</td><td class="n">${qty(r.it.q)}</td><td class="n">${money2(r.pu)}</td><td class="n">${money(r.parc)}</td></tr>`).join('')}
  <tr class="tot"><td></td><td colspan="4">Total adicional sin IVA</td><td class="n">${money(x.total)}</td></tr><tr><td></td><td colspan="4">IVA ${pct(S.params.iva, 0)}</td><td class="n">${money(x.total * S.params.iva)}</td></tr><tr class="tot"><td></td><td colspan="4">Total con IVA</td><td class="n">${money(x.total * (1 + S.params.iva))}</td></tr></tbody></table>
  <table style="margin-top:14px;max-width:420px;margin-left:auto"><tbody><tr><td>Presupuesto base</td><td class="n">${money(P.base.total)}</td></tr>${P.adic.filter(y => y.a.aprobado && y.a.n < a.n).map(y => `<tr><td>Adicional N° ${String(y.a.n).padStart(2, '0')} aprobado</td><td class="n">${money(y.total)}</td></tr>`).join('')}<tr><td>Este adicional</td><td class="n">${money(x.total)}</td></tr></tbody></table>
  <div class="firmas"><div>Dirección técnica</div><div>Aprobación del comitente</div></div>`; };
docs.plan = (o, modo) => { if (modo === 'mat') return rotulo(o, 'Plan de mano de obra y compras de materiales', `Inicio ${fDate(o.inicio)} · ${o.semanas} ${pL(o).pl}`) + `<h1>Plan de mano de obra y compras de materiales</h1>` + planMatHtml(o, true);
  const CL = modo === 'cliente', PL = plan(o, CL), W = o.semanas, P = PL.P, pv = PL.pv;
  return rotulo(o, CL ? 'Plan de trabajo y curva de certificación' : 'Plan de trabajo y curva de inversión', `Inicio ${fDate(o.inicio)} · ${W} ${pL(o).pl}`) + `<h1>${CL ? 'Plan de trabajo y curva de certificación' : 'Plan de trabajo y curva de inversión'}</h1><div class="chart" data-chart="curva" data-modo="${CL ? 'cliente' : ''}"></div>
  <div class="legend"><span><i style="background:var(--plan)"></i>Inversión ${pL(o).adj}</span><span><i style="background:var(--plan);height:2px"></i>Acumulado plan</span>${PL.puntos.length ? `<span><i style="background:var(--brick)"></i>${CL ? 'Certificados generales' : 'Certificado'}</span>` : ''}</div>
  <h2>Plan por rubro</h2><table><thead><tr><th>Rubro</th><th class="n">Monto</th><th style="width:60%">${pL(o).uno} 1 a ${W}</th></tr></thead><tbody>
  ${P.porRubro.map(g => { const ws = Array(W).fill(0); g.rows.forEach(r => (r.it.plan || []).forEach((p, w) => { if (w < W) ws[w] += p * pv(r); })); const a = ws.findIndex(v => v > 0), b = W - 1 - [...ws].reverse().findIndex(v => v > 0);
    return `<tr><td>${esc(g.r.nombre)}</td><td class="n">${money(sum(g.rows.map(pv)))}</td><td><div style="position:relative;height:12px;background:#eee"><div class="bar plan" style="position:absolute;height:12px;left:${a / W * 100}%;width:${(b - a + 1) / W * 100}%"></div></div></td></tr>`; }).join('')}</tbody></table>
  <h2>Inversión ${pL(o).por}</h2><table><thead><tr><th>${pL(o).uno}</th><th>Desde</th><th class="n">Inversión</th><th class="n">Acumulado</th><th class="n">% acum.</th></tr></thead><tbody>
  ${PL.sem.map((v, w) => `<tr><td>${w + 1}</td><td>${fDate(pIni(o, w))}</td><td class="n">${money(v)}</td><td class="n">${money(PL.acum[w])}</td><td class="n">${pct(PL.total ? PL.acum[w] / PL.total : 0)}</td></tr>`).join('')}</tbody></table>`; };
const certDe = (o, n) => { const c = o.contratos.find(x => x.id === S.ui.contrato) || o.contratos[0]; return certChain(o, c).find(x => x.cert.n === n); };
docs.certificado = (o, n) => { const x = certDe(o, +n); if (!x) return '<p>Sin datos.</p>';
  return rotulo(o, `Certificado N° ${String(x.cert.n).padStart(2, '0')}`, `${esc(x.contrato.nombre)} · ${fDate(x.cert.fecha)}`) + `<h1>Certificado de obra N° ${String(x.cert.n).padStart(2, '0')}</h1><p>Contratista: <b>${esc(x.contrato.contratista)}</b></p>
  <table><thead><tr><th>N°</th><th>Ítem</th><th>U.</th><th class="n">Cant.</th><th class="n">P.U.</th><th class="n">Ant. %</th><th class="n">Act. %</th><th class="n">Acum. %</th><th class="n">Anterior $</th><th class="n">Actual $</th><th class="n">Acumulado $</th></tr></thead><tbody>
  ${x.lines.filter(l => l.acumQ || l.q).map(l => `<tr><td>${esc(l.cod)}</td><td>${esc(l.r.it.desc)}</td><td>${esc(l.r.it.u)}</td><td class="n">${qty(l.q)}</td><td class="n">${money(l.pu)}</td><td class="n">${pct(l.q ? l.antQ / l.q : 0)}</td><td class="n">${l.actQ ? pct(l.actQ / l.q) : ''}</td><td class="n">${pct(l.q ? l.acumQ / l.q : 0)}</td><td class="n">${money(l.ant)}</td><td class="n">${l.act ? money(l.act) : ''}</td><td class="n">${money(l.acum)}</td></tr>`).join('')}
  </tbody></table>${pie(x)}<div class="firmas"><div>Contratista</div><div>Dirección técnica</div></div>`; };
docs.medicion = (o, n) => { const x = certDe(o, +n); if (!x) return '<p>Sin datos.</p>';
  return rotulo(o, `Hoja de medición – Certificado N° ${String(x.cert.n).padStart(2, '0')}`, `${esc(x.contrato.nombre)} · ${fDate(x.cert.fecha)}`) + `<h1>Hoja de medición</h1><p>Medición conjunta con el contratista <b>${esc(x.contrato.contratista)}</b>. Las cantidades del período se trasladan al certificado.</p>
  <table><thead><tr><th>N°</th><th>Ítem</th><th>U.</th><th class="n">Cant. contrato</th><th class="n">Medido anterior</th><th class="n">Medido período</th><th class="n">Medido acumulado</th><th class="n">Saldo</th><th>Observaciones</th></tr></thead><tbody>
  ${x.lines.map(l => `<tr><td>${esc(l.cod)}</td><td>${esc(l.r.it.desc)}</td><td>${esc(l.r.it.u)}</td><td class="n">${qty(l.q)}</td><td class="n">${qty(l.antQ)}</td><td class="n"><b>${l.actQ ? qty(l.actQ) : ''}</b></td><td class="n">${qty(l.acumQ)}</td><td class="n">${qty(l.q - l.acumQ)}</td><td style="min-width:120px"></td></tr>`).join('')}
  </tbody></table><div class="firmas"><div>Por el contratista</div><div>Por la dirección técnica</div></div>`; };
docs.contratoBase = (o, id) => { const c = o.contratos.find(x => x.id === id); const P = presu(o), rows = contratoRows(o, c, P), m = montoContrato(o, c, P);
  const rub = o.rubros.filter(r => c.rubros.includes(r.cod)).map(r => r.nombre).join(', ');
  const cl = [
    ['Partes', `Entre ${c.contratante === 'estudio' ? `${esc(estudio().nombre)}${estudio().cuit ? `, CUIT ${esc(estudio().cuit)}` : ''}${estudio().domicilio ? `, con domicilio en ${esc(estudio().domicilio)}` : ''}` : esc(o.comitente)}, en adelante EL COMITENTE, y ${esc(c.contratista)}${c.cuit ? `, CUIT ${esc(c.cuit)}` : ''}, en adelante EL CONTRATISTA, se celebra el presente contrato de locación de obra, sujeto a las cláusulas siguientes.`],
    ['Objeto', `${c.contratante === 'estudio' ? `El presente es un subcontrato de la obra que EL COMITENTE ejecuta para ${esc(o.comitente || 'su comitente')}. EL CONTRATISTA no tiene relación contractual con ese comitente y responde únicamente ante EL COMITENTE. ` : ''}EL CONTRATISTA se obliga a ejecutar ${c.tipo === 'MO' ? 'la mano de obra' : 'la provisión de materiales y mano de obra'} de los rubros ${esc(rub)} de la obra ${esc(o.nombre)}, ubicada en ${esc(o.ubicacion)}, conforme a planos, pliego de especificaciones técnicas y el listado de ítems anexo, que forman parte de este contrato.`],
    ['Precio', `El precio total se fija en ${money(m)} (sin IVA), por el sistema de ${esc((c.modalidad || 'unidad de medida').toLowerCase())}: se pagarán las cantidades efectivamente ejecutadas y medidas a los precios unitarios del anexo.`],
    ['Plazo', `El plazo de ejecución es de ${plazoTxt(c)} desde el ${fDate(c.fecha)}, con vencimiento el ${fDate(plazoFin(c))}. Las órdenes de trabajo podrán fijar plazos parciales por frente de obra.`],
    c.anticipo > 0 && ['Anticipo', `EL COMITENTE abonará un anticipo financiero del ${pct(c.anticipo, 0)} del monto del contrato (${money(c.anticipo * m)}), que se descontará en igual porcentaje de cada certificado hasta su cancelación total.`],
    ['Medición y certificación', `Los trabajos se medirán en forma conjunta entre la dirección técnica y EL CONTRATISTA. ${esc(c.pago || '')} Cada certificado es acumulativo: indica lo ejecutado anteriormente, lo del período y el acumulado, y ningún ítem podrá superar el 100 % de su cantidad sin una orden de ampliación firmada.`],
    c.fondoReparo > 0 && ['Fondo de reparo', `De cada certificado se retendrá el ${pct(c.fondoReparo, 0)} en concepto de fondo de reparo, que se devolverá a la recepción definitiva, sin intereses, deducidos los gastos de reparaciones que correspondan. Podrá sustituirse por póliza de caución.`],
    ['Redeterminación de precios', c.redet?.activa ? `Los precios se actualizarán en cada certificado por la variación del índice de referencia pactado entre el mes base ${esc(c.redet.base)} y el mes del certificado.` : 'Las actualizaciones de mano de obra se aplicarán según las escalas salariales UOCRA vigentes, con el porcentaje que se acuerde en cada certificado.'],
    ['Obligaciones laborales y seguros', 'EL CONTRATISTA es el único empleador de su personal y deberá acreditar el cumplimiento del convenio UOCRA, la inscripción en el IERIC, la cobertura de ART con nómina actualizada, seguro de vida obligatorio y de responsabilidad civil, y el programa de seguridad e higiene de la obra (Ley 19.587 y Decreto 911/96).'],
    ['Recepción', 'Concluidos los trabajos se labrará el acta de recepción provisoria. Transcurrido un plazo de garantía de 180 días sin observaciones, se otorgará la recepción definitiva.'],
    ['Rescisión y jurisdicción', 'El incumplimiento grave de cualquiera de las partes habilitará la rescisión previa intimación fehaciente por 10 días. Para toda cuestión las partes se someten a los tribunales ordinarios de San Miguel de Tucumán.']];
  return rotulo(o, 'Contrato de locación de obra', esc(c.nombre)) + `<h1>Contrato de locación de obra</h1><p class="small" style="color:#a15c00">Modelo de contrato para revisar con su asesor legal antes de firmar.</p>
  ${cl.filter(Boolean).map(([t, x], k) => `<p class="clausula"><b>${k + 1}. ${t}.</b> ${x}</p>`).join('')}
  <h2>Anexo: ítems y precios unitarios</h2><table><thead><tr><th>N°</th><th>Ítem</th><th>U.</th><th class="n">Cantidad</th><th class="n">P.U.</th><th class="n">Parcial</th></tr></thead><tbody>
  ${rows.map(r => `<tr><td>${esc(r.it.cod)}</td><td>${esc(r.it.desc)}</td><td>${esc(r.it.u)}</td><td class="n">${qty(r.it.q)}</td><td class="n">${money2(precioContrato(c, r))}</td><td class="n">${money(precioContrato(c, r) * r.it.q)}</td></tr>`).join('')}
  <tr class="tot"><td></td><td colspan="4">Monto del contrato sin IVA</td><td class="n">${money(m)}</td></tr></tbody></table>
  <p class="clausula">En prueba de conformidad se firman dos ejemplares de un mismo tenor en San Miguel de Tucumán, a los ____ días del mes de __________ de ______.</p><div class="firmas"><div>EL COMITENTE</div><div>EL CONTRATISTA</div></div>`; };
// contratante: el comitente de la obra (contrato directo) o el estudio (subcontrato)
const estudio = () => S.params.estudio ||= {nombre:'Saez Sanchez Arquitectos', cuit:'', domicilio:''};
docs.contrato = (o, id) => { const c = o.contratos.find(x => x.id === id), h = docs.contratoBase(o, id);
  return c?.contratante === 'estudio' ? h.replace(/EL COMITENTE/g, 'EL CONTRATANTE').replace(/EL CONTRATISTA/g, 'EL SUBCONTRATISTA').replace(/contrato de locación de obra/, 'subcontrato de locación de obra') : h; };
docs.orden = (o, k) => { const x = o.ordenes[+k], c = o.contratos.find(y => y.id === x.contrato); const its = o.items.filter(i => x.items.includes(i.cod));
  return rotulo(o, `Orden de trabajo N° ${String(x.n).padStart(2, '0')}`, `${esc(c?.nombre || '')} · ${fDate(x.fecha)}`) + `<h1>Orden de trabajo N° ${String(x.n).padStart(2, '0')}</h1>
  <p>Se ordena a <b>${esc(c?.contratista || '')}</b> ejecutar: <b>${esc(x.titulo)}</b>, con un plazo de ${plazoTxt(x)} a partir del ${fDate(x.fecha)} (hasta el ${fDate(plazoFin(x))}).</p>
  <table><thead><tr><th>N°</th><th>Ítem</th><th>U.</th><th class="n">Cantidad contrato</th></tr></thead><tbody>${its.map(i => `<tr><td>${esc(i.cod)}</td><td>${esc(i.desc)}</td><td>${esc(i.u)}</td><td class="n">${qty(i.q)}</td></tr>`).join('')}</tbody></table>
  <h2>Indicaciones</h2><p>${esc(x.obs || '—')}</p><p class="small">Los trabajos se ejecutarán según pliego de especificaciones técnicas y planos vigentes. Cualquier trabajo adicional requiere orden escrita.</p><div class="firmas"><div>Dirección técnica</div><div>Recibí conforme – contratista</div></div>`; };
docs.pliego = o => { const cfg = S.ui.pliego || {rubros:o.rubros.map(r => r.cod)}; const rs = o.rubros.filter(r => cfg.rubros.includes(r.cod));
  return rotulo(o, 'Pedido de cotización', `Cierre: ${fDate(cfg.cierre)}`, true) + `<h1>Pedido de cotización</h1>
  <p>Se solicita cotización de ${rs.length === 1 ? 'el rubro' : 'los rubros'} ${esc(rs.map(r => r.nombre).join(', '))} para la obra ${esc(o.nombre)} (${esc(o.ubicacion)}). Las cantidades son de referencia: el oferente debe verificarlas sobre planos.</p>
  <h2>1. Condiciones de la cotización</h2><ul><li>Presentar la oferta antes del ${fDate(cfg.cierre)}, con precios unitarios sin IVA, discriminando materiales y mano de obra.</li><li>Plazo de obra estimado: ${esc(plazoTxt({plazoDias:cfg.plazo, plazoU:cfg.plazoU}))}.</li><li>Certificación quincenal por avance medido; fondo de reparo del 5 % sobre cada certificado.</li><li>Mantenimiento de oferta: 30 días.</li><li>Adjuntar constancias de ART, seguro de vida, inscripción IERIC y referencias de obras similares.</li><li>Los trabajos se cotizarán según el pliego de especificaciones técnicas y condiciones generales que se adjunta.</li></ul>
  <h2>2. Planilla de cotización</h2><table><thead><tr><th>N°</th><th>Ítem</th><th>U.</th><th class="n">Cantidad</th><th class="n" style="width:14%">P.U. material</th><th class="n" style="width:14%">P.U. mano de obra</th><th class="n" style="width:14%">Parcial</th></tr></thead><tbody>
  ${rs.map(r => `<tr class="rub"><td>${esc(r.cod)}</td><td colspan="6">${esc(r.nombre)}</td></tr>` + o.items.filter(i => i.rubro === r.cod).map(i => `<tr><td>${esc(i.cod)}</td><td>${esc(i.desc)}</td><td>${esc(i.u)}</td><td class="n">${qty(i.q)}</td><td></td><td></td><td></td></tr>`).join('')).join('')}
  <tr class="tot"><td></td><td colspan="5">Total cotizado sin IVA</td><td></td></tr></tbody></table>
  <div class="firmas"><div>Firma y sello del oferente</div><div>Fecha</div></div>`; };
docs.especificaciones = o => { const cfg = S.ui.pliego || {rubros:o.rubros.map(r => r.cod)}; const rs = o.rubros.filter(r => cfg.rubros.includes(r.cod));
  return rotulo(o, 'Pliego de especificaciones técnicas', esc(rs.map(r => r.nombre).join(', ')), true) + `<h1>Pliego de especificaciones técnicas y condiciones generales</h1>
  <p>Rubros: ${esc(rs.map(r => r.cod + '. ' + r.nombre).join(' · '))}. Obra: ${esc(o.nombre)} (${esc(o.ubicacion)}).</p>
  <h2>1. Especificaciones técnicas</h2>${specIntro(o).split('\n').map(x => x.trim()).filter(Boolean).map(x => `<p class="clausula">${esc(x)}</p>`).join('')}${rs.filter(r => specRubro(o, r)).length ? `<h3 style="margin-top:10px">Observaciones por rubro</h3>${rs.filter(r => specRubro(o, r)).map(r => `<p class="clausula"><b>${esc(r.cod)}. ${esc(r.nombre)}:</b> ${esc(specRubro(o, r))}</p>`).join('')}` : ''}
  <h2>2. Condiciones generales</h2><ul>${condGen(o).split('\n').map(x => x.trim()).filter(Boolean).map(x => `<li class="clausula">${esc(x)}</li>`).join('')}</ul><div class="firmas"><div>Firma y sello del contratista</div><div>Dirección técnica</div></div>`; };
docs.pedido = o => {
  const prov = S.ui.prov || '';
  const L = compras(o).filter(x => !['Comprado', 'En depósito'].includes(x.estado) && (!prov || o.compras[x.ins.cod]?.proveedor === prov));
  return `<div class="rotulo" style="grid-template-columns:2fr 1fr"><div><span class="k">Pedido de materiales</span><span class="t">${prov ? 'Proveedor: ' + esc(prov) : 'Pedido de cotización y entrega'}</span><br>Fecha del pedido: ${fDate(today())}</div>
    <div><span class="k">Lugar de entrega</span>${esc(o.ubicacion)}<br><span class="k">Referencia</span>Pedido N° ${today().replace(/-/g, '').slice(2)}</div></div>
  <h1>Pedido de materiales</h1><p>Solicitamos cotización y entrega en obra de los siguientes materiales, respetando las fechas indicadas. Indicar precio unitario sin IVA, marca, plazo de entrega y condiciones de pago.</p>
  <table><thead><tr><th>N°</th><th>Material</th><th class="n">Cantidad</th><th>U.</th><th class="n">Envases</th><th>Entregar en obra antes del</th><th class="n" style="width:13%">P.U. cotizado</th><th class="n" style="width:13%">Total</th></tr></thead><tbody>
  ${L.map((x, k) => `<tr><td>${k + 1}</td><td>${esc(x.ins.desc)}</td><td class="n">${qty(x.q)}</td><td>${esc(x.ins.u)}</td><td class="n">${x.pres > 1 ? `${x.envases} × ${qty(x.pres)}` : ''}</td><td>${fDate(x.comprarAntes)}</td><td></td><td></td></tr>`).join('') || '<tr><td colspan="8">No hay materiales pendientes para este proveedor.</td></tr>'}
  <tr class="tot"><td></td><td colspan="6">Total cotizado sin IVA</td><td></td></tr></tbody></table>
  <h2>Condiciones</h2><ul><li>Entrega en obra, en horario a coordinar. Descarga a cargo del proveedor salvo acuerdo.</li><li>Se aceptan marcas equivalentes previa consulta.</li><li>Facturar a nombre que se indicará al confirmar el pedido.</li></ul>
  <div class="firmas"><div>Solicitado por</div><div>Conformidad del proveedor</div></div>`;
};
docs.compras = o => { const L = compras(o);
  return rotulo(o, 'Listado de materiales para compra anticipada', `${S.params.anticipoCompraDias} días de anticipación`) + `<h1>Listado de materiales</h1>
  <table><thead><tr><th>Entregar en obra antes del</th><th>Insumo</th><th class="n">Cantidad</th><th>U.</th><th class="n">Envases</th><th class="n">Costo estimado</th><th>Estado</th></tr></thead><tbody>
  ${L.map(x => `<tr><td>${fDate(x.comprarAntes)}</td><td>${esc(x.ins.desc)}</td><td class="n">${qty(x.q)}</td><td>${esc(x.ins.u)}</td><td class="n">${x.pres > 1 ? `${x.envases} × ${qty(x.pres)}` : ''}</td><td class="n">${money(x.costo)}</td><td>${esc(x.estado)}</td></tr>`).join('')}
  <tr class="tot"><td colspan="5">Total estimado sin IVA</td><td class="n">${money(sum(L.map(x => x.costo)))}</td><td></td></tr></tbody></table>`; };
/* ---------- Exportar a Excel (.xlsx mínimo, sin librerías) ---------- */
const XLSX_ST = {b:1, n:2, nb:3, h:4, in:5, w:6, t:7, q:8, p:9, pb:10}; // estilos definidos en xlsxStyles
const xlsxStyles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0.00"/><numFmt numFmtId="165" formatCode="#,##0.###"/></numFmts>
<fonts count="3"><font><sz val="10"/><name val="Arial"/></font><font><b/><sz val="10"/><name val="Arial"/></font><font><b/><sz val="14"/><name val="Arial"/></font></fonts>
<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE9EBED"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFF6D5"/></patternFill></fill></fills>
<borders count="2"><border/><border><left style="thin"><color rgb="FFBBBBBB"/></left><right style="thin"><color rgb="FFBBBBBB"/></right><top style="thin"><color rgb="FFBBBBBB"/></top><bottom style="thin"><color rgb="FFBBBBBB"/></bottom></border></borders>
<cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="11"><xf/>
<xf fontId="1" applyFont="1"/>
<xf numFmtId="164" borderId="1" applyNumberFormat="1" applyBorder="1"/>
<xf numFmtId="164" fontId="1" fillId="2" borderId="1" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>
<xf fontId="1" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1"><alignment wrapText="1" vertical="center"/></xf>
<xf numFmtId="164" fillId="3" borderId="1" applyNumberFormat="1" applyFill="1" applyBorder="1"/>
<xf borderId="1" applyBorder="1"><alignment wrapText="1" vertical="top"/></xf>
<xf fontId="2" applyFont="1"/>
<xf numFmtId="165" borderId="1" applyNumberFormat="1" applyBorder="1"/><xf numFmtId="10" borderId="1" applyNumberFormat="1" applyBorder="1"/><xf numFmtId="10" fontId="1" fillId="2" borderId="1" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
const xEsc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const colL = i => { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = (i - m - 1) / 26; } return s; };
function xlsxSheet(rows, widths, merges = []) {
  const body = rows.map((r, ri) => `<row r="${ri + 1}">${(r || []).map((c, ci) => { if (c == null || c === '') return ''; const x = typeof c === 'object' ? c : {v:c};
    const ref = colL(ci) + (ri + 1), s = x.s ? ` s="${XLSX_ST[x.s]}"` : '';
    if (x.f) return `<c r="${ref}"${s}><f>${xEsc(x.f)}</f></c>`;
    if (x.v == null || x.v === '') return s ? `<c r="${ref}"${s}/>` : '';
    return typeof x.v === 'number' ? `<c r="${ref}"${s}><v>${x.v}</v></c>` : `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${xEsc(x.v)}</t></is></c>`; }).join('')}</row>`).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${body}</sheetData>${merges.length ? `<mergeCells count="${merges.length}">${merges.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : ''}<pageSetup paperSize="9" orientation="portrait"/></worksheet>`;
}
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = t[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }; })();
function zipStore(files) { // ZIP sin compresión
  const enc = new TextEncoder(), parts = [], cen = []; let off = 0;
  for (const [name, txt] of files) { const n = enc.encode(name), d = enc.encode(txt), crc = CRC(d);
    const h = new DataView(new ArrayBuffer(30)); h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint32(14, crc, true); h.setUint32(18, d.length, true); h.setUint32(22, d.length, true); h.setUint16(26, n.length, true);
    parts.push(new Uint8Array(h.buffer), n, d);
    const c = new DataView(new ArrayBuffer(46)); c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint32(16, crc, true); c.setUint32(20, d.length, true); c.setUint32(24, d.length, true); c.setUint16(28, n.length, true); c.setUint32(42, off, true);
    cen.push(new Uint8Array(c.buffer), n); off += 30 + n.length + d.length; }
  const cs = cen.reduce((a, b) => a + b.length, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, cs, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...cen, new Uint8Array(e.buffer)], {type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
function descargarXlsx(nombre, hoja, rows, widths, merges) {
  const blob = zipStore([
    ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${xEsc(hoja.slice(0, 31))}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],
    ['xl/styles.xml', xlsxStyles],
    ['xl/worksheets/sheet1.xml', xlsxSheet(rows, widths, merges)]]);
  guardarArchivo(nombre, blob);
  return blob;
}
const fx = s => ({v:s});
// Cualquier documento imprimible pasado a Excel: textos como filas, tablas con números reales
function xlsxDesdeDoc(el, nombre) {
  const R = [], merges = []; let maxC = 2;
  const num = t => { const x = t.replace(/\s/g, ''); if (/^-?\$?-?[\d.]+(,\d+)?$/.test(x)) return {n:parseFloat(x.replace(/\$/g, '').replace(/\./g, '').replace(',', '.'))}; if (/^-?[\d.]+(,\d+)?%$/.test(x)) return {n:parseFloat(x.replace('%', '').replace(/\./g, '').replace(',', '.')) / 100, p:1}; return null; };
  const rot = el.querySelector('.rotulo'); if (rot) { rot.querySelectorAll(':scope > div').forEach(d => R.push([d.innerText.replace(/\s*\n\s*/g, ' · ').trim()])); R.push([]); }
  const walk = node => { for (const c of node.children) {
    if (c.classList.contains('rotulo') || c.classList.contains('chart') || c.classList.contains('legend') || c.classList.contains('firmas')) continue;
    if (c.tagName === 'TABLE') { c.querySelectorAll('tr').forEach(tr => { const bold = tr.classList.contains('rub') || tr.classList.contains('tot'), row = []; let col = 0;
        tr.querySelectorAll('th,td').forEach(td => { const t = td.innerText.trim(), sp = +td.colSpan || 1, nn = td.tagName === 'TD' && td.classList.contains('n') && num(t);
          row[col] = td.tagName === 'TH' ? {v:t, s:'h'} : nn ? {v:nn.n, s:nn.p ? (bold ? 'pb' : 'p') : (bold ? 'nb' : 'n')} : {v:t, s:bold ? 'b' : 'w'};
          if (sp > 1) merges.push(`${colL(col)}${R.length + 1}:${colL(col + sp - 1)}${R.length + 1}`); col += sp; });
        maxC = Math.max(maxC, col); R.push(row); }); R.push([]); }
    else if (/^(H1|H2|H3)$/.test(c.tagName)) R.push([{v:c.innerText.trim(), s:c.tagName === 'H1' ? 't' : 'b'}]);
    else if (/^(UL|OL)$/.test(c.tagName)) c.querySelectorAll('li').forEach(li => R.push(['• ' + li.innerText.trim()]));
    else if (c.tagName === 'P') { const t = c.innerText.trim(); if (t) R.push([t]); }
    else if (c.children.length) walk(c); } };
  walk(el);
  const W = Array.from({length:maxC}, (_, i) => i === 1 ? 46 : 14); W[0] = maxC > 2 ? 10 : 60;
  return descargarXlsx(nombre, 'Hoja1', R, W, merges);
}
// Pedido de cotización a contratistas: celdas amarillas para completar, parciales y total con fórmulas
const xlsx = {};
xlsx.pliego = o => { const cfg = S.ui.pliego || {rubros:o.rubros.map(r => r.cod)}, rs = o.rubros.filter(r => cfg.rubros.includes(r.cod));
  const R = [[{v:'Pedido de cotización', s:'t'}], ['Obra', `${o.nombre} (${o.ubicacion})`], ['Rubros', rs.map(r => r.nombre).join(', ')], ['Presentar antes del', fDate(cfg.cierre)], ['Plazo de obra estimado', plazoTxt({plazoDias:cfg.plazo, plazoU:cfg.plazoU})],
    ['Completar las celdas amarillas con precios unitarios sin IVA. Las cantidades son de referencia: verificarlas sobre planos.'], [],
    ['N°', 'Ítem', 'U.', 'Cantidad', 'P.U. material', 'P.U. mano de obra', 'P.U. total', 'Parcial'].map(v => ({v, s:'h'}))];
  const parc = [];
  for (const r of rs) { R.push([{v:r.cod, s:'b'}, {v:r.nombre, s:'b'}]);
    for (const i of o.items.filter(x => x.rubro === r.cod)) { const n = R.length + 1; parc.push(`H${n}`);
      R.push([{v:i.cod, s:'w'}, {v:i.desc, s:'w'}, {v:i.u, s:'w'}, {v:+(+i.q || 0).toFixed(4), s:'q'}, {s:'in'}, {s:'in'}, {f:`E${n}+F${n}`, s:'n'}, {f:`D${n}*G${n}`, s:'n'}]); } }
  R.push([null, {v:'Total cotizado sin IVA', s:'b'}, null, null, null, null, null, {f:parc.length ? `SUM(${parc.join(',')})` : '0', s:'nb'}], [],
    [{v:'Condiciones', s:'b'}], ['Precios unitarios sin IVA, discriminando materiales y mano de obra. Mantenimiento de oferta: 30 días.'], ['Certificación quincenal por avance medido; fondo de reparo del 5 % sobre cada certificado.'], ['Adjuntar constancias de ART, seguro de vida, inscripción IERIC y referencias de obras similares.'], ['Rige el pliego de especificaciones técnicas y condiciones generales que se adjunta.'], [], ['Oferente', ''], ['CUIT', ''], ['Fecha', '']);
  return descargarXlsx(`Pedido de cotizacion - ${rs.map(r => r.nombre).join(', ').slice(0, 60)}.xlsx`, 'Cotización', R, [8, 52, 7, 11, 15, 15, 15, 17]); };
// Pedido de materiales al proveedor: sin datos del comitente ni precios estimados
xlsx.pedido = o => { const prov = S.ui.prov || '', ref = today().replace(/-/g, '').slice(2);
  const L = compras(o).filter(x => !['Comprado', 'En depósito'].includes(x.estado) && (!prov || o.compras[x.ins.cod]?.proveedor === prov));
  const R = [[{v:'Pedido de materiales', s:'t'}], ['Referencia', `Pedido N° ${ref}`], ['Proveedor', prov || ''], ['Fecha del pedido', fDate(today())], ['Lugar de entrega', o.ubicacion],
    ['Indicar precio unitario sin IVA (celdas amarillas), marca, plazo de entrega y condiciones de pago.'], [],
    ['N°', 'Material', 'Cantidad', 'U.', 'Envases', 'Entregar en obra antes del', 'P.U. cotizado', 'Total', 'Marca / observaciones'].map(v => ({v, s:'h'}))];
  const t0 = R.length + 1;
  L.forEach((x, k) => { const n = R.length + 1; R.push([{v:k + 1, s:'w'}, {v:x.ins.desc, s:'w'}, {v:+x.q.toFixed(3), s:'q'}, {v:x.ins.u, s:'w'}, {v:x.pres > 1 ? `${x.envases} × ${qty(x.pres)}` : '', s:'w'}, {v:fDate(x.comprarAntes), s:'w'}, {s:'in'}, {f:`C${n}*G${n}`, s:'n'}, {s:'in'}]); });
  const t1 = R.length;
  R.push([null, {v:'Total cotizado sin IVA', s:'b'}, null, null, null, null, null, {f:L.length ? `SUM(H${t0}:H${t1})` : '0', s:'nb'}], [],
    [{v:'Condiciones', s:'b'}], ['Entrega en obra, en horario a coordinar. Descarga a cargo del proveedor salvo acuerdo.'], ['Se aceptan marcas equivalentes previa consulta.'], ['Facturar a nombre que se indicará al confirmar el pedido.']);
  return descargarXlsx(`Pedido de materiales ${ref}${prov ? ' - ' + prov : ''}.xlsx`, 'Pedido', R, [6, 46, 11, 7, 12, 16, 15, 16, 26]); };

/* ---------- Importar cómputo desde Excel o CSV ---------- */
async function unzip(buf) { // lector ZIP mínimo (sin cifrado), descomprime con DecompressionStream
  const dv = new DataView(buf), u8 = new Uint8Array(buf), dec = new TextDecoder(); let e = buf.byteLength - 22;
  while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw new Error('el archivo no es un Excel .xlsx válido');
  const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true); const out = {};
  for (let i = 0; i < n; i++) {
    const met = dv.getUint16(p + 10, true), cs = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nl)); p += 46 + nl + xl + cl;
    const d0 = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true), raw = u8.subarray(d0, d0 + cs);
    out[name] = async () => met === 0 ? dec.decode(raw) : dec.decode(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  }
  return out;
}
async function leerXlsx(buf) {
  const z = await unzip(buf), X = s => new DOMParser().parseFromString(s, 'application/xml'), tag = (d, t) => [...d.getElementsByTagNameNS('*', t)];
  const ss = z['xl/sharedStrings.xml'] ? tag(X(await z['xl/sharedStrings.xml']()), 'si').map(si => tag(si, 't').map(t => t.textContent).join('')) : [];
  let hoja = 'xl/worksheets/sheet1.xml';
  try { const wb = X(await z['xl/workbook.xml']()), rid = tag(wb, 'sheet')[0].getAttribute('r:id') || tag(wb, 'sheet')[0].getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
    const rel = tag(X(await z['xl/_rels/workbook.xml.rels']()), 'Relationship').find(r => r.getAttribute('Id') === rid); if (rel) hoja = 'xl/' + rel.getAttribute('Target').replace(/^\/?xl\//, ''); } catch (err) {}
  if (!z[hoja]) hoja = Object.keys(z).find(k => /^xl\/worksheets\/.*\.xml$/.test(k));
  const rows = [];
  for (const r of tag(X(await z[hoja]()), 'row')) { const fila = [];
    for (const c of tag(r, 'c')) { const ref = c.getAttribute('r') || '', col = ref.replace(/\d+/g, '').split('').reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1;
      const t = c.getAttribute('t'), v = tag(c, 'v')[0]?.textContent;
      fila[col < 0 ? fila.length : col] = t === 's' ? ss[+v] : t === 'inlineStr' ? tag(c, 't').map(x => x.textContent).join('') : t === 'str' || t === 'b' || t === 'e' ? v : v == null ? '' : +v; }
    rows[(+r.getAttribute('r') || rows.length + 1) - 1] = fila; }
  return Array.from(rows, f => Array.from(f || [], x => x ?? ''));
}
function leerCsv(t) {
  const l1 = t.split('\n')[0], sep = [';', '\t', ','].sort((a, b) => l1.split(b).length - l1.split(a).length)[0], rows = []; let f = [], c = '', q = false;
  for (let i = 0; i < t.length; i++) { const ch = t[i];
    if (q) { if (ch === '"' && t[i + 1] === '"') { c += '"'; i++; } else if (ch === '"') q = false; else c += ch; }
    else if (ch === '"') q = true; else if (ch === sep) { f.push(c); c = ''; } else if (ch === '\n') { f.push(c.replace(/\r$/, '')); rows.push(f); f = []; c = ''; } else c += ch; }
  if (c || f.length) { f.push(c); rows.push(f); }
  return rows;
}
const normU = u => { const x = String(u || '').toLowerCase().replace('²', '2').replace('³', '3').replace(/[\s.]/g, '');
  return ({mts2:'m2', mt2:'m2', 'm^2':'m2', m:'ml', mts:'ml', mt:'ml', mlineal:'ml', un:'u', und:'u', unid:'u', unidad:'u', 'c/u':'u', cu:'u', pza:'u', global:'gl', gbl:'gl', glb:'gl', mts3:'m3', mt3:'m3', lts:'l', lt:'l'})[x] || x; };
const numCel = v => typeof v === 'number' ? v : /^\s*-?[\d.,\s]+\s*$/.test(String(v)) && /\d/.test(String(v)) ? parseNum(v) : null;
function interpretarComputo(rows) {
  rows = rows.map(r => r.map(c => typeof c === 'string' ? c.trim() : c)).filter(r => r.some(c => c !== ''));
  const pat = {desc:/desc|concepto|detalle|designaci|tarea|trabajo|partida/i, u:/^(u|un|und|unid|unidad|u\.?\s*m\.?|um)\.?$|unidad/i, q:/cant|c[oó]mputo|metrado|^q$|medici/i,
    cod:/^(n[°ºo]?\.?|nro\.?|c[oó]d(igo)?\.?|[ií]tem|#)$/i, rubro:/^rubro/i, apu:/an[aá]lisis|^apu/i, pumo:/mano de obra|^p\.?\s*u\.?\s*m\.?\s*o|^m\.?\s*o\.?$/i, pumat:/material/i, pu:/precio|^p\.?\s*u/i};
  let H = -1, col = {};
  for (let i = 0; i < Math.min(rows.length, 20) && H < 0; i++) { const c = {};
    rows[i].forEach((v, j) => { if (typeof v !== 'string') return; for (const k of ['rubro', 'cod', 'u', 'q', 'apu', 'pumo', 'pumat', 'pu', 'desc']) if (c[k] == null && pat[k].test(v)) { c[k] = j; break; } });
    if (c.desc != null && (c.q != null || c.u != null)) { H = i; col = c; } }
  if (H < 0) { // sin encabezados: la columna de texto más larga es la descripción; la numérica más a la derecha la cantidad
    const W = Math.max(...rows.map(r => r.length)), len = Array(W).fill(0), nums = Array(W).fill(0), cortos = Array(W).fill(0);
    rows.forEach(r => r.forEach((v, j) => { if (numCel(v) != null) nums[j]++; else if (v !== '') { len[j] += String(v).length; if (String(v).length <= 5) cortos[j]++; } }));
    col.desc = len.indexOf(Math.max(...len));
    col.u = cortos.map((c, j) => j > col.desc ? c : -1).indexOf(Math.max(...cortos.map((c, j) => j > col.desc ? c : -1)));
    col.q = nums.map((c, j) => j > col.desc ? c : -1).indexOf(Math.max(...nums.map((c, j) => j > col.desc ? c : -1)));
    if (col.desc > 0) col.cod = 0; }
  const rubros = [], items = []; let rub = null;
  const rubroDe = nombre => { let r = rubros.find(x => x.nombre.toLowerCase() === nombre.toLowerCase()); if (!r) { r = {cod:String(rubros.length + 1), nombre}; rubros.push(r); } return r; };
  for (const r of rows.slice(H + 1)) {
    const desc = String(r[col.desc] ?? '').trim(), q = col.q != null ? numCel(r[col.q]) : null, u = col.u != null ? String(r[col.u] ?? '').trim() : '';
    if (col.rubro != null && r[col.rubro]) rub = rubroDe(String(r[col.rubro]).trim());
    if (!desc) continue;
    if (/^(sub)?total/i.test(desc)) continue;
    if (!q && !u) { rub = rubroDe(desc.replace(/^\s*[\d.]+\s*[-–.)]?\s*/, '')); continue; }
    if (!rub) rub = rubroDe('General');
    items.push({rubro:rub.cod, codOrig:col.cod != null ? String(r[col.cod] ?? '') : '', desc, u:normU(u) || 'u', q:q || 0, pu:col.pu != null ? numCel(r[col.pu]) || 0 : 0,
      apuF:col.apu != null ? String(r[col.apu] ?? '').trim() : '', pumat:col.pumat != null ? numCel(r[col.pumat]) || 0 : null, pumo:col.pumo != null ? numCel(r[col.pumo]) || 0 : null});
  }
  return {rubros, items, columnas:col, soloMO:col.pumo != null && col.pumat == null && col.pu == null};
}
// asignación automática del análisis más parecido (palabras en común pesadas por rareza + unidad)
const sinTilde = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const STOP = new Set('de del la el en con y a para por los las x sobre sin tipo e al o u cm mm m2 m3 ml segun'.split(' '));
function tokens(s) {
  s = sinTilde(s).replace(/h°\s*a°|hºaº|h\.a\./g, ' hormigon armado ').replace(/h°|hº/g, ' hormigon ').replace(/\blad\b\.?/g, ' ladrillo ').replace(/\bc\//g, ' con ').replace(/\bs\//g, ' sobre ')
    .replace(/\b0[.,](\d{2})\b/g, ' $1cm ').replace(/(\d+)\s*(cm|mm)\b/g, '$1$2').replace(/porcell?anato/g, 'porcelanato').replace(/\//g, ' ').replace(/\bmamp\b\.?/g, ' mamposteria ').replace(/\bimperm\b\.?/g, ' impermeable ').replace(/\bcielorrasos?\b/g, ' cielorraso ').replace(/\bpint\b\.?/g, ' pintura ').replace(/\bmemb\b\.?/g, ' membrana ').replace(/\balum\b\.?/g, ' aluminio ').replace(/\bgalv\b\.?/g, ' galvanizado ').replace(/\bpoliest\b\.?/g, ' poliestireno ').replace(/\basfaltica\b/g, ' asfaltico ');
  return [...new Set(s.split(/[^a-z0-9ñ:]+/).map(t => t.replace(/(es|s)$/, t.length > 4 ? '' : '$1')).filter(t => t.length > 1 && !STOP.has(t)))];
}
function indiceApus() {
  const docs = S.apus.map(a => ({a, t:tokens(a.desc + ' ' + (a.rubro || '')), u:normU(a.u)})), df = {};
  docs.forEach(d => d.t.forEach(t => df[t] = (df[t] || 0) + 1));
  const idf = t => Math.log(1 + docs.length / (df[t] || 0.5));
  return {docs, idf};
}
function sugerirApus(it, IX, n = 5) {
  const T = tokens(it.desc), R = tokens(it.rubroNombre || '').filter(t => !T.includes(t)), tot = sum(T.map(IX.idf)) || 1;
  return IX.docs.map(d => { const com = T.filter(t => d.t.includes(t)), w = sum(com.map(IX.idf)) + 0.3 * sum(R.filter(t => d.t.includes(t)).map(IX.idf));
    const s = 0.65 * w / tot + 0.35 * w / (sum(d.t.map(IX.idf)) || 1) + (d.u === normU(it.u) ? 0.12 : -0.1);
    return {id:String(d.a.id), s}; }).filter(x => x.s > 0.15).sort((a, b) => b.s - a.s).slice(0, n);
}
async function importarComputo(file) {
  if (/\.xls$/i.test(file.name)) return toast('Es un Excel antiguo (.xls): abrilo y guardalo como .xlsx.');
  const esImg = /^image\//.test(file.type) || /\.(png|jpe?g|webp|gif|bmp)$/i.test(file.name), esPdf = /\.pdf$/i.test(file.name);
  const rows = esImg || esPdf ? await leerListaConClaude(file, esPdf, tipo) : await (async () => { const buf = await file.arrayBuffer(); return /\.(csv|txt)$/i.test(file.name) ? leerCsv(new TextDecoder().decode(buf)) : leerXlsx(buf); })();
  if (!rows) return;
  const C = interpretarComputo(rows);
  if (!C.items.length) return toast('No encontré ítems con descripción y cantidad en la primera hoja. Probá con la plantilla.');
  const IX = indiceApus();
  C.items.forEach(it => { it.rubroNombre = C.rubros.find(r => r.cod === it.rubro)?.nombre; it.sug = sugerirApus(it, IX); const b = it.sug[0], A = b && S.apus.find(x => String(x.id) === b.id);
    const fa = it.apuF && S.apus.find(x => sinTilde(String(x.id)) === sinTilde(it.apuF) || sinTilde(String(x.id)) === sinTilde('CI ' + it.apuF));
    if (fa) { it.apu = String(fa.id); if (!it.sug.some(x => x.id === it.apu)) it.sug.unshift({id:it.apu, s:1}); }
    else if (it.pu || it.pumo || it.pumat) it.apu = '';
    else it.apu = b && b.s >= 0.45 && (normU(A.u) === normU(it.u) || b.s >= 0.8) ? b.id : ''; });
  S.ui.imp = {archivo:file.name, nombre:file.name.replace(/\.\w+$/, ''), destino:'nueva', ...C};
  modalImport();
}
// costo base (sin IVA, por unidad) editable antes de importar: con análisis se muestra el del análisis; sin análisis se carga a mano
function costoBaseImp(it, k, A, II, soloMO) {
  const a = it.apu && A[it.apu];
  if (a) { const c = apuCalc(a, II); return `<td class="n small mute">${soloMO ? '—' : money(c.pumat)}</td><td class="n small mute">${money(c.pumo)}</td>`; }
  const mat = it.pumat ?? (it.pumo != null ? 0 : it.pu || 0), mo = it.pumo ?? 0;
  const inp = (q, v, l) => `<input class="num" inputmode="decimal" data-i="${q}" data-k="${k}" value="${v ? esc(inNum(v)) : ''}" placeholder="0" aria-label="${l} de ${esc(it.desc)}" style="width:120px">`;
  return `<td class="n">${soloMO ? '<span class="mute small">—</span>' : inp('pmat', mat, 'Costo base material')}</td><td class="n">${inp('pmo', mo, 'Costo base mano de obra')}</td>`;
}
function modalImport() {
  const I = S.ui.imp, A = apuIdx(), II = insIdx(), o = O(), asig = I.items.filter(i => i.apu).length;
  const opt = it => `<option value="">Precio manual${it.pu || it.pumo || it.pumat ? ` (${money((it.pumat || 0) + (it.pumo || 0) || it.pu)} del archivo)` : ''}</option>${it.sug.map(x => `<option value="${esc(x.id)}" ${x.id === it.apu ? 'selected' : ''}>${Math.round(Math.min(1, x.s) * 100)} % · ${esc(A[x.id].desc.slice(0, 60))} · ${esc(A[x.id].u)} · ${money(apuCalc(A[x.id], II).pu)}</option>`).join('')}${it.apu && !it.sug.some(x => x.id === it.apu) ? `<option value="${esc(it.apu)}" selected>${esc(A[it.apu]?.desc || it.apu)}</option>` : ''}<option value="__buscar">🔍 Buscar otro análisis por palabras…</option>`;
  const m = $('#modal'); m.hidden = false;
  m.innerHTML = `<div class="box wide" role="dialog" aria-modal="true" aria-label="Importar cómputo"><h2 style="margin-top:0">Importar cómputo</h2>
    <p class="small">${esc(I.archivo)}: <b>${I.items.length} ítems</b> en ${I.rubros.length} rubros. A <b>${asig}</b> les asigné el análisis de precios más parecido; el porcentaje indica cuánto se parecen. Revisá los que quedaron en precio manual o con porcentaje bajo: en cada fila tenés las 5 mejores opciones. Si un ítem no tiene análisis, cargale acá su costo base por unidad (material y mano de obra, sin IVA); después podés cambiarlo en Cómputo y presupuesto.</p>
    <div class="grid-f" style="grid-template-columns:1fr 1fr;margin:8px 0"><label class="f">Destino<select data-i="destino"><option value="nueva">Obra nueva</option><option value="actual" ${I.destino === 'actual' ? 'selected' : ''} ${o.bloqueo ? 'disabled' : ''}>Agregar a ${esc(o.nombre)}${o.bloqueo ? ' (bloqueada)' : ''}</option></select></label>
      <label class="f" style="flex-direction:row;align-items:center;gap:8px;grid-column:1/-1"><input type="checkbox" style="width:20px;height:20px;min-height:0;flex:none" data-i="soloMO" ${I.soloMO ? 'checked' : ''}> Presupuesto solo de mano de obra (de los análisis se toma solo la mano de obra; materiales a cargo del comitente)</label>
      ${I.destino === 'nueva' ? `<label class="f">Nombre de la obra<input class="txt" data-i="nombre" value="${esc(I.nombre)}"></label>` : '<span></span>'}</div>
    <div class="scroll" style="max-height:52vh"><table><thead><tr><th>Rubro</th><th>Ítem</th><th>U.</th><th class="n">Cantidad</th><th>Análisis de precios</th><th class="n">Costo base unit. material</th><th class="n">Costo base unit. mano de obra</th></tr></thead><tbody>
    ${I.items.map((it, k) => `<tr><td class="small">${esc(I.rubros.find(r => r.cod === it.rubro)?.nombre || '')}</td><td class="small">${it.codOrig ? `<span class="mute">${esc(it.codOrig)}</span> ` : ''}${esc(it.desc)}</td><td>${esc(it.u)}</td><td class="n">${qty(it.q)}</td>
      <td><select data-i="apu" data-k="${k}" style="max-width:360px">${opt(it)}</select>${it.apu && A[it.apu] && normU(A[it.apu].u) !== normU(it.u) ? ' <span class="tag warn">otra unidad</span>' : ''}</td>${costoBaseImp(it, k, A, II, I.soloMO)}</tr>`).join('')}
    </tbody></table></div>
    <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px"><button class="ghost" data-m="close" type="button">Cancelar</button><button data-i="ok" type="button">Importar ${I.items.length} ítems</button></div></div>`;
}
function confirmarImport() {
  const I = S.ui.imp; snapshot();
  let o;
  if (I.destino === 'actual' && !O().bloqueo) o = O();
  else { o = {id:'o' + Date.now().toString(36), nombre:I.nombre || 'Obra importada', etapa:'', comitente:'', ubicacion:'San Miguel de Tucumán', sup:0, fechaPresu:today(), inicio:today(), semanas:12, rubros:[], items:[], contratos:[], certificados:[], ordenes:[], generales:[], indCliente:{general:1, rubros:{}, items:{}}, compras:{}, gastos:{}, specs:{}, obs:['Los precios no incluyen IVA.', `Cómputo importado de ${I.archivo}.`]}; S.obras.push(o); S.obraId = o.id; }
  const mapR = {};
  I.rubros.forEach(r => { let x = o.rubros.find(y => y.nombre.toLowerCase() === r.nombre.toLowerCase());
    if (!x) { x = {cod:String(Math.max(0, ...o.rubros.map(y => +y.cod).filter(Number.isFinite)) + 1), nombre:r.nombre}; o.rubros.push(x); } mapR[r.cod] = x.cod; });
  for (const it of I.items) { const rc = mapR[it.rubro], n = o.items.filter(i => i.rubro === rc).length + 1;
    o.items.push({cod:`${rc}.${n}`, rubro:rc, desc:it.desc, u:it.u, q:it.q, apu:it.apu || null, pumat:it.apu ? 0 : it.pumat ?? (it.pumo != null ? 0 : it.pu || 0), pumo:it.apu ? 0 : it.pumo ?? 0, plan:Array(o.semanas).fill(0)}); }
  if (I.soloMO) o.soloMO = true;
  const n = I.items.length, sin = I.items.filter(i => !i.apu && !i.pu && !i.pumo && !i.pumat).length;
  delete S.ui.imp; $('#modal').hidden = true; location.hash = 'presupuesto'; commit();
  toast(`${n} ítems importados en ${o.nombre}.${sin ? ` ${sin} quedaron sin precio: asignales un análisis o cargá el precio.` : ''}`);
}
xlsx.plantilla = () => descargarXlsx('Plantilla computo.xlsx', 'Cómputo', [
  [{v:'Plantilla para importar un cómputo', s:'t'}], ['Completá desde la fila 4. Una fila sin unidad ni cantidad se toma como título de rubro. La columna Precio es opcional (sin IVA) y se usa si el ítem no tiene análisis.'], [],
  ['N°', 'Descripción', 'Unidad', 'Cantidad', 'Precio unitario'].map(v => ({v, s:'h'})),
  [{v:'1', s:'b'}, {v:'Trabajos preliminares', s:'b'}], ['1.1', 'Limpieza de terreno', 'm2', 250, ''], ['1.2', 'Replanteo', 'm2', 180, ''],
  [{v:'2', s:'b'}, {v:'Mampostería', s:'b'}], ['2.1', 'Mampostería de ladrillo hueco 12x18x33', 'm2', 120, ''], ['2.2', 'Mampostería de ladrillo común en elevación 0,15', 'm2', 40, '']],
  [8, 56, 10, 12, 16]);

/* ---------- Buscador por palabras clave (análisis, materiales, mano de obra) ---------- */
// coincide si todas las palabras escritas aparecen, sin importar tildes, mayúsculas ni el orden
const coincide = (texto, q) => { const T = sinTilde(String(texto)); return sinTilde(q || '').split(/\s+/).filter(Boolean).every(w => T.includes(w)); };
let PK = null;
function abrirBuscador(cfg) { PK = {q:'', ...cfg}; pintarBuscador(); setTimeout(() => $('#bq')?.focus(), 0); }
function pintarBuscador() {
  const m = $('#modal'); m.hidden = false;
  if (!$('#bq')) m.innerHTML = `<div class="box wide picker" role="dialog" aria-modal="true" aria-label="${esc(PK.titulo)}"><h2 style="margin-top:0">${esc(PK.titulo)}</h2>
    ${PK.ayuda ? `<p class="small mute">${esc(PK.ayuda)}</p>` : ''}
    <input id="bq" type="search" autocomplete="off" placeholder="Escribí palabras clave, por ejemplo: mamposteria hueco 18" value="${esc(PK.q)}" style="width:100%;font-size:16px;margin:4px 0 8px">
    <div id="bres" class="list" style="max-height:58vh;overflow:auto"></div>
    <div style="display:flex;justify-content:space-between;gap:8px;margin-top:10px"><span class="small mute" id="bcnt"></span><button class="ghost" type="button" data-pk="cancel">Cancelar</button></div></div>`;
  const q = PK.q.trim(), L = q ? PK.lista.filter(x => coincide(x.txt + ' ' + (x.sub || '') + ' ' + x.id, q)) : (PK.sugeridos || PK.lista);
  if (q && PK.u) L.sort((a, b) => (normU(b.u) === PK.u) - (normU(a.u) === PK.u)); // primero los de la misma unidad del ítem
  const ver = L.slice(0, 120);
  $('#bres').innerHTML = (q || !PK.sugeridos ? '' : '<div class="small mute" style="padding:6px 10px">Sugeridos para este ítem. Escribí para buscar entre todos.</div>') +
    (ver.length ? ver.map((x, k) => `<button type="button" data-pk="pick" data-id="${esc(x.id)}" aria-pressed="${x.id === PK.actual}" ${k === 0 && q ? 'data-first="1"' : ''}>${esc(x.txt)}${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</button>`).join('')
      : '<p class="small" style="padding:10px">No hay resultados. Probá con menos palabras o con otra forma de escribirla (por ejemplo "lad" o "ladrillo").</p>');
  $('#bcnt').textContent = q ? `${L.length} resultados${L.length > ver.length ? ` (se muestran ${ver.length}: agregá palabras para afinar)` : ''}` : `${PK.lista.length} en total`;
}
function cerrarBuscador(id) { const cb = PK?.alElegir; PK = null; $('#modal').hidden = true; $('#modal').innerHTML = ''; if (id !== undefined && cb) cb(id); else if (S.ui.imp) modalImport(); else if (S.ui.lista) modalLista(); }
const listaApus = () => { const II = insIdx(); return [{id:'', txt:'Precio manual (sin análisis)', sub:'cargás materiales y mano de obra a mano'},
  ...S.apus.map(a => ({id:String(a.id), u:a.u, txt:a.desc, sub:`${String(a.id).startsWith('CI ') ? 'Cuadernillo' : 'Planilla'} N° ${a.id} · ${a.rubro} · ${money(apuCalc(a, II).pu)}/${a.u}`}))]; };
function buscarApuItem(path) {
  const ks = path.split('.'), it = ks.slice(0, -1).reduce((o, k) => o[k], S), IX = indiceApus(), L = listaApus(), byId = Object.fromEntries(L.map(x => [x.id, x]));
  const sug = sugerirApus({desc:it.desc, u:it.u, rubroNombre:O().rubros.find(r => r.cod === it.rubro)?.nombre}, IX, 12).map(x => byId[x.id]).filter(Boolean);
  abrirBuscador({titulo:`Análisis para: ${it.desc}`, ayuda:`Ítem en ${it.u}. Buscá entre ${S.apus.length} análisis de la planilla y del cuadernillo.`, lista:L, u:normU(it.u), sugeridos:[L[0], ...sug], actual:it.apu == null ? '' : String(it.apu),
    alElegir:id => { snapshot(); setPath(path, id, 'apu'); commit(); }});
}
function buscarLinea(k, sec) {
  const L = sec === 'mat' ? S.insumos.filter(i => !i.borrador).map(i => ({id:i.cod, txt:i.desc, sub:`${i.cod} · ${i.tipo} · ${money2(i.pu)}/${i.u}`}))
    : S.jornales.map(j => ({id:j.cod, txt:j.desc, sub:`${j.grupo ? 'Mano de obra por tarea AyC · ' + (j.rubro || '') : 'Jornal'} · ${money2(jornalHora(j))}/${j.u || 'hs'}${j.cs === false ? ' · sin cargas' : ''}`}));
  abrirBuscador({titulo:sec === 'mat' ? 'Agregar material' : 'Agregar mano de obra', lista:L, alElegir:id => { snapshot(); S.apus[k][sec].push({cod:id, cc:1}); commit(); }});
}

/* ---------- Importar lista de precios de materiales o de mano de obra por tarea (Excel o CSV) ---------- */
const objsLista = () => S.ui.lista?.tipo === 'tar' ? S.jornales.filter(j => j.grupo).map(j => ({cod:j.cod, desc:j.desc, tipo:j.rubro || '', u:j.u, pu:j.basico, pres:1, ref:j})) : S.insumos;
const idxLista = () => Object.fromEntries(objsLista().map(x => [x.cod, x]));

function interpretarLista(rows) {
  rows = rows.map(r => r.map(c => typeof c === 'string' ? c.trim() : c)).filter(r => r.some(c => c !== ''));
  const pat = {desc:/desc|producto|material|art[ií]culo|detalle|concepto|nombre|tarea|trabajo|[ií]tem/i, cod:/^(c[oó]d(igo)?\.?|art\.?|sku|ref\.?)$/i, u:/^(u|un|und|unid|unidad|u\.?\s*m\.?|medida|presentaci[oó]n)\.?$/i, pu:/precio|importe|valor|\$|^p\.?\s*u|lista|costo/i};
  let H = -1, col = {}, conIva = null;
  for (let i = 0; i < Math.min(rows.length, 20) && H < 0; i++) { const c = {}, precios = [];
    rows[i].forEach((v, j) => { if (typeof v !== 'string') return; if (/^rubro/i.test(v)) { c.rubro ??= j; return; } if (pat.pu.test(v) && !pat.desc.test(v)) precios.push([j, v]); else for (const k of ['cod', 'u', 'desc']) if (c[k] == null && pat[k].test(v)) { c[k] = j; break; } });
    if (c.desc != null && precios.length) { H = i; col = c;
      const sin = precios.find(([, v]) => /s\/\s*iva|sin\s*iva|neto/i.test(v)), con = precios.find(([, v]) => /c\/\s*iva|con\s*iva|final/i.test(v));
      const el = sin || precios[0]; col.pu = el[0]; conIva = sin ? false : con && el === con ? true : null; } }
  if (H < 0) { const W = Math.max(...rows.map(r => r.length)), len = Array(W).fill(0), nums = Array(W).fill(0);
    rows.forEach(r => r.forEach((v, j) => { if (numCel(v) != null) nums[j]++; else if (v !== '') len[j] += String(v).length; }));
    col.desc = len.indexOf(Math.max(...len)); const nn = nums.map((c, j) => j > col.desc ? c : -1); col.pu = nn.lastIndexOf(Math.max(...nn)); }
  const L = [];
  for (const r of rows.slice(H + 1)) { const desc = String(r[col.desc] ?? '').trim(), pu = numCel(r[col.pu]);
    if (!desc || !(pu > 0)) continue;
    L.push({cod:col.cod != null ? String(r[col.cod] ?? '').trim() : '', desc, u:col.u != null ? String(r[col.u] ?? '').trim() : '', precio:pu, rubro:col.rubro != null ? String(r[col.rubro] ?? '').trim() : ''}); }
  return {filas:L, conIva};
}
function indiceInsumos() {
  const docs = objsLista().map(i => ({i, t:tokens(i.desc + ' ' + i.tipo)})), df = {};
  docs.forEach(d => d.t.forEach(t => df[t] = (df[t] || 0) + 1));
  return {docs, idf:t => Math.log(1 + docs.length / (df[t] || 0.5))};
}
function sugerirInsumos(f, IX, n = 5) {
  const T = tokens(sinTilde(f.desc).replace(/\d+(?:[.,]\d+)?\s*(kg|kilos?|lts?|litros?|l|m3|m2|mts?|m)\b/g, ' ').replace(/\b(x|bolsa|rollo|barra|lata|balde|pack|caja)\b/g, ' ')), tot = sum(T.map(IX.idf)) || 1;
  return IX.docs.map(d => { const w = sum(T.filter(t => d.t.includes(t)).map(IX.idf)); return {cod:d.i.cod, s:0.6 * w / tot + 0.4 * w / (sum(d.t.map(IX.idf)) || 1)}; })
    .filter(x => x.s > 0.2).sort((a, b) => b.s - a.s).slice(0, n);
}
// contenido del envase leído del nombre: "x 25 kg", "30kg", "20 lts"; barras de hierro "8 mm x 12 m" pasan a kg
function contenido(desc) {
  const d = sinTilde(desc), M = [...d.matchAll(/(\d+(?:[.,]\d+)?)\s*(kg|kilos?|lts?|litros?|l|m3|m2|mts?|m)\b/g)].filter(m => !/^\d+\s*mm/.test(m[0]));
  const hb = d.match(/(\d+(?:[.,]\d+)?)\s*mm\b.*?(\d+(?:[.,]\d+)?)\s*(m|mts?)\b/);
  if (/hierro|barra|acero/.test(d) && hb) { const di = parseNum(hb[1]), lg = parseNum(hb[2]); return {auto:true, q:Math.round(di * di / 162 * lg * 1000) / 1000, u:'kg', txt:`barra Ø${di} de ${lg} m = ${qty(di * di / 162 * lg)} kg`}; }
  const m = M.at(-1); if (!m) return null; const u = normU(m[2].replace(/kilos?/, 'kg').replace(/litros?/, 'l').replace(/^lts?$/, 'l'));
  return {auto:true, q:parseNum(m[1]), u, txt:`${m[1]} ${u} (del nombre)`};
}
const baseDe = (f, i) => { const c = f.cont; if (c && c.q > 0 && unidadIgual(c.u, i.u) && !unidadIgual(f.u, i.u)) return 'contenido'; return (i.pres || 1) > 1 && !unidadIgual(f.u, i.u) ? 'envase' : 'unidad'; };
const unidadIgual = (a, b) => { const x = normU(a), y = normU(b); return !!x && (x === y || (x === 'l' && y === 'lts') || (x === 'lts' && y === 'l')); };
// Lectura de listas en PDF o capturas: las páginas se pasan como imágenes a Claude (capacidad sample) y vuelven como filas.
function avisoFijo(t) { const el = $('#toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toast.t); }
async function cargarPdfJs() {
  if (window.pdfjsLib) return window.pdfjsLib;
  await new Promise((ok, mal) => { const sc = document.createElement('script'); sc.src = 'vendor/pdf.min.js'; sc.onload = ok; sc.onerror = () => mal(new Error('no se pudo cargar el lector de PDF')); document.head.appendChild(sc); });
  window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';
  return window.pdfjsLib;
}
async function paginasPdf(file) {
  const lib = await cargarPdfJs(), buf = await file.arrayBuffer();
  let doc; try { doc = await lib.getDocument({data:buf}).promise; } catch (e) { doc = await lib.getDocument({data:buf, disableWorker:true}).promise; }
  const out = [];
  for (let n = 1; n <= Math.min(doc.numPages, 40); n++) {
    avisoFijo(`Preparando página ${n} de ${doc.numPages}…`);
    const pg = await doc.getPage(n), v0 = pg.getViewport({scale:1}), sc = Math.min(2.2, 1800 / Math.max(v0.width, v0.height)), vp = pg.getViewport({scale:sc});
    const cv = document.createElement('canvas'); cv.width = Math.ceil(vp.width); cv.height = Math.ceil(vp.height);
    const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height);
    await pg.render({canvasContext:cx, viewport:vp}).promise;
    out.push(await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.85)));
  }
  if (doc.numPages > 40) toast(`El PDF tiene ${doc.numPages} páginas: se leen las primeras 40.`);
  return out;
}
// precio escrito a la argentina: 51.467,45 · 118.382 · 1.234.567 · 51467,45 · 51467.45
function precioAR(v) {
  if (typeof v === 'number') return v;
  let t = String(v ?? '').replace(/[^\d.,-]/g, ''); if (!t) return 0;
  if (t.includes(',') && t.includes('.')) t = t.lastIndexOf(',') > t.lastIndexOf('.') ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  else if (t.includes(',')) t = /,\d{3}(,\d{3})*$/.test(t) && !/,\d{1,2}$/.test(t) && (t.match(/,/g).length > 1) ? t.replace(/,/g, '') : t.replace(/\./g, '').replace(',', '.');
  else if (t.includes('.')) t = /^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, '') : t;
  const n = parseFloat(t); return isFinite(n) ? n : 0;
}
async function leerListaConClaude(file, esPdf, tipo) {
  const sample = window.claude?.use ? await window.claude.use('sample').catch(() => null) : null;
  if (!sample) { toast('Leer PDF o capturas necesita abrir la app dentro de Claude. Si no, exportá la lista a Excel.'); return null; }
  const lim = await sample.limits?.().catch(() => ({})) || {};
  if (lim.images === false) { toast('Esta vista no permite enviar imágenes a Claude: exportá la lista a Excel.'); return null; }
  const imgs = esPdf ? await paginasPdf(file) : [file];
  const que = tipo === 'tar' ? 'una lista de precios de MANO DE OBRA por tarea (construcción, Argentina)' : 'una lista de precios de MATERIALES (construcción, Argentina)';
  const prompt = `La imagen es una página de ${que}. Transcribí TODAS las filas que tengan un precio, sin inventar ni omitir.
Devolvé solo JSON: {"iva": "con" | "sin" | "desconocido", "colPrecio": "", "filas": [{"cod": "", "rubro": "", "desc": "", "u": "", "precio": "texto"}]}.
- desc: la descripción completa tal como figura (si un título de sección aclara la tarea, agregalo al principio).
- rubro: el título de la sección o rubro donde está la fila, si lo hay.
- u: la unidad (m2, m3, ml, u, kg, gl, hs, etc.); si la descripción dice "x m2" o "por ml", usá esa.
- precio: el precio COPIADO TAL CUAL figura, como texto, con sus puntos y comas (ej.: "51.467,45" o "$ 118.382"). No lo conviertas ni redondees. Si hay varias columnas de precio, tomá la de precio sin IVA o neto; si no, la principal, y decí cuál en "colPrecio".
- iva: "con" si la lista dice que los precios incluyen IVA, "sin" si dice que no, "desconocido" si no lo dice.
Si la página no tiene precios, devolvé {"iva":"desconocido","filas":[]}.`;
  const filas = []; let iva = 'desconocido';
  for (let k = 0; k < imgs.length; k++) {
    avisoFijo(`Claude está leyendo ${imgs.length > 1 ? `la página ${k + 1} de ${imgs.length}` : 'la imagen'}…`);
    let r;
    try { r = await sample.json(prompt, {images:[imgs[k]], modelTier:'default'}); }
    catch (e) { toast(e?.code === 'not_granted' ? 'No se dio permiso para usar Claude desde la app.' : e?.code === 'rate_limited' ? 'Claude está ocupado: probá de nuevo en un rato.' : 'No se pudo leer: ' + (e?.message || e)); if (!filas.length) return null; break; }
    if (r?.iva && r.iva !== 'desconocido') iva = r.iva;
    for (const f of r?.filas || []) { const pr = precioAR(f.precio); if (f.desc && pr > 0) filas.push([String(f.cod ?? ''), String(f.desc).trim(), String(f.u ?? '').trim(), pr, String(f.rubro ?? '')]); }
  }
  toast(`Se leyeron ${filas.length} filas. Revisalas antes de cargar.`);
  if (!filas.length) { toast('No encontré filas con descripción y precio.'); return null; }
  return [['Código', 'Descripción', 'Unidad', iva === 'con' ? 'Precio con IVA' : iva === 'sin' ? 'Precio sin IVA' : 'Precio', 'Rubro'], ...filas];
}
async function importarLista(file, tipo = 'ins') {
  S.ui.lista = {tipo};
  if (/\.xls$/i.test(file.name)) return toast('Es un Excel antiguo (.xls): abrilo y guardalo como .xlsx.');
  const esImg = /^image\//.test(file.type) || /\.(png|jpe?g|webp|gif|bmp)$/i.test(file.name), esPdf = /\.pdf$/i.test(file.name);
  const rows = esImg || esPdf ? await leerListaConClaude(file, esPdf, tipo) : await (async () => { const buf = await file.arrayBuffer(); return /\.(csv|txt)$/i.test(file.name) ? leerCsv(new TextDecoder().decode(buf)) : leerXlsx(buf); })();
  if (!rows) return;
  const {filas, conIva} = interpretarLista(rows);
  if (!filas.length) return toast('No encontré filas con descripción y precio en la primera hoja.');
  const II = idxLista(), IX = indiceInsumos();
  filas.forEach(f => { f.cont = contenido(f.desc); f.sug = sugerirInsumos(f, IX); const ex = f.cod && II[f.cod];
    f.dest = ex ? f.cod : f.sug[0]?.s >= 0.5 ? f.sug[0].cod : '';
    const i = II[f.dest]; f.base = i ? baseDe(f, i) : 'unidad'; });
  S.ui.lista = {tipo, archivo:file.name, fuente:file.name.replace(/\.\w+$/, ''), conIva:conIva ?? false, ver:'rec', filas};
  modalLista();
}
const puLista = (L, f) => { const i = idxLista()[f.dest], p = f.precio / (L.conIva ? 1 + S.params.iva : 1); return f.dest === '__nuevo' || !i ? p : f.base === 'envase' ? p / (i.pres || 1) : f.base === 'contenido' && f.cont?.q ? p / f.cont.q : p; };
function modalLista() {
  const L = S.ui.lista, II = idxLista(), rec = L.filas.filter(f => f.dest && f.dest !== '__nuevo').length, nue = L.filas.filter(f => f.dest === '__nuevo').length;
  const vis = L.filas.map((f, k) => ({f, k})).filter(({f}) => L.ver === 'todos' || (L.ver === 'rec') === !!f.dest), ver = vis.slice(0, 300);
  const btn = (v, l) => `<button type="button" class="ghost" data-l="ver" data-v="${v}" aria-pressed="${L.ver === v}">${l}</button>`;
  const opt = f => `<option value="">No usar</option><option value="__nuevo" ${f.dest === '__nuevo' ? 'selected' : ''}>${L.tipo === 'tar' ? 'Crear tarea nueva' : 'Crear insumo nuevo'}</option>${f.sug.map(x => `<option value="${esc(x.cod)}" ${x.cod === f.dest ? 'selected' : ''}>${Math.round(Math.min(1, x.s) * 100)} % · ${esc(II[x.cod].desc.slice(0, 50))} (${esc(II[x.cod].u)})</option>`).join('')}${f.dest && f.dest !== '__nuevo' && !f.sug.some(x => x.cod === f.dest) ? `<option value="${esc(f.dest)}" selected>${esc(II[f.dest]?.desc || f.dest)}</option>` : ''}<option value="__buscar">🔍 Buscar otro${L.tipo === 'tar' ? 'a tarea' : ' insumo'}…</option>`;
  const m = $('#modal'); m.hidden = false;
  m.innerHTML = `<div class="box wide" role="dialog" aria-modal="true" aria-label="Importar lista de precios"><h2 style="margin-top:0">${L.tipo === 'tar' ? 'Importar lista de mano de obra por tarea' : 'Importar lista de precios'}</h2>
    <p class="small">${esc(L.archivo)}: <b>${L.filas.length} productos</b> con precio. Reconocí <b>${rec}</b> ${L.tipo === 'tar' ? 'como tareas que ya tenés' : 'como insumos que ya tenés'} (por código o por nombre). Revisá la columna Variación: una diferencia muy grande suele indicar ${L.tipo === 'tar' ? 'que la unidad de la tarea no es la misma (m2, ml, unidad)' : 'que el precio es por envase y no por unidad, o al revés'}. Los que no reconocí quedan sin usar; podés asignarlos o crearlos nuevos.</p>
    <div class="grid-f" style="grid-template-columns:2fr 1fr;margin:8px 0"><label class="f">Proveedor o fuente<input class="txt" data-l="fuente" value="${esc(L.fuente)}"></label>
      <label class="f" style="flex-direction:row;align-items:center;gap:8px"><input type="checkbox" style="width:20px;height:20px;min-height:0;flex:none" data-l="iva" ${L.conIva ? 'checked' : ''}> Los precios de la lista incluyen IVA (se descuenta ${pct(S.params.iva, 0)})</label></div>
    <div class="tools" style="margin:6px 0">${btn('rec', `Reconocidos (${L.filas.filter(f => f.dest).length})`)}${btn('no', `No reconocidos (${L.filas.filter(f => !f.dest).length})`)}${btn('todos', `Todos (${L.filas.length})`)}
      ${L.ver === 'no' ? '<button type="button" class="ghost" data-l="crearTodos">Crear todos como nuevos</button>' : ''}</div>
    <div class="scroll" style="max-height:48vh"><table><thead><tr><th>Producto de la lista</th><th>U.</th><th class="n">Precio lista</th><th>${L.tipo === 'tar' ? 'Tarea de la app' : 'Insumo de la app'}</th><th>El precio es por</th><th class="n">Actual</th><th class="n">Nuevo (sin IVA)</th><th class="n">Variación</th></tr></thead><tbody>
    ${ver.map(({f, k}) => { const i = II[f.dest], nu = puLista(L, f), v = i && i.pu ? nu / i.pu - 1 : null;
      return `<tr><td class="small">${f.cod ? `<span class="mute">${esc(f.cod)}</span> ` : ''}${esc(f.desc)}</td><td>${esc(f.u)}</td><td class="n">${money2(f.precio)}</td>
      <td><select data-l="dest" data-k="${k}" style="max-width:300px">${opt(f)}</select></td>
      <td>${i ? `<select data-l="base" data-k="${k}"><option value="unidad">${esc(i.u)}</option><option value="envase" ${f.base === 'envase' ? 'selected' : ''} ${(i.pres || 1) === 1 ? 'disabled' : ''}>envase de ${qty(i.pres || 1)} ${esc(i.u)}</option>${L.tipo === 'tar' ? '' : `<option value="contenido" ${f.base === 'contenido' ? 'selected' : ''}>${f.cont?.auto ? esc(f.cont.txt) : 'otra cantidad…'}</option>`}</select>${f.base === 'contenido' ? ` <input class="num" style="width:6em" inputmode="decimal" data-l="contQ" data-k="${k}" value="${esc(inNum(f.cont?.q || 1))}" aria-label="Cantidad de ${esc(i.u)} que trae"> ${esc(i.u)}` : ''}` : '<span class="mute small">—</span>'}</td>
      <td class="n">${i ? money2(i.pu) : ''}</td><td class="n">${f.dest ? money2(nu) : ''}</td>
      <td class="n ${v != null && Math.abs(v) > 0.5 ? 'over' : ''}">${v == null ? '' : (v > 0 ? '+' : '') + pct(v, 0)}</td></tr>`; }).join('')}
    </tbody></table></div>${vis.length > ver.length ? `<p class="small mute">Se muestran ${ver.length} de ${vis.length}.</p>` : ''}
    <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px"><button class="ghost" data-m="close" type="button">Cancelar</button><button data-l="ok" type="button">Aplicar ${rec + nue} precios</button></div></div>`;
}
function aplicarLista() {
  const L = S.ui.lista, II = idxLista(), fe = today(); let act = 0, nue = 0; snapshot();
  for (const f of L.filas) { if (!f.dest) continue; const pu = Math.round(puLista(L, f) * 100) / 100;
    if (f.dest === '__nuevo' && L.tipo === 'tar') { S.jornales.push({cod:'T' + (Date.now() + nue).toString(36).toUpperCase(), desc:f.desc, u:normU(f.u) || 'u', basico:pu, cs:false, grupo:'Lista', rubro:f.rubro || L.fuente || 'Lista de mano de obra', aprob:{fecha:fe, fuente:L.fuente, como:'lista'}}); nue++; continue; }
    if (f.dest === '__nuevo') { S.insumos.push({cod:'L' + (Date.now() + nue).toString(36).toUpperCase(), tipo:L.fuente || 'Lista de precios', desc:f.desc, pres:1, u:normU(f.u) || 'u', pu, aprob:{fecha:fe, fuente:L.fuente, como:'lista'}}); nue++; continue; }
    const i = II[f.dest]; if (!i) continue; const t = i.ref || i; (t.hist ||= []).push({fecha:fe, pu:i.pu}); if (i.ref) t.basico = pu; else t.pu = pu; delete t.prop; t.aprob = {fecha:fe, fuente:L.fuente, como:'lista'}; act++; }
  delete S.ui.lista; $('#modal').hidden = true; commit();
  toast(`Lista "${L.fuente}": ${act} precios actualizados${nue ? ` y ${nue} ${L.tipo === 'tar' ? 'tareas nuevas' : 'insumos nuevos'}` : ''}. Los presupuestos bloqueados no cambian. Podés deshacer.`);
}

views.documento = () => {
  const o = O(), d = S.ui.doc || {type:'presupuesto'};
  const html = (docs[d.type] || docs.presupuesto)(o, d.id);
  let pre = '';
  if (d.type === 'contrato') { const ci = o.contratos.findIndex(x => x.id === d.id), c = o.contratos[ci], C = (...k) => P_('contratos', ci, ...k);
    pre = `<div class="panel soft no-print" style="max-width:900px;margin:0 auto 14px"><h3>Antes de imprimir: condiciones de ${esc(c.contratista)}</h3><p class="small mute">Se pactan con cada contratista. Las cláusulas que dejes en cero no aparecen en el contrato.</p>
    <div class="grid-f"><label class="f" style="display:flex;gap:8px;align-items:center;flex-direction:row"><input type="checkbox" data-act="togAnticipo" data-ci="${ci}" ${c.anticipo > 0 ? 'checked' : ''} style="width:20px;height:20px;min-height:0"> Anticipo financiero</label>
    ${c.anticipo > 0 ? `<label class="f">Anticipo (%)${numIn(C('anticipo'), c.anticipo, 'pct')}</label>` : ''}
    <label class="f">Fondo de reparo (%)${numIn(C('fondoReparo'), c.fondoReparo, 'pct')}</label>${plazoIn(C(), c)}</div></div>`; }
  return `${pre}<div class="docbar no-print"><button class="ghost" data-act="back" type="button">← Volver</button><span class="small mute">Vista en A4. "Descargar PDF" genera el archivo para imprimir o enviar.</span><button class="ghost" data-act="xlsx" type="button">Descargar Excel</button>${window.self === window.top ? '<button class="ghost" data-act="print" type="button">Imprimir</button>' : ''}<button data-act="pdf" type="button">Descargar PDF</button></div><article class="doc">${html}</article>`;
};

/* ---------- Gráfico de curva de inversión ---------- */
function drawCurva(el) {
  const o = O(), MT = el.dataset.modo === 'mat', PL = MT ? planMat(o) : plan(o, el.dataset.modo === 'cliente'), W = o.semanas;
  const draw = () => {
    const Wd = el.clientWidth, H = el.clientHeight; if (!Wd) return;
    const m = {l:Wd < 520 ? 44 : 64, r:Wd < 520 ? 34 : 44, t:16, b:30};
    const iw = Wd - m.l - m.r, ih = H - m.t - m.b, T = PL.total || 1;
    const maxA = Math.max(T, ...PL.puntos.map(p => p.v));
    const x = w => m.l + iw * w / W, y = v => m.t + ih * (1 - v / maxA);
    const maxS = Math.max(...PL.sem, 1), bh = ih * 0.38, bw = Math.max(2, iw / W - 3);
    let s = '';
    [0, .25, .5, .75, 1].forEach(f => { const yy = y(f * maxA); s += `<line x1="${m.l}" x2="${Wd - m.r}" y1="${yy}" y2="${yy}" stroke="var(--rule)"/><text x="${m.l - 6}" y="${yy + 4}" text-anchor="end">${(f * maxA / 1e6).toLocaleString('es-AR', {maximumFractionDigits:f * maxA / 1e6 < 10 ? 1 : 0})}M</text><text x="${Wd - m.r + 6}" y="${yy + 4}">${Math.round(f * maxA / T * 100)}%</text>`; });
    PL.sem.forEach((v, w) => { const h = bh * v / maxS; if (!MT) { s += `<rect x="${x(w) + 1.5}" y="${m.t + ih - h}" width="${bw}" height="${h}" fill="var(--plan)" opacity=".35"/>`; return; }
      const hm = bh * PL.mo[w] / maxS, ht = bh * PL.mat[w] / maxS; s += `<rect x="${x(w) + 1.5}" y="${m.t + ih - hm}" width="${bw}" height="${hm}" fill="var(--plan)" opacity=".45"/><rect x="${x(w) + 1.5}" y="${m.t + ih - hm - ht}" width="${bw}" height="${ht}" fill="var(--brick)" opacity=".75"/>`; });
    const step = isMes(o) ? (Wd < 520 ? Math.ceil(W / 6) : 1) : (Wd < 520 ? Math.ceil(W / 6) : Math.ceil(W / 14));
    for (let w = 0; w < W; w += step) s += `<text x="${x(w + .5)}" y="${H - 8}" text-anchor="middle">${isMes(o) ? MESES[pDate(pIni(o, w)).getMonth()] : pL(o).c + (w + 1)}</text>`;
    const pts = [[x(0), y(0)], ...PL.acum.map((v, w) => [x(w + 1), y(v)])];
    s += `<polyline points="${pts.map(p => p.join(',')).join(' ')}" fill="none" stroke="var(--plan)" stroke-width="2.5"/>`;
    if (PL.puntos.length) {
      const rp = [[x(0), y(0)], ...PL.puntos.map(p => [x(Math.min(p.w, W)), y(p.v)])];
      s += `<polyline points="${rp.map(p => p.join(',')).join(' ')}" fill="none" stroke="var(--brick)" stroke-width="3"/>` + rp.slice(1).map(p => `<circle cx="${p[0]}" cy="${p[1]}" r="4" fill="var(--brick)"/>`).join('');
      const last = PL.puntos[PL.puntos.length - 1], lx = x(Math.min(last.w, W)), ly = y(last.v);
      const wPlan = Math.min(W - 1, Math.floor(last.w)), planV = PL.acum[wPlan] || 0;
      s += `<text x="${lx + 8}" y="${ly - 8}" style="fill:var(--brick);font-weight:700">Cert. ${Math.round(last.v / T * 100)}% · plan ${Math.round(planV / T * 100)}%</text>`;
    }
    el.innerHTML = `<svg role="img" aria-label="Curva de inversión">${s}</svg>`;
  };
  draw(); const ro = new ResizeObserver(draw); ro.observe(el); observers.push(ro);
}

/* ---------- Render y eventos ---------- */
let pending = false;
function queueRender() { if (pending) return; pending = true; setTimeout(() => { pending = false; render(); }, 0); }
function route() { const h = location.hash.slice(1); return views[h] ? h : 'inicio'; }
function render() {
  const act = document.activeElement, key = act?.dataset?.set || (act?.dataset?.cod ? act.dataset.act + act.dataset.cod : null) || act?.id, selS = act?.selectionStart;
  const sy = window.scrollY, scrollers = [...document.querySelectorAll('.scroll,.list')].map(e => [e.scrollTop, e.scrollLeft]);
  observers.forEach(o => o.disconnect()); observers = [];
  const r = route();
  $('#obraSel').innerHTML = S.obras.map(o => `<option value="${esc(o.id)}" ${o.id === S.obraId ? 'selected' : ''}>${esc(o.nombre)}</option>`).join('');
  document.querySelectorAll('#nav a').forEach(a => a.setAttribute('aria-current', a.getAttribute('href') === '#' + r ? 'page' : 'false'));
  const main = $('#main');
  try { main.innerHTML = views[r](); } catch (e) { console.error(e); main.innerHTML = `<p class="over">Error al mostrar esta vista: ${esc(e.message)}</p>`; }
  main.querySelectorAll('[data-chart=curva]').forEach(drawCurva);
  const sc = [...document.querySelectorAll('.scroll,.list')]; if (sc.length === scrollers.length) sc.forEach((e, i) => { e.scrollTop = scrollers[i][0]; e.scrollLeft = scrollers[i][1]; });
  if (render.last === r) window.scrollTo(0, sy); render.last = r;
  if (key) { const el = [...main.querySelectorAll('input,select,textarea')].find(e => (e.dataset.set || (e.dataset.cod ? e.dataset.act + e.dataset.cod : null) || e.id) === key); if (el) { el.focus({preventScroll:true}); try { if (selS != null) el.setSelectionRange(selS, selS); } catch (e) {} } }
  $('#undoBtn').disabled = !hist.length;
  const nb = pendientes().length, ai = $('#nav a[href="#insumos"]'); ai.querySelector('.badge')?.remove();
  if (nb) ai.insertAdjacentHTML('beforeend', `<span class="badge" title="Precios a aprobar">${nb}</span>`);
}
const bloqInputs = (h, b) => b ? h.replace(/<input /g, '<input disabled ') : h;
function setPath(path, raw, t) {
  { const m = path.match(/^obras\.(\d+)\.(certificados|generales)\.(\d+)\./); if (m && S.obras[+m[1]]?.[m[2]]?.[+m[3]]?.bloq) { toast('Ese certificado está bloqueado: desbloquealo para cambiarlo.'); return; } }
  if (S.params.bloq && /^params\.(?!estudio\.)/.test(path)) { toast('Los parámetros de precio están bloqueados: desbloquealos en Insumos y jornales.'); return; }
  const ks = path.split('.'); let o = S;
  for (let i = 0; i < ks.length - 1; i++) { o = o[ks[i]] ??= (/^\d+$/.test(ks[i + 1]) ? [] : {}); }
  const k = ks[ks.length - 1];
  let v = raw;
  if (t === 'num') v = parseNum(raw); else if (t === 'pct') v = parseNum(raw) / 100;
  else if (t === 'apu') v = raw === '' ? null : raw; else if (t === 'bool') v = raw === '1';
  else if (t === 'list') v = raw.split(',').map(x => x.trim()).filter(Boolean);
  if (t === 'lines') { O().obs = raw.split('\n').map(x => x.trim()).filter(Boolean); return; }
  if (k === 'plazoU' && o.plazoU !== v) { const d = {dias:1, quincenas:15, meses:30}; o.plazoDias = Math.max(1, Math.round((+o.plazoDias || 0) * d[o.plazoU || 'dias'] / d[v])); }
  o[k] = v;
  if (path.endsWith('.semanas')) { const o2 = O(); o2.semanas = Math.max(1, Math.min(isMes(o2) ? 60 : isQui(o2) ? 130 : 260, Math.round(v))); o2.items.forEach(i => { i.plan = (i.plan || []).slice(0, o2.semanas); while (i.plan.length < o2.semanas) i.plan.push(0); }); }
}
const main = $('#main');
main.addEventListener('change', e => {
  const el = e.target;
  const fz = (el.dataset.set || '').match(/contratos\.(\d+)\.indice$/) || (el.dataset.act === 'coef' && (el.dataset.map || '').match(/contratos\.(\d+)\.indItems$/));
  if (fz) congelarPrecios(O(), O().contratos[+fz[1]]);
  if (el.dataset.set) { snapshot(); const mp = el.dataset.set.match(/^(insumos|jornales)\.(\d+)\.(pu|basico)$/); if (mp && S[mp[1]][+mp[2]].prop) aprobarPrecio(S[mp[1]][+mp[2]], 'corregido'); setPath(el.dataset.set, el.value, el.dataset.t || (el.tagName === 'SELECT' ? 'text' : el.classList.contains('num') ? 'num' : 'text')); const ma = el.dataset.set.match(/^apus\.(\d+)\.arm\./); if (ma) aplicarArmadura(S.apus[+ma[1]]); return commit(); }
  const a = el.dataset.act, o = O();
  if (a === 'coef') {
    snapshot(); const ks = el.dataset.map.split('.'); let m = S; for (const k of ks) m = m[k] ??= {};
    const v = parseNum(el.value); if (el.value.trim() === '' || !(v > 0)) delete m[el.dataset.cod]; else m[el.dataset.cod] = v;
    return commit();
  }
  if (a === 'medir' || a === 'medirPct') {
    const c = o.certificados[+el.dataset.ci]; if (c.bloq) { toast('El certificado está bloqueado.'); return render(); } snapshot();
    const v = a === 'medir' ? +el.dataset.ant + parseNum(el.value) : parseNum(el.value) / 100 * +el.dataset.q;
    if (v) c.medicion[el.dataset.cod] = Math.round(v * 1e6) / 1e6; else delete c.medicion[el.dataset.cod];
    const it = o.items.find(i => i.cod === el.dataset.cod); if (it && v - it.q > 1e-6) toast(`Atención: el ítem ${it.cod} supera el 100 % de su cantidad.`);
    return commit();
  }
  if (a === 'impListaMO') { const f = el.files[0]; el.value = ''; if (f) importarLista(f, 'tar').catch(err => toast('No se pudo leer el archivo: ' + err.message)); return; }
  if (a === 'impLista') { const f = el.files[0]; el.value = ''; if (f) importarLista(f).catch(err => toast('No se pudo leer el archivo: ' + err.message)); return; }
  if (a === 'impComputo') { const f = el.files[0]; el.value = ''; if (f) importarComputo(f).catch(err => toast('No se pudo leer el archivo: ' + err.message)); return; }
  if (a === 'pendPu') { snapshot(); const x = pendDe(el.dataset.t2, el.dataset.cod), v = parseNum(el.value); if (el.dataset.t2 === 'jor') x.basico = v; else x.pu = v; aprobarPrecio(x, 'corregido'); toast(`${x.desc}: aprobado con ${money2(v)}.`); return commit(); }
  if (el.id === 'apuOrig') { S.ui.apuOrig = el.value; return queueRender(); }
  if (a === 'addMat' || a === 'addMo') { if (!el.value) return; snapshot(); S.apus[+el.dataset.k][a === 'addMat' ? 'mat' : 'mo'].push({cod:el.value, cc:1}); return commit(); }
  if (a === 'pliegoRubro') { const cf = S.ui.pliego; cf.rubros = el.checked ? [...cf.rubros, el.value] : cf.rubros.filter(x => x !== el.value); return commit(); }
  if (a === 'contratoRubro') { snapshot(); const c = o.contratos.find(x => x.id === S.ui.contrato) || o.contratos[0]; c.rubros = el.checked ? [...c.rubros, el.value] : c.rubros.filter(x => x !== el.value); return commit(); }
  if (a === 'periodo') { snapshot(); cambiarPeriodo(o, el.value); toast(`Plan pasado a ${pL(o).pl}.`); return commit(); }
  if (a === 'togAnticipo') { snapshot(); const c = o.contratos[+el.dataset.ci]; if (el.checked) c.anticipo = c.anticipoPrev || 0.1; else { c.anticipoPrev = c.anticipo; c.anticipo = 0; } return commit(); }
  if (a === 'selC') { S.ui.selC = el.checked ? [...S.ui.selC, el.value] : S.ui.selC.filter(c => c !== el.value); return queueRender(); }
  if (a === 'selGrupo') { const cods = compras(o).filter(x => String(x.semana) === el.dataset.w).map(x => x.ins.cod); S.ui.selC = el.checked ? [...new Set([...S.ui.selC, ...cods])] : S.ui.selC.filter(c => !cods.includes(c)); return queueRender(); }
  if (el.id === 'selProv') { S.ui.prov = el.value; return; }
  if (el.id === 'selContrato') { S.ui.contrato = el.value; S.ui.cert = null; return commit(); }
  if (el.id === 'plCierre') { S.ui.pliego.cierre = el.value; return commit(); }
  if (el.id === 'plPlazo') { S.ui.pliego.plazo = parseNum(el.value); return commit(); }
  if (el.id === 'plPlazoU') { const cf = S.ui.pliego, d = {dias:1, quincenas:15, meses:30}; cf.plazo = Math.max(1, Math.round((+cf.plazo || 0) * d[cf.plazoU || 'dias'] / d[el.value])); cf.plazoU = el.value; return commit(); }
});
// el selector de análisis de cada ítem se completa al usarlo (son más de 400 opciones)
function llenarApus(el) {
  if (el.dataset.lazy !== 'apu' || el.dataset.full) return; const v = el.value; el.dataset.full = '1';
  const g = (l, L) => `<optgroup label="${l}">${L.map(a => `<option value="${esc(a.id)}">APU ${esc(a.id)} · ${esc(a.desc.slice(0, 40))}</option>`).join('')}</optgroup>`;
  el.innerHTML = `<option value="">Precio manual</option>` + g('Planilla 11-2021', S.apus.filter(a => !String(a.id).startsWith('CI '))) + g('Cuadernillo de incidencias', S.apus.filter(a => String(a.id).startsWith('CI ')));
  el.value = v;
}
// diagrama de barras: moverse entre celdas con flechas, Enter y Tab como en una planilla
main.addEventListener('keydown', e => {
  const el = e.target; if (!el.matches?.('td.w input')) return;
  const td = el.closest('td'), tr = td.closest('tr'), col = [...tr.children].indexOf(td);
  const filas = [...tr.closest('tbody').querySelectorAll('tr')].filter(r => r.querySelector('td.w input'));
  const fi = filas.indexOf(tr), largo = el.value.length, ini = el.selectionStart, fin = el.selectionEnd, todo = ini === 0 && fin === largo;
  let dest = null;
  if (e.key === 'ArrowUp') dest = filas[fi - 1]?.children[col];
  else if (e.key === 'ArrowDown' || (e.key === 'Enter' && !e.shiftKey)) dest = filas[fi + 1]?.children[col];
  else if (e.key === 'Enter' && e.shiftKey) dest = filas[fi - 1]?.children[col];
  else if (e.key === 'ArrowLeft' && (ini === 0 && fin === 0 || todo)) dest = td.previousElementSibling;
  else if (e.key === 'ArrowRight' && (ini === largo || todo)) dest = td.nextElementSibling;
  const inp = dest?.querySelector?.('input'); if (!inp) return;
  e.preventDefault(); inp.focus(); inp.select();
});
main.addEventListener('focusin', e => { if (e.target.matches?.('td.w input')) setTimeout(() => { if (document.activeElement === e.target) e.target.select(); }, 0); });
main.addEventListener('pointerdown', e => { if (e.target.matches?.('select[data-lazy]')) llenarApus(e.target); });
main.addEventListener('focusin', e => { if (e.target.matches?.('select[data-lazy]')) llenarApus(e.target); });
main.addEventListener('input', e => {
  if (e.target.id === 'qIns') { S.ui.qIns = e.target.value; queueRender(); }
  if (e.target.id === 'qApu') { S.ui.qApu = e.target.value; queueRender(); }
  if (e.target.id === 'qTar') { S.ui.qTar = e.target.value; queueRender(); }
  if (e.target.id === 'qRef') { S.ui.qRef = e.target.value; queueRender(); }
});
main.addEventListener('click', e => {
  const b = e.target.closest('button,[data-contrato],[data-cert],[data-gen],a[data-contrato-go]'); if (!b) return;
  const o = O();
  if (b.dataset.doc) { S.ui.doc = {type:b.dataset.doc, id:b.dataset.id, from:route()}; location.hash = 'documento'; return; }
  if (b.dataset.apu != null && b.tagName === 'BUTTON') { S.ui.apu = b.dataset.apu; return queueRender(); }
  if (b.dataset.contratoGo) { S.ui.contrato = b.dataset.contratoGo; return; }
  if (b.dataset.contrato && b.tagName === 'TR') { S.ui.contrato = b.dataset.contrato; return queueRender(); }
  if (b.dataset.gen != null && b.tagName === 'TR') { S.ui.gen = +b.dataset.gen; return queueRender(); }
  if (b.dataset.cert != null && b.tagName === 'TR') { S.ui.cert = +b.dataset.cert; return queueRender(); }
  const a = b.dataset.act;
  if (a === 'back') { location.hash = S.ui.doc?.from || 'inicio'; }
  else if (a === 'pdf') { const d = S.ui.doc, t = ($('.doc h1')?.innerText || d.type).replace(/[\\/:*?"<>|]/g, '').trim(); generarPdf(`${t} - ${o.nombre.replace(/[\\/:*?"<>|]/g, '')}`.slice(0, 116) + '.pdf'); }
  else if (a === 'print') { try { window.print(); } catch (err) { toast('La impresión no está disponible en esta vista previa.'); } }
  else if (a === 'delLinea') { snapshot(); S.apus[+b.dataset.k][b.dataset.s].splice(+b.dataset.j, 1); commit(); }
  else if (a === 'dupApu') { const src = S.apus.find(x => String(x.id) === String(S.ui.apu)) || S.apus[0]; if (!src) return; snapshot();
    const id = Math.max(0, ...S.apus.map(x => +x.id).filter(Number.isFinite)) + 1, c = JSON.parse(JSON.stringify(src));
    Object.assign(c, {id, desc:src.desc + ' (copia)', puHoja:0, origen:`Copia de ${src.id}`}); S.apus.push(c); S.ui.apu = String(id); S.ui.qApu = ''; S.ui.apuOrig = '';
    commit(); toast(`Análisis N° ${id} creado como copia de ${src.id}. Cambiale la descripción y los coeficientes.`); }
  else if (a === 'newApu') { snapshot(); const id = Math.max(0, ...S.apus.map(x => +x.id).filter(Number.isFinite)) + 1; S.apus.push({id, desc:'Nuevo análisis', u:'m2', rubro:'Obra civil', mat:[], mo:[], eq:[], puHoja:0}); S.ui.apu = String(id); commit(); }
  else if (a === 'bulkEstado' || a === 'bulkProv') { const v = a === 'bulkEstado' ? $('#bulkEstado').value : $('#bulkProv').value.trim(); if (a === 'bulkProv' && !v) return toast('Escribí el nombre del proveedor.');
    snapshot(); S.ui.selC.forEach(c => { o.compras[c] ||= {}; o.compras[c][a === 'bulkEstado' ? 'estado' : 'proveedor'] = v; }); toast(`${S.ui.selC.length} materiales actualizados.`); commit(); }
  else if (a === 'bulkAll') { S.ui.selC = compras(o).map(x => x.ins.cod); queueRender(); }
  else if (a === 'bulkNone') { S.ui.selC = []; queueRender(); }
  else if (a === 'newGeneral') { snapshot(); const l = o.generales[o.generales.length - 1]; const n = l ? l.n + 1 : 0; o.generales.push({n, desde:l ? addDays(l.hasta, 1) : o.inicio, hasta:today(), honorarios:l?.honorarios || 0}); S.ui.gen = n; commit(); toast(`Certificado general N° ${String(n).padStart(2, '0')} creado hasta hoy. Ajustá las fechas si hace falta.`); }
  else if (a === 'resetIntro') { snapshot(); delete o.specIntro; commit(); }
  else if (a === 'resetCond') { snapshot(); delete o.condGen; commit(); }
  else if (a === 'insPliego') { snapshot(); const r = o.rubros.find(x => x.cod === b.dataset.r); o.specs[r.cod] = pliegoBase(r); commit(); }
  else if (a === 'addJornal') { snapshot(); const n = S.jornales.filter(j => j.cod.startsWith('MOC')).length + 1; S.jornales.push({...MOC, cod:'MOC' + n, desc:'Contratista ' + n + ' (presupuesto global)'}); commit(); }
  else if (a === 'addInsumo') fichaInsumo(null);
  else if (a === 'fichaIns') fichaInsumo(b.dataset.cod);
  else if (a === 'bloqCert' || a === 'bloqGen') { const x = a === 'bloqCert' ? o.certificados[+b.dataset.ci] : o.generales[+b.dataset.gi]; if (!x) return; snapshot(); if (x.bloq) { delete x.bloq; toast('Certificado desbloqueado.'); } else { x.bloq = today(); toast('Certificado bloqueado.'); } return commit(); }
  else if (a === 'bloqParams') { snapshot(); if (S.params.bloq) { delete S.params.bloq; toast('Parámetros desbloqueados.'); } else { S.params.bloq = today(); toast('Parámetros de precio bloqueados.'); } commit(); }
  else if (a === 'addIndice') { snapshot(); const l = S.indices[S.indices.length - 1]; const [y, m] = l.mes.split('-').map(Number); const d = new Date(y, m, 1); S.indices.push({mes:`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, valor:l.valor}); commit(); }
  else if (a === 'xlsx') { const d = S.ui.doc; if (xlsx[d.type]) xlsx[d.type](o, d.id); else { const el = $('.doc'), t = (el.querySelector('h1')?.innerText || d.type).replace(/[\\/:*?"<>|]/g, '').trim(); xlsxDesdeDoc(el, `${t} - ${o.nombre.replace(/[\\/:*?"<>|]/g, '')}.xlsx`.slice(0, 120)); } }
  else if (a === 'plantilla') xlsx.plantilla();
  else if (a === 'addExtra') abrirBuscador({titulo:'Agregar material al pedido', lista:S.insumos.map(i => ({id:i.cod, txt:i.desc, sub:`${i.cod} · ${i.tipo} · ${money2(i.pu)}/${i.u}${i.borrador ? ' · borrador' : ''}`})),
    alElegir:id => { snapshot(); (o.comprasExtra ||= []).push({cod:id, q:1, semana:0}); S.ui.abrirExtras = true; commit(); toast('Material agregado: cargá la cantidad y cuándo se necesita.'); }});
  else if (a === 'delExtra') { snapshot(); o.comprasExtra.splice(+b.dataset.j, 1); commit(); }
  else if (a === 'addArm') { snapshot(); const ap = S.apus[+b.dataset.k]; ap.arm = {b:0.2, h:0.2, nota:'', lin:[{t:'long', d:12, n:4}, {t:'est', d:6, largo:0.74, sep:0.15}]}; aplicarArmadura(ap); commit(); }
  else if (a === 'addArmLin') { snapshot(); const ap = S.apus[+b.dataset.k]; ap.arm.lin.push({t:'long', d:8, n:2}); aplicarArmadura(ap); commit(); }
  else if (a === 'delArm') { snapshot(); const ap = S.apus[+b.dataset.k]; ap.arm.lin.splice(+b.dataset.j, 1); aplicarArmadura(ap); commit(); }
  else if (a === 'limpiarPlan') { snapshot(); o.items.forEach(i => { i.plan = Array(o.semanas).fill(0); }); delete o.planEjemplo; commit(); toast('Plan vacío: todos los ítems en 0 %. Podés deshacer.'); }
  else if (a === 'pickApu') buscarApuItem(b.dataset.path);
  else if (a === 'delItem') eliminarItem(o, b.dataset.cod);
  else if (a === 'pickLinea') buscarLinea(+b.dataset.k, b.dataset.s);
  else if (a === 'fPend') { S.ui.fPend = b.dataset.v; queueRender(); }
  else if (a === 'aprobPend' || a === 'rechPend') { snapshot(); const x = pendDe(b.dataset.t2, b.dataset.cod); if (a === 'aprobPend') aprobarPrecio(x); else rechazarPrecio(x, b.dataset.t2); commit(); }
  else if (a === 'aprobVis') { const f = S.ui.fPend || 'todos', L = pendientes().filter(({x}) => f === 'todos' || (f === 'E') === (x.prop.fuente === 'E'));
    snapshot(); L.forEach(({x}) => aprobarPrecio(x)); toast(`${L.length} precios aprobados. Podés deshacer.`); commit(); }
  else if (a === 'vistaPlan') { S.ui.vistaPlan = b.dataset.v; queueRender(); }
  else if (a === 'vistaP') { S.ui.vistaP = b.dataset.v; queueRender(); }
  else if (a === 'newAdic') { snapshot(); o.adicionales ||= []; const n = (o.adicionales.at(-1)?.n || 0) + 1; o.adicionales.push({n, fecha:today(), titulo:'', aprobado:null}); addAdicItem(o, n); commit(); toast(`Adicional N° ${String(n).padStart(2, '0')} creado.`); }
  else if (a === 'addAdicItem') { snapshot(); addAdicItem(o, +b.dataset.n); commit(); }
  else if (a === 'aprobarAdic') { snapshot(); const ad = o.adicionales.find(x => x.n === +b.dataset.n);
    if (ad.aprobado) { ad.aprobado = null; ad.precios = null; toast('Adicional reabierto: sus precios vuelven a seguir los vigentes.'); }
    else { ad.precios = Object.fromEntries(presu(o).rows.filter(r => r.it.adic === ad.n).map(r => [r.it.cod, {pumat:r.pumat, pumo:r.pumo}])); ad.aprobado = today(); toast(`Adicional N° ${String(ad.n).padStart(2, '0')} aprobado.`); }
    commit(); }
  else if (a === 'bloqueo') { snapshot();
    if (o.bloqueo) { o.bloqueo = null; toast('Presupuesto desbloqueado: vuelve a seguir los precios de insumos y análisis.'); }
    else { const P = presu(o); o.bloqueo = {fecha:today(), total:P.base.total, precios:Object.fromEntries(P.base.rows.map(r => [r.it.cod, {pumat:r.pumat, pumo:r.pumo}]))}; toast(`Presupuesto bloqueado en ${money(P.base.total)}.`); }
    commit(); }
  else if (a === 'addItem') { snapshot(); const r = o.rubros[o.rubros.length - 1] || (o.rubros.push({cod:'1', nombre:'General'}), o.rubros[0]); const n = o.items.filter(i => i.rubro === r.cod).length + 1; o.items.push({cod:`${r.cod}.${n}`, rubro:r.cod, desc:'Nuevo ítem', u:'m2', q:1, apu:null, pumat:0, pumo:0, plan:Array(o.semanas).fill(0)}); commit(); toast(`Ítem ${r.cod}.${n} agregado al rubro ${r.nombre}.`); }
  else if (a === 'newContrato') { snapshot(); const id = 'C' + (o.contratos.length + 1); o.contratos.push({id, nombre:`Subcontrato ${o.contratos.length + 1}`, contratista:'A designar', cuit:'', tipo:'MATMO', rubros:[], fondoReparo:0.05, anticipo:0.2, indice:1, indItems:{}, plazoDias:30, fecha:today(), modalidad:'Unidad de medida', pago:'Certificados quincenales por avance medido.', redet:{activa:false, base:today().slice(0, 7)}}); S.ui.contrato = id; commit(); }
  else if (a === 'newOrden') { snapshot(); const c = o.contratos.find(x => x.id === S.ui.contrato) || o.contratos[0]; o.ordenes.push({n:o.ordenes.length + 1, contrato:c.id, fecha:today(), titulo:'Nueva orden de trabajo', items:[], plazoDias:15, obs:''}); commit(); }
  else if (a === 'newCert') { const c = o.contratos.find(x => x.id === S.ui.contrato) || o.contratos[0]; const ch = o.certificados.filter(x => x.contrato === c.id).sort((p, q) => p.n - q.n); const last = ch[ch.length - 1];
    snapshot(); const n = last ? last.n + 1 : 0; o.certificados.push({n, contrato:c.id, fecha:last ? addDays(last.fecha, 14) : today(), medicion:{...(last?.medicion || {})}, precios:{...(last?.precios || {})}, actualizacion:0}); S.ui.cert = n; commit(); toast(`Certificado N° ${String(n).padStart(2, '0')} creado a partir del acumulado anterior.`); }
});
$('#obraSel').addEventListener('change', e => { S.obraId = e.target.value; S.ui.contrato = null; S.ui.cert = null; commit(); });
$('#undoBtn').addEventListener('click', () => { const t = hist.pop(); if (!t) return; S = JSON.parse(t); save(); render(); toast('Cambio deshecho.'); });
$('#menuBtn').addEventListener('click', () => {
  const m = $('#modal'); m.hidden = false;
  m.innerHTML = `<div class="box" role="dialog" aria-modal="true" aria-label="Datos"><h2 style="margin-top:0">Datos</h2><p class="small mute">Los cambios se guardan en este navegador. Exportá un respaldo para pasarlos a otra computadora.</p>
  <div style="display:grid;gap:8px;margin-top:12px"><button data-m="new" type="button">Nueva obra vacía</button><button class="ghost" data-m="dup" type="button">Duplicar la obra actual</button><label class="btn ghost" style="justify-content:center">Nueva obra desde Excel (cómputo)<input type="file" accept=".xlsx,.csv,.txt,.xls,.pdf" data-m="impComputo" hidden></label><button class="ghost" data-m="exp" type="button">Exportar respaldo (.json)</button><button class="ghost danger" data-m="delObra" type="button">Eliminar la obra actual…</button>
  <label class="btn ghost" style="justify-content:center">Importar respaldo<input type="file" accept=".json,application/json" data-m="imp" hidden></label>
  <button class="ghost" data-m="reset" type="button">Volver a los datos de las planillas</button><button class="ghost" data-m="close" type="button">Cerrar</button></div></div>`;
});
/* Ficha de insumo: crear o editar sus características antes de ponerlo vigente */
function fichaInsumo(cod) {
  const i = cod ? S.insumos.find(x => x.cod === cod) : null;
  S.ui.ficha = {cod, d:i ? {cod:i.cod, tipo:i.tipo, desc:i.desc, u:i.u, pres:i.pres || 1, envase:Math.round(i.pu * (i.pres || 1) * 100) / 100, conIva:false, fuente:i.fuente || i.aprob?.fuente || '', marca:i.marca || '', obs:i.obs || ''}
    : {cod:'N' + String(S.insumos.filter(x => /^N\d+$/.test(x.cod)).length + 1).padStart(3, '0'), tipo:'', desc:'', u:'u', pres:1, envase:0, conIva:false, fuente:'', marca:'', obs:''}};
  pintarFicha();
}
function pintarFicha() {
  const F = S.ui.ficha, d = F.d, i = F.cod ? S.insumos.find(x => x.cod === F.cod) : null, pu = (d.envase || 0) / (d.conIva ? 1 + S.params.iva : 1) / (d.pres || 1);
  const usos = i ? S.apus.filter(a => a.mat.some(l => l.cod === i.cod)).length : 0, tipos = [...new Set(S.insumos.map(x => x.tipo))].sort(), us = [...new Set(S.insumos.map(x => x.u))].sort();
  const f = (k, l, extra = '') => `<label class="f">${l}<input class="txt" data-fi="${k}" value="${esc(d[k] ?? '')}" ${extra}></label>`;
  const m = $('#modal'); m.hidden = false;
  m.innerHTML = `<div class="box" role="dialog" aria-modal="true" aria-label="Ficha de insumo" style="max-width:640px"><h2 style="margin-top:0">${i ? 'Editar insumo' : 'Nuevo insumo'}</h2>
    ${i && usos ? `<p class="small"><span class="tag warn">en uso</span> Este insumo está en ${usos} análisis: al guardar, cambian sus precios y los de los presupuestos que no estén bloqueados.</p>` : ''}
    ${i?.borrador ? '<p class="small"><span class="tag warn">borrador</span> Todavía no está vigente: no aparece al armar análisis.</p>' : ''}
    <div class="grid-f" style="grid-template-columns:1fr 2fr">
      ${f('cod', 'Código')}${f('tipo', 'Tipo o rubro', 'list="dlTipos"')}
      <label class="f" style="grid-column:1/-1">Descripción<input class="txt" data-fi="desc" value="${esc(d.desc)}" placeholder="Ej.: Cemento Portland CPC40 x 50 kg"></label>
      ${f('u', 'Unidad de uso en los análisis', 'list="dlUn" placeholder="kg, m3, m2, ml, u, l, barra"')}
      <label class="f">Presentación (cuánto trae el envase, en ${esc(d.u || 'u')})<input class="num" inputmode="decimal" data-fi="pres" value="${esc(inNum(d.pres))}"></label>
      <label class="f">Precio del envase<input class="num" inputmode="decimal" data-fi="envase" value="${esc(inNum(d.envase))}"></label>
      <label class="f" style="flex-direction:row;align-items:center;gap:8px"><input type="checkbox" style="width:20px;height:20px;min-height:0;flex:none" data-fi="conIva" ${d.conIva ? 'checked' : ''}> El precio incluye IVA</label>
      ${f('fuente', 'Proveedor o fuente del precio')}${f('marca', 'Marca / modelo')}
      <label class="f" style="grid-column:1/-1">Observaciones<input class="txt" data-fi="obs" value="${esc(d.obs)}"></label></div>
    <p class="panel soft small" style="margin:10px 0">Precio unitario que usan los análisis: <b>${money2(pu)} por ${esc(d.u || 'u')}</b> sin IVA${d.pres > 1 ? ` (envase de ${qty(d.pres)} ${esc(d.u)} a ${money2(pu * d.pres)} sin IVA)` : ''}.</p>
    <datalist id="dlTipos">${tipos.map(t => `<option value="${esc(t)}">`).join('')}</datalist><datalist id="dlUn">${us.map(t => `<option value="${esc(t)}">`).join('')}</datalist>
    <div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap"><button class="ghost" data-m="close" type="button">Cancelar</button>
      ${!i || i.borrador ? '<button class="ghost" data-fb="borrador" type="button">Guardar como borrador</button>' : ''}<button data-fb="vigente" type="button">${i && !i.borrador ? 'Guardar cambios' : 'Guardar y poner vigente'}</button></div></div>`;
}
function guardarFicha(borrador) {
  const F = S.ui.ficha, d = F.d, cod = String(d.cod || '').trim();
  if (!d.desc.trim()) return toast('Falta la descripción.');
  if (!cod) return toast('Falta el código.');
  if (cod !== F.cod && S.insumos.some(x => x.cod === cod)) return toast(`Ya existe un insumo con el código ${cod}.`);
  snapshot();
  let i = F.cod ? S.insumos.find(x => x.cod === F.cod) : null;
  if (!i) { i = {}; S.insumos.unshift(i); S.ui.qIns = ''; }
  if (F.cod && cod !== F.cod) S.apus.forEach(a => a.mat.forEach(l => { if (l.cod === F.cod) l.cod = cod; }));
  const pu = Math.round((d.envase || 0) / (d.conIva ? 1 + S.params.iva : 1) / (d.pres || 1) * 100) / 100;
  if (i.pu != null && Math.abs(i.pu - pu) > 0.005) (i.hist ||= []).push({fecha:today(), pu:i.pu});
  Object.assign(i, {cod, tipo:d.tipo.trim() || 'Otros', desc:d.desc.trim(), u:d.u.trim() || 'u', pres:d.pres || 1, pu, fuente:d.fuente.trim(), marca:d.marca.trim(), obs:d.obs.trim()});
  if (i.prop && Math.abs(i.prop.pu - pu) > 0.005) aprobarPrecio(i, 'corregido');
  if (borrador) i.borrador = true; else delete i.borrador;
  delete S.ui.ficha; $('#modal').hidden = true; commit();
  toast(borrador ? `${i.desc} guardado como borrador: no está vigente hasta que lo pongas vigente.` : `${i.desc} guardado y vigente.`);
}
function confirmarBorrarObra() {
  const o = O(), m = $('#modal');
  if (S.obras.length < 2) { m.hidden = true; return toast('Es la única obra: creá otra antes de eliminarla.'); }
  m.innerHTML = `<div class="box" role="dialog" aria-modal="true" aria-label="Eliminar obra"><h2 style="margin-top:0">¿Eliminar "${esc(o.nombre)}"?</h2>
    <p>Se borran su cómputo y presupuesto, adicionales, plan, contratos, órdenes y certificados (${o.items.length} ítems, ${o.contratos.length} contratos, ${o.certificados.length} certificados). Los análisis de precios e insumos no se tocan.</p>
    <p class="small mute">Podés recuperarla con Deshacer mientras no cierres la página. Para guardarla aparte, exportá un respaldo antes.</p>
    <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px"><button class="ghost" data-m="close" type="button">Cancelar</button><button class="brick" data-m="delObraOk" type="button">Eliminar obra</button></div></div>`;
}
$('#modal').addEventListener('click', e => {
  if (e.target.dataset?.i === 'ok') return confirmarImport();
  if (e.target.dataset?.fb && S.ui.ficha) return guardarFicha(e.target.dataset.fb === 'borrador');
  const lb = e.target.closest?.('[data-l]')?.dataset.l;
  if (lb === 'ok') return aplicarLista();
  if (lb === 'ver') { S.ui.lista.ver = e.target.closest('[data-l]').dataset.v; return modalLista(); }
  if (lb === 'crearTodos') { S.ui.lista.filas.forEach(f => { if (!f.dest) f.dest = '__nuevo'; }); S.ui.lista.ver = 'todos'; return modalLista(); }
  if (e.target.dataset?.m === 'delObra') return confirmarBorrarObra();
  if (e.target.dataset?.m === 'delObraOk') { const o = O(); if (S.obras.length < 2) return; snapshot(); S.obras.splice(S.obras.indexOf(o), 1); S.obraId = S.obras[0].id; $('#modal').hidden = true; location.hash = 'inicio'; commit(); return toast(`Obra "${o.nombre}" eliminada. Podés deshacer.`); }
  const pk = e.target.closest?.('[data-pk]'); if (pk && PK) return cerrarBuscador(pk.dataset.pk === 'pick' ? pk.dataset.id : undefined);
  if (PK && e.target.id === 'modal') return cerrarBuscador();
  const k = e.target.dataset?.m; if (e.target.id === 'modal' || k === 'close') { $('#modal').hidden = true; if (S.ui.imp) delete S.ui.imp; if (S.ui.lista) delete S.ui.lista; if (S.ui.ficha) delete S.ui.ficha; return; } if (!k || k === 'imp' || k === 'impComputo') return;
  const o = O();
  if (k === 'new') { snapshot(); const id = 'o' + Date.now().toString(36); S.obras.push({id, nombre:'Obra nueva', etapa:'', comitente:'', ubicacion:'San Miguel de Tucumán', sup:0, fechaPresu:today(), inicio:today(), semanas:12, rubros:[{cod:'1', nombre:'Trabajos preliminares'}], items:[], contratos:[], certificados:[], ordenes:[], generales:[], indCliente:{general:1, rubros:{}, items:{}}, compras:{}, gastos:{}, specs:{}, obs:['Los precios no incluyen IVA.']}); S.obraId = id; location.hash = 'presupuesto'; }
  if (k === 'dup') { snapshot(); const c = JSON.parse(JSON.stringify(o)); c.id = 'o' + Date.now().toString(36); c.nombre += ' (copia)'; c.bloqueo = null; c.certificados = []; c.generales = []; S.obras.push(c); S.obraId = c.id; }
  if (k === 'exp') guardarArchivo(`presupuesto-obra-${today()}.json`, new Blob([JSON.stringify(S, null, 1)], {type:'application/json'}));
  if (k === 'reset') { snapshot(); S = migrar(fromSeed()); toast('Datos restablecidos desde las planillas. Podés deshacer.'); }
  $('#modal').hidden = true; commit();
});
$('#modal').addEventListener('input', e => { if (e.target.id === 'bq' && PK) { PK.q = e.target.value; pintarBuscador(); } });
$('#modal').addEventListener('keydown', e => { if (e.target.id === 'bq' && e.key === 'Enter') { const f = $('#bres [data-pk=pick]'); if (f) { e.preventDefault(); cerrarBuscador(f.dataset.id); } } });
$('#modal').addEventListener('change', e => {
  const fi = e.target.dataset.fi; if (fi && S.ui.ficha) { const d = S.ui.ficha.d; d[fi] = fi === 'conIva' ? e.target.checked : ['pres', 'envase'].includes(fi) ? parseNum(e.target.value) : e.target.value; if (['pres', 'envase', 'conIva', 'u'].includes(fi)) pintarFicha(); return; }
  const dl = e.target.dataset.l, LL = S.ui.lista;
  if (dl === 'fuente') { LL.fuente = e.target.value; return; }
  if (dl === 'iva') { LL.conIva = e.target.checked; return modalLista(); }
  if (dl === 'base') { const f = LL.filas[+e.target.dataset.k]; f.base = e.target.value; if (f.base === 'contenido' && !f.cont) f.cont = {q:1, txt:'otra cantidad'}; return modalLista(); }
  if (dl === 'contQ') { const f = LL.filas[+e.target.dataset.k]; f.cont = {...(f.cont || {}), q:parseNum(e.target.value) || 1}; return modalLista(); }
  if (dl === 'dest') { const f = LL.filas[+e.target.dataset.k];
    if (e.target.value === '__buscar') return abrirBuscador({titulo:`Insumo para: ${f.desc}`, lista:objsLista().map(i => ({id:i.cod, txt:i.desc, sub:`${i.cod} · ${i.tipo} · ${money2(i.pu)}/${i.u}`})), alElegir:id => { f.dest = id; f.base = baseDe(f, idxLista()[id]); modalLista(); }});
    f.dest = e.target.value; const i = idxLista()[f.dest]; if (i) f.base = baseDe(f, i); return modalLista(); }
  const di = e.target.dataset.i;
  if (di === 'destino') { S.ui.imp.destino = e.target.value; return modalImport(); }
  if (di === 'nombre') { S.ui.imp.nombre = e.target.value; return; }
  if (di === 'soloMO') { S.ui.imp.soloMO = e.target.checked; return modalImport(); }
  if (di === 'pmat' || di === 'pmo') { const it = S.ui.imp.items[+e.target.dataset.k], v = precioAR(e.target.value) || 0;
    if (it.pumat == null) it.pumat = it.pumo != null ? 0 : it.pu || 0; if (it.pumo == null) it.pumo = 0;
    if (di === 'pmat') it.pumat = v; else it.pumo = v; it.pu = 0; return; }
  if (di === 'apu') { const it = S.ui.imp.items[+e.target.dataset.k];
    if (e.target.value === '__buscar') { const L = listaApus(); return abrirBuscador({titulo:`Análisis para: ${it.desc}`, ayuda:`Ítem en ${it.u}.`, lista:L, u:normU(it.u), actual:it.apu, alElegir:id => { it.apu = id; modalImport(); }}); }
    it.apu = e.target.value; return modalImport(); }
  if (e.target.dataset.m === 'impComputo' && e.target.files[0]) { const f = e.target.files[0]; S.ui.imp = null; return importarComputo(f).catch(err => toast('No se pudo leer el archivo: ' + err.message)); }
  if (e.target.dataset.m !== 'imp' || !e.target.files[0]) return;
  e.target.files[0].text().then(t => { const v = JSON.parse(t); if (!v.obras) throw new Error('archivo sin obras'); snapshot(); S = migrar(v); $('#modal').hidden = true; commit(); toast('Respaldo importado.'); }).catch(err => toast('No se pudo importar: ' + err.message));
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (PK) return cerrarBuscador(); $('#modal').hidden = true; } if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); $('#undoBtn').click(); } });
window.addEventListener('hashchange', () => { render(); $('#main').focus({preventScroll:true}); window.scrollTo(0, 0); });

// ===== Asistente: caja de chat con Claude en todas las pestañas (capacidad sample con herramientas de la página) =====
const PESTANAS = {inicio:'Resumen', insumos:'Insumos y jornales', apu:'Análisis de precios', presupuesto:'Cómputo y presupuesto', plan:'Plan y curva de inversión', compras:'Compras anticipadas', pliego:'Pliego para cotizar', contratos:'Contratos y órdenes', certificados:'Mediciones y certificados', general:'Certificado general'};
const AS = {msgs:[], ocupado:false, ctrl:null, cambios:0};
const nrm = t => sinTilde(String(t ?? '')).toLowerCase();
const coincideAs = (txt, q) => { const w = nrm(q).split(/\s+/).filter(Boolean); const t = nrm(txt); return w.every(x => t.includes(x)); };
const r2 = n => Math.round((n || 0) * 100) / 100;
function rubroDeObra(o, nombre) {
  const n = String(nombre || '').trim() || 'General';
  const base = t => nrm(t).replace(/[^a-z0-9 ]/g, '').replace(/s\b/g, '').trim();
  let r = o.rubros.find(x => x.cod === n || base(x.nombre) === base(n)) || o.rubros.find(x => base(x.nombre).startsWith(base(n)) || base(n).startsWith(base(x.nombre)));
  if (!r) { r = {cod:String(Math.max(0, ...o.rubros.map(y => +y.cod).filter(Number.isFinite)) + 1), nombre:n}; o.rubros.push(r); }
  return r;
}
function sigCod(o, r) { const n = Math.max(0, ...o.items.filter(i => i.rubro === r.cod).map(i => +String(i.cod).split('.').pop()).filter(Number.isFinite)) + 1; return `${r.cod}.${n}`; }
function bloqueada(o) { if (o.bloqueo) throw new Error('El presupuesto de esta obra está bloqueado: desbloquealo en Cómputo y presupuesto para cambiar ítems.'); }
const cambio = fn => { snapshot(); try { const r = fn(); AS.cambios++; commit(); return r; } catch (e) { hist.pop(); throw e; } };
const HERR = [
  {name:'ver_estado', description:'Pestaña abierta, obras disponibles, datos y totales de la obra activa, rubros y parámetros (gastos generales, beneficio, IVA, cargas sociales).', inputSchema:{type:'object', properties:{}},
   execute:() => { const o = O(), P = presu(o); return {pestana:PESTANAS[route()] || route(), obras:S.obras.map(x => ({id:x.id, nombre:x.nombre, activa:x.id === o.id})),
     obra:{nombre:o.nombre, etapa:o.etapa, comitente:o.comitente, ubicacion:o.ubicacion, sup:o.sup, inicio:o.inicio, semanas:o.semanas, soloManoDeObra:!!o.soloMO, bloqueada:!!o.bloqueo, items:o.items.length, contratos:o.contratos.length, certificados:o.certificados.length, totalSinIVA:Math.round(P.total)},
     rubros:P.porRubro.map(x => ({cod:x.r.cod, nombre:x.r.nombre, items:x.rows.length, total:Math.round(x.total)})), params:S.params}; }},
  {name:'buscar', description:'Busca en la base por palabras. tipo: "analisis" (análisis de precios), "insumo" (materiales), "tarea" (mano de obra por tarea y jornales), "item" (ítems del cómputo de la obra activa). Devuelve hasta 20.', inputSchema:{type:'object', properties:{tipo:{type:'string', enum:['analisis', 'insumo', 'tarea', 'item']}, texto:{type:'string'}}, required:['tipo', 'texto']},
   execute:({tipo, texto}) => { const II = insIdx(), A = apuIdx();
     if (tipo === 'analisis') return S.apus.filter(a => coincideAs(`${a.id} ${a.desc} ${a.rubro}`, texto)).slice(0, 20).map(a => ({id:String(a.id), desc:a.desc, u:a.u, rubro:a.rubro, precio:Math.round(apuCalc(a, II).pu)}));
     if (tipo === 'insumo') return S.insumos.filter(i => coincideAs(`${i.cod} ${i.desc} ${i.tipo} ${i.marca || ''}`, texto)).slice(0, 20).map(i => ({cod:i.cod, desc:i.desc, u:i.u, presentacion:i.pres, precioSinIVA:r2(i.pu), aAprobar:!!i.prop, fuente:i.fuente || ''}));
     if (tipo === 'tarea') return S.jornales.filter(j => coincideAs(`${j.cod} ${j.desc} ${j.rubro || ''}`, texto)).slice(0, 20).map(j => ({cod:j.cod, desc:j.desc, u:j.u, precio:r2(j.basico), grupo:j.grupo || 'jornal'}));
     return presu().rows.filter(r => coincideAs(`${r.it.cod} ${r.it.desc}`, texto)).slice(0, 20).map(r => ({cod:r.it.cod, desc:r.it.desc, u:r.it.u, cantidad:r.it.q, analisis:r.it.apu, pu:Math.round(r.pu)})); }},
  {name:'ver_items', description:'Lista los ítems del cómputo de la obra activa (opcional: solo un rubro, por nombre o código), con cantidad, análisis asignado y precio.', inputSchema:{type:'object', properties:{rubro:{type:'string'}}},
   execute:({rubro} = {}) => { const o = O(), r = rubro && o.rubros.find(x => x.cod === rubro || nrm(x.nombre) === nrm(rubro));
     return presu(o).rows.filter(x => !r || x.it.rubro === r.cod).slice(0, 150).map(x => ({cod:x.it.cod, rubro:o.rubros.find(y => y.cod === x.it.rubro)?.nombre, desc:x.it.desc, u:x.it.u, cantidad:x.it.q, analisis:x.it.apu, pu:Math.round(x.pu), parcial:Math.round(x.parc)})); }},
  {name:'ver_analisis', description:'Detalle de un análisis de precios por su id: materiales, mano de obra y precio.', inputSchema:{type:'object', properties:{id:{type:'string'}}, required:['id']},
   execute:({id}) => { const a = apuIdx()[String(id)]; if (!a) throw new Error('No existe el análisis ' + id); const c = apuCalc(a);
     return {id:String(a.id), desc:a.desc, u:a.u, rubro:a.rubro, materiales:c.mat.map(l => ({cod:l.cod, desc:l.desc, u:l.u, cantidad:l.cc, pu:r2(l.pu)})), manoDeObra:c.mo.map(l => ({cod:l.cod, desc:l.desc, u:l.u, cantidad:l.cc, pu:r2(l.pu)})), costoDirecto:Math.round(c.costo), precio:Math.round(c.pu)}; }},
  {name:'ir_a', description:'Abre una pestaña de la app.', inputSchema:{type:'object', properties:{pestana:{type:'string', enum:Object.keys(PESTANAS)}}, required:['pestana']},
   execute:({pestana}) => { location.hash = pestana; return 'ok'; }},
  {name:'cambiar_obra', description:'Cambia la obra activa por su id (ver_estado lista las obras).', inputSchema:{type:'object', properties:{id:{type:'string'}}, required:['id']},
   execute:({id}) => { if (!S.obras.some(o => o.id === id)) throw new Error('No existe esa obra'); S.obraId = id; commit(); return 'ok'; }},
  {name:'crear_obra', description:'Crea una obra nueva vacía y la deja activa.', inputSchema:{type:'object', properties:{nombre:{type:'string'}, comitente:{type:'string'}, ubicacion:{type:'string'}, sup:{type:'number'}, inicio:{type:'string', description:'AAAA-MM-DD'}, semanas:{type:'number'}, soloManoDeObra:{type:'boolean'}}, required:['nombre']},
   execute:d => cambio(() => { const id = 'o' + Date.now().toString(36);
     S.obras.push({id, nombre:d.nombre, etapa:'', comitente:d.comitente || '', ubicacion:d.ubicacion || 'San Miguel de Tucumán', sup:d.sup || 0, fechaPresu:today(), inicio:d.inicio || today(), semanas:d.semanas || 12, soloMO:!!d.soloManoDeObra,
       rubros:[], items:[], contratos:[], certificados:[], ordenes:[], generales:[], indCliente:{general:1, rubros:{}, items:{}}, compras:{}, gastos:{}, specs:{}, obs:['Los precios no incluyen IVA.']});
     S.obraId = id; return {id}; })},
  {name:'editar_obra', description:'Cambia datos generales de la obra activa.', inputSchema:{type:'object', properties:{nombre:{type:'string'}, etapa:{type:'string'}, comitente:{type:'string'}, ubicacion:{type:'string'}, sup:{type:'number'}, inicio:{type:'string'}, semanas:{type:'number'}, soloManoDeObra:{type:'boolean'}}},
   execute:d => cambio(() => { const o = O(); for (const k of ['nombre', 'etapa', 'comitente', 'ubicacion', 'sup', 'inicio']) if (d[k] != null) o[k] = d[k];
     if (d.soloManoDeObra != null) o.soloMO = d.soloManoDeObra;
     if (d.semanas && d.semanas !== o.semanas) { o.semanas = d.semanas; o.items.forEach(i => { i.plan = (i.plan || []).slice(0, d.semanas); while (i.plan.length < d.semanas) i.plan.push(0); }); } return 'ok'; })},
  {name:'agregar_items', description:'Agrega ítems al cómputo de la obra activa. rubro: nombre de un rubro existente de la obra (ver_estado los lista); se crea solo si no hay uno equivalente. analisis: id de un análisis existente (opcional; sin análisis el ítem queda sin precio salvo que se den precioMaterial/precioManoDeObra por unidad, sin IVA).', inputSchema:{type:'object', properties:{items:{type:'array', items:{type:'object', properties:{rubro:{type:'string'}, desc:{type:'string'}, u:{type:'string'}, cantidad:{type:'number'}, analisis:{type:'string'}, precioMaterial:{type:'number'}, precioManoDeObra:{type:'number'}}, required:['desc', 'u', 'cantidad']}}}, required:['items']},
   execute:({items}) => cambio(() => { const o = O(), A = apuIdx(); bloqueada(o);
     return items.map(d => { if (d.analisis && !A[String(d.analisis)]) throw new Error('No existe el análisis ' + d.analisis); const r = rubroDeObra(o, d.rubro), cod = sigCod(o, r);
       o.items.push({cod, rubro:r.cod, desc:d.desc, u:normU(d.u) || 'u', q:d.cantidad || 0, apu:d.analisis ? String(d.analisis) : null, pumat:d.analisis ? 0 : d.precioMaterial || 0, pumo:d.analisis ? 0 : d.precioManoDeObra || 0, plan:Array(o.semanas).fill(0)}); return cod; }); })},
  {name:'editar_item', description:'Modifica un ítem del cómputo por su código (ej. "3.2"). analisis: "" para quitarlo.', inputSchema:{type:'object', properties:{cod:{type:'string'}, desc:{type:'string'}, u:{type:'string'}, cantidad:{type:'number'}, analisis:{type:'string'}, precioMaterial:{type:'number'}, precioManoDeObra:{type:'number'}}, required:['cod']},
   execute:d => cambio(() => { const o = O(); bloqueada(o); const it = o.items.find(i => i.cod === d.cod); if (!it) throw new Error('No existe el ítem ' + d.cod);
     if (d.analisis && !apuIdx()[String(d.analisis)]) throw new Error('No existe el análisis ' + d.analisis);
     if (d.desc != null) it.desc = d.desc; if (d.u != null) it.u = normU(d.u); if (d.cantidad != null) it.q = d.cantidad;
     if (d.analisis != null) it.apu = d.analisis ? String(d.analisis) : null; if (d.precioMaterial != null) it.pumat = d.precioMaterial; if (d.precioManoDeObra != null) it.pumo = d.precioManoDeObra; return 'ok'; })},
  {name:'borrar_item', description:'Elimina un ítem del cómputo. No se puede si tiene avance certificado.', inputSchema:{type:'object', properties:{cod:{type:'string'}}, required:['cod']},
   execute:({cod}) => cambio(() => { const o = O(); bloqueada(o); const k = o.items.findIndex(i => i.cod === cod); if (k < 0) throw new Error('No existe el ítem ' + cod);
     if (JSON.stringify(o.certificados).includes(`"${cod}"`)) throw new Error('El ítem tiene mediciones o certificados: no se borra.'); o.items.splice(k, 1); return 'ok'; })},
  {name:'crear_insumo', description:'Crea un material en la base. precio: el del envase/presentación; pres: cuánto trae el envase en la unidad u (ej. bolsa 25 kg → u "kg", pres 25). conIva: si el precio incluye IVA.', inputSchema:{type:'object', properties:{desc:{type:'string'}, tipo:{type:'string'}, u:{type:'string'}, pres:{type:'number'}, precio:{type:'number'}, conIva:{type:'boolean'}, fuente:{type:'string'}, marca:{type:'string'}}, required:['desc', 'u', 'precio']},
   execute:d => cambio(() => { const cod = 'N' + String(S.insumos.filter(x => /^N\d+$/.test(x.cod)).length + 1).padStart(3, '0'), pres = d.pres || 1;
     S.insumos.unshift({cod, tipo:d.tipo || 'Otros', desc:d.desc, u:normU(d.u) || 'u', pres, pu:r2(d.precio / (d.conIva ? 1 + S.params.iva : 1) / pres), fuente:d.fuente || 'Asistente', marca:d.marca || '', obs:'', aprob:{fecha:today(), fuente:d.fuente || 'Asistente', como:'asistente'}}); return {cod}; })},
  {name:'cambiar_precio_insumo', description:'Actualiza el precio de un material existente. precio: del envase/presentación del insumo.', inputSchema:{type:'object', properties:{cod:{type:'string'}, precio:{type:'number'}, conIva:{type:'boolean'}, fuente:{type:'string'}}, required:['cod', 'precio']},
   execute:d => cambio(() => { const i = insIdx()[d.cod]; if (!i) throw new Error('No existe el insumo ' + d.cod); const pu = r2(d.precio / (d.conIva ? 1 + S.params.iva : 1) / (i.pres || 1));
     (i.hist ||= []).push({fecha:today(), pu:i.pu}); i.pu = pu; if (d.fuente) i.fuente = d.fuente; delete i.prop; i.aprob = {fecha:today(), fuente:d.fuente || 'Asistente', como:'asistente'}; return {puSinIVA:pu}; })},
  {name:'cambiar_precio_tarea', description:'Actualiza el precio de una tarea de mano de obra o jornal (sin IVA).', inputSchema:{type:'object', properties:{cod:{type:'string'}, precio:{type:'number'}}, required:['cod', 'precio']},
   execute:d => cambio(() => { const j = S.jornales.find(x => x.cod === d.cod); if (!j) throw new Error('No existe ' + d.cod); j.basico = d.precio; delete j.prop; j.aprob = {fecha:today(), fuente:'Asistente', como:'asistente'}; return 'ok'; })},
  {name:'crear_analisis', description:'Crea un análisis de precios. materiales: [{cod insumo, cantidad}], manoDeObra: [{cod jornal o tarea, cantidad}]. Verificá los códigos con buscar antes.', inputSchema:{type:'object', properties:{desc:{type:'string'}, u:{type:'string'}, rubro:{type:'string'}, materiales:{type:'array', items:{type:'object', properties:{cod:{type:'string'}, cantidad:{type:'number'}}}}, manoDeObra:{type:'array', items:{type:'object', properties:{cod:{type:'string'}, cantidad:{type:'number'}}}}}, required:['desc', 'u']},
   execute:d => cambio(() => { const II = insIdx(), J = new Set(S.jornales.map(j => j.cod));
     for (const l of d.materiales || []) if (!II[l.cod]) throw new Error('No existe el insumo ' + l.cod);
     for (const l of d.manoDeObra || []) if (!J.has(l.cod) && !II[l.cod]) throw new Error('No existe la tarea o jornal ' + l.cod);
     const n = Math.max(0, ...S.apus.map(a => +String(a.id).replace(/^AS /, '')).filter(Number.isFinite)) + 1, id = 'AS ' + n;
     S.apus.push({id, desc:d.desc, u:normU(d.u) || 'u', rubro:d.rubro || 'General', mat:(d.materiales || []).map(l => ({cod:l.cod, cc:l.cantidad})), mo:(d.manoDeObra || []).map(l => ({cod:l.cod, cc:l.cantidad})), eq:[], origen:'Asistente (' + today() + ')'});
     return {id, precio:Math.round(apuCalc(S.apus.at(-1)).pu)}; })},
];
function sistemaAsistente() {
  return `Sos el asistente de "Presupuesto de Obra", la app de presupuestos de un estudio de arquitectura de Tucumán, Argentina. Hablás en español rioplatense, breve y claro.
La app encadena: insumos y jornales → análisis de precios (APU) → cómputo y presupuesto de cada obra → plan y curva de inversión → compras → pliego → contratos → mediciones y certificados → certificado general al comitente.
El usuario está en la pestaña "${PESTANAS[route()] || route()}" de la obra "${O().nombre}". Ayudalo con esa pestaña: explicá cómo cargar, consultá datos con las herramientas y hacé cargas cuando te lo pida.
Reglas:
- Todos los precios de la app son SIN IVA. Si te dan un precio con IVA, pasalo a sin IVA (o usá conIva) y decilo.
- Antes de asignar un análisis o insumo, buscá su código con "buscar"; no inventes códigos.
- Si el pedido es ambiguo o grande (borrar, cambiar muchos precios), preguntá antes de cargar.
- Después de cada carga, decí en una línea qué cambiaste y que se puede deshacer con el botón Deshacer.
- Para contratos, certificados, plan, compras y pliego no tenés herramientas de carga: explicá paso a paso cómo hacerlo en la pantalla.
- Los precios del presupuestador son la base; a contratistas se les aplica un índice de ajuste y al comitente el índice del estudio.`;
}
function pintarChat() {
  const box = $('#chatLog'); if (!box) return;
  box.replaceChildren(...AS.msgs.map(m => { const d = document.createElement('div'); d.className = 'cm ' + (m.role === 'user' ? 'yo' : 'ia'); d.textContent = m.content; return d; }));
  if (!AS.msgs.length) { const d = document.createElement('div'); d.className = 'cm ia mute'; d.textContent = `Hola. Estoy para ayudarte con la carga en cada pestaña. Ahora estás en ${PESTANAS[route()] || 'la app'}. Probá: "agregá 30 m² de mampostería Brimax de 15 al rubro Mampostería" o "¿cuánto suma el rubro eléctrico?".`; box.append(d); }
  box.scrollTop = box.scrollHeight;
  $('#chatSend').textContent = AS.ocupado ? 'Detener' : 'Enviar';
}
async function enviarChat() {
  if (AS.ocupado) { AS.ctrl?.abort(); return; }
  const inp = $('#chatIn'), t = inp.value.trim(); if (!t) return;
  const sample = window.claude?.use ? await window.claude.use('sample').catch(() => null) : null;
  if (!sample) { AS.msgs.push({role:'user', content:t}, {role:'assistant', content:'El asistente funciona cuando la app está abierta dentro de Claude.'}); inp.value = ''; return pintarChat(); }
  inp.value = ''; AS.msgs.push({role:'user', content:t}); const resp = {role:'assistant', content:'Pensando…'}; AS.msgs.push(resp);
  AS.ocupado = true; AS.ctrl = new AbortController(); AS.cambios = 0; pintarChat();
  const hist = AS.msgs.slice(0, -1).slice(-16).map(m => ({...m}));
  hist[hist.length - 1] = {role:'user', content:`${sistemaAsistente()}\n\n---\nPedido del usuario: ${t}`};
  const tools = HERR.map(h => ({...h, execute:async x => { try { return await h.execute(x || {}); } catch (e) { throw new Error(e.message); } }}));
  try { const r = await sample(hist, {tools, signal:AS.ctrl.signal, cache:false, onText:({text}) => { resp.content = text || 'Pensando…'; pintarChat(); }}); resp.content = r.text || '(sin respuesta)'; }
  catch (e) { resp.content = e?.name === 'AbortError' ? (resp.content === 'Pensando…' ? 'Detenido.' : resp.content + ' [detenido]') : e?.code === 'not_granted' ? 'No se dio permiso para usar Claude desde la app.' : e?.code === 'rate_limited' ? 'Claude está ocupado: probá de nuevo en un rato.' : 'No pude responder: ' + (e?.message || e); }
  AS.ocupado = false; AS.ctrl = null; pintarChat();
  if (AS.cambios) toast(`El asistente hizo ${AS.cambios} cambio${AS.cambios > 1 ? 's' : ''}. Podés deshacerlos con Deshacer.`);
}
function abrirChat(v) { const p = $('#chatPanel'); p.hidden = !v; $('#chatBtn').setAttribute('aria-expanded', String(v)); if (v) { pintarChat(); $('#chatIn').focus(); } }
$('#chatBtn').addEventListener('click', () => abrirChat($('#chatPanel').hidden));
$('#chatX').addEventListener('click', () => abrirChat(false));
$('#chatNuevo').addEventListener('click', () => { if (AS.ocupado) return; AS.msgs = []; pintarChat(); });
$('#chatSend').addEventListener('click', enviarChat);
$('#chatIn').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviarChat(); } e.stopPropagation(); });
window.addEventListener('hashchange', () => { if (!$('#chatPanel').hidden && !AS.msgs.length) pintarChat(); });
S = migrar(load());
if (S.catalogo?.nuevo) { delete S.catalogo.nuevo; save(); setTimeout(() => toast(`Se cargaron ${S.apus.filter(a => String(a.id).startsWith('CI ')).length} análisis del cuadernillo y precios nuevos: hay ${pendientes().length} precios de internet para aprobar en Insumos y jornales.`), 400); }
S.ui ||= {};
render();
}
