"""Genera app/seed.js a partir de las planillas originales.

Uso: python3 tools/build_seed.py <analisis.xlsx> <certificados.xlsx> <pliego.txt> app/seed.js
(el .txt del pliego se obtiene con: pdftotext -layout pliego.pdf pliego.txt)
"""
import openpyxl, json, re, sys, warnings
warnings.filterwarnings('ignore')
apu_path, cert_path, pliego_path, out_path = sys.argv[1:5]

# ---------- 1. Análisis de precios ----------
wb = openpyxl.load_workbook(apu_path, data_only=True)
ws = wb['Analisis']
rows = list(ws.iter_rows(values_only=True))
def v(r, c):
    return rows[r][c] if c < len(rows[r]) else None

P = {  # parámetros globales (fila 14-18)
    'cargasSociales': v(13, 5) or 0, 'gg': v(14, 5) or 0, 'gf': v(15, 5) or 0,
    'beneficio': v(16, 5) or 0, 'impuestos': v(17, 5) or 0, 'incremento': v(16, 12) or 1,
    'iva': 0.21,
}
jornales = []
for r in range(20, 24):
    jornales.append({'cod': v(r, 2), 'desc': v(r, 3), 'u': 'hs', 'basico': round(v(r, 5), 4)})

mats = []; tipo = None
wm = wb['Materiales']
for r in wm.iter_rows(min_row=13, values_only=True):
    if r[0]: tipo = r[0]
    if r[1] and r[2] and r[1] not in ('X',):
        mats.append({'cod': str(r[1]).strip(), 'tipo': tipo, 'desc': str(r[2]).strip(), 'pres': r[3],
                     'u': r[4], 'pu': round(r[6] or 0, 4)})
matidx = {m['cod']: m for m in mats}

apus = []; i = 0
while i < len(rows):
    if v(i, 2) in ('P', 'S', 'B') and isinstance(v(i, 3), (int, float)):
        it = {'id': int(v(i, 3)), 'desc': str(v(i, 4)).strip(), 'u': str(v(i, 11) or '').strip(),
              'rubro': str(v(i, 14) or '').strip().capitalize(), 'mat': [], 'mo': [], 'eq': [],
              'puHoja': round(v(i, 13) or 0, 2)}
        sec = None; j = i + 2
        while j < len(rows) and j < i + 40:
            if v(j, 2) in ('P', 'S', 'B') and isinstance(v(j, 3), (int, float)): break
            if v(j, 4): sec = v(j, 4)
            code = v(j, 5)
            if code == 'Precio Unitario del Item': break
            if sec == 'MATERIALES' and code and code not in ('X', 'x'):
                code = str(code).strip()
                if code not in matidx:
                    m = {'cod': code, 'tipo': 'Otros', 'desc': str(v(j, 6)).strip(), 'pres': 1, 'u': v(j, 7), 'pu': round(v(j, 10) or 0, 4)}
                    mats.append(m); matidx[code] = m
                it['mat'].append({'cod': code, 'cc': v(j, 8) or 0})
            elif sec == 'MANO DE OBRA' and code and code not in ('X', 'x'):
                code = str(code).strip()
                if code.upper() in ('XOE', 'XO', 'XMO', 'XA'):
                    code = code.upper()
                elif code not in matidx:  # subcontrato de mano de obra cotizado como insumo
                    m = {'cod': code, 'tipo': 'Mano de obra subcontratada', 'desc': str(v(j, 6)).strip(), 'pres': 1, 'u': v(j, 7), 'pu': round(v(j, 10) or 0, 4)}
                    mats.append(m); matidx[code] = m
                it['mo'].append({'cod': code, 'cc': v(j, 8) or 0})
            elif sec == 'TRANSPORTE Y EQUIPO' and v(j, 6) and (v(j, 11) or 0):
                it['eq'].append({'desc': v(j, 6), 'monto': v(j, 11)})
            j += 1
        if it['desc'] not in ('xxxx', 'None'): apus.append(it)
        i = j; continue
    i += 1
used = {m['cod'] for a in apus for m in a['mat'] + a['mo']}
insumos = [m for m in mats if m['cod'] in used or m['pu'] > 0]

# Presupuestos de la hoja "Presupuesto OPC3 PB": dos obras
wp = wb['Presupuesto OPC3 PB']
def leer_presu(r0, r1, semanas=3):
    items = []
    for r in wp.iter_rows(min_row=r0, max_row=r1, values_only=True):
        if isinstance(r[0], (int, float)) and r[1]:
            plan = [r[11 + k] or 0 for k in range(semanas)]
            items.append({'apu': int(r[1]), 'rubro': str(r[2]).strip().capitalize(), 'desc': str(r[3]).strip(),
                          'q': r[5], 'u': r[6], 'plan': plan})
    return items
obra_bano = leer_presu(5, 29)
obra_aa = leer_presu(46, 55)

# Gastos reales (presupuesto vs gastos)
gastos = {}
wg = wb['presupuesto vs gastos 2 ordenad']
for r in wg.iter_rows(min_row=5, max_row=55, values_only=True):
    if isinstance(r[0], (int, float)) and r[1]:
        gastos[int(r[1])] = {'pic': r[11], 'deposito': r[12], 'comprado': r[13] if isinstance(r[13], (int, float)) else 0,
                             'mo': r[14] if isinstance(r[14], (int, float)) else 0, 'obs': r[14] if isinstance(r[14], str) else (r[16] or '')}

# ---------- 2. Certificados ----------
wc = openpyxl.load_workbook(cert_path, data_only=True)
def leer_cert(ws):
    rows = list(ws.iter_rows(values_only=True))
    H = [str(h).strip() if h else '' for h in rows[9]]
    iac = H.index('ACUM'); ipu = H.index('PU MO'); iq = H.index('CANTIDAD')
    items = []; foot = {}
    for r in rows[10:]:
        c = r[2]
        if isinstance(c, str) and c.startswith('SUBTOTAL'): break
        if r[1] is None or not c: continue
        b = str(r[1])
        if '.' not in b:
            items.append({'rubro': b, 'nombre': str(c).strip()}); continue
        items.append({'cod': b, 'desc': str(c).strip(), 'u': r[3], 'q': r[iq] or 0, 'pu': r[ipu] or 0, 'acum': r[iac] or 0})
    for r in rows:
        c = r[2]
        if isinstance(c, str) and c.strip().startswith(('SUBTOTAL', 'TOTAL')):
            nums = [x for x in r if isinstance(x, (int, float))]
            foot[c.split('-')[0].strip()] = nums[-1] if nums else None
    titulo = [x for x in rows[4] if x][-1]
    return items, foot, titulo

hojas = sorted([n for n in wc.sheetnames if '(2)' not in n])
certs_raw = [leer_cert(wc[n]) for n in hojas]
base_items, _, _ = certs_raw[-1]
rubros = []; items_prc = []; rub = None
for it in base_items:
    if 'rubro' in it:
        rub = {'cod': it['rubro'], 'nombre': it['nombre'].strip().capitalize()}; rubros.append(rub); continue
    items_prc.append({'cod': it['cod'], 'rubro': rub['cod'], 'desc': it['desc'], 'u': it['u'] or 'gl',
                      'q': round(it['q'], 6), 'pumo': round(it['pu'], 2), 'pumat': 0})
idx = {x['cod']: x for x in items_prc}

certificados = []; prev = {}; extension = {}
for n, (items, foot, titulo) in enumerate(certs_raw):
    m = re.search(r'(\d{1,2})(\d{2})(\d{2})\s*$', titulo)
    d, mo, y = m.group(1), m.group(2), m.group(3)
    fecha = f'20{y}-{mo}-{int(d):02d}'
    med = {}; precios = {}
    for it in items:
        if 'cod' not in it: continue
        q = it['q'] or 0
        acum_q = round((it['acum'] or 0) * q, 6)
        cod = it['cod']
        # Hoja reinició el ítem (anterior=0 y acumulado menor al ya certificado):
        # se modela como ampliación de cómputo para no perder lo certificado.
        raw_prev = prev.get(cod, 0)
        if acum_q + 1e-9 < raw_prev:
            extension[cod] = extension.get(cod, 0) + raw_prev
        prev[cod] = acum_q
        acum_q += extension.get(cod, 0)
        if acum_q: med[cod] = round(acum_q, 6)
        precios[cod] = round(it['pu'] or 0, 2)
    certificados.append({'n': n, 'fecha': fecha, 'contrato': 'C1', 'medicion': med, 'precios': precios,
                         'actualizacion': 0, 'subtotalHoja': round(foot.get('SUBTOTAL', 0), 2),
                         'totalHoja': round(foot.get('TOTAL', 0), 2)})
for c in certificados:  # guardar sólo precios que difieren del contrato vigente
    c['precios'] = {k: p for k, p in c['precios'].items() if k in idx and abs(p - idx[k]['pumo']) > 0.01}
for cod, ext in extension.items():
    idx[cod]['q'] = round(idx[cod]['q'] + ext, 6)
    idx[cod]['nota'] = 'Cómputo ampliado: la planilla original reinició este ítem a 0% en un certificado posterior.'

# ---------- 3. Pliego: extractos por rubro ----------
t = open(pliego_path, encoding='utf-8').read().split('\n')
sec = '\n'.join(t[9100:10340])
parts = re.split(r'\n\s*(\d{1,2})\s*-\s*([A-ZÁÉÍÓÚÑ ]{5,})\n', '\n' + sec)
pliego = {}
for k in range(1, len(parts), 3):
    name, body = parts[k + 1].strip(), parts[k + 2]
    body = re.sub(r'Sección VII\..*', '', body)
    paras = [re.sub(r'\s+', ' ', p).strip() for p in re.split(r'\n\s*\n', body) if len(p.strip()) > 60]
    txt = ' '.join(paras)[:1100]
    txt = txt[:txt.rfind('.') + 1] if '.' in txt else txt
    if len(txt) > 150: pliego[name.capitalize()] = txt

seed = {
    'version': 1,
    'params': P, 'jornales': jornales, 'insumos': insumos, 'apus': apus, 'pliego': pliego,
    'gastosBano': gastos,
    'raw': {'obraBano': obra_bano, 'obraAA': obra_aa, 'rubrosPRC': rubros, 'itemsPRC': items_prc, 'certificados': certificados},
}
with open(out_path, 'w', encoding='utf-8') as f:
    f.write('// Generado por tools/build_seed.py a partir de las planillas originales. No editar a mano.\n')
    f.write('window.SEED_RAW = ' + json.dumps(seed, ensure_ascii=False, default=str) + ';\n')
print('apus', len(apus), 'insumos', len(insumos), 'itemsPRC', len(items_prc), 'certs', len(certificados), 'pliego', list(pliego), 'ext', extension)
