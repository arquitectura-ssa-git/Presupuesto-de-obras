"""Genera app/catalogo.js con:
  - los 301 análisis del Cuadernillo de Incidencias 2010 (tools/datos/cuad.json) y sus ~190 materiales,
  - la lista N°102 de mano de obra por tarea de la revista AyC nov-2026 (tools/datos/mo_t.txt),
  - los análisis de costos de referencia AyC nov-2026 (tools/datos/ref_t.txt),
  - precios de internet (dic-2026) para materiales y jornales UOCRA, marcados "a aprobar".
Uso: python3 tools/build_catalogo.py
"""
import json, re, pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
D = ROOT / 'tools' / 'datos'
IVA = 1.21
FECHA = '2026-12-07'
FUENTES = {
    'P': ('PropData, costos noviembre 2026', 'https://www.propdata.com.ar/costos/historial/noviembre-2026'),
    'S': ('Servidos.ar, precios materiales dic-2026 (AMBA)', 'https://servidos.ar/precio-materiales-construccion'),
    'A': ('AppMaestro, precios de materiales dic-2026', 'https://appmaestro.com.ar/precios/materiales/'),
    'U': ('Escala UOCRA nov-2026, zona A (acuerdo 21/09/2026)', 'https://appmaestro.com.ar/precios/escala-uocra/'),
    'E': ('Estimado según materiales similares', ''),
}

# precio CON IVA por unidad del cuadernillo, fuente, nota
PM = {
 'ADHESIVO VINILICO': (13128, 'A', ''),
 'ADHESIVOS PARA PISOS Y REVEST.': (26185 / 30, 'P', 'bolsa 30 kg $26.185'),
 'AGUARRAS MINERAL': (5200, 'S', ''),
 'ALAMBRE LISO GALV.': (10500, 'E', 'según alambre de atar'),
 'ALAMBRE NEGRO N° 16': (9699, 'P', ''),
 'ALFOMBRA ALTO': (30000, 'E', ''), 'ALFOMBRA BOUCLE': (18000, 'E', ''), 'ALFOMBRA PELO': (25000, 'E', ''),
 'ANTIOXIDO SINTETICO': (17000, 'S', ''),
 'ARANDELAS': (100, 'E', ''),
 'ARENA FINA': (45283, 'S', ''), 'ARENA GRUESA': (43609, 'P', ''), 'ARENA MEDIANA': (44000, 'E', 'entre arena fina y gruesa'),
 'AZULEJO LISO BLANCO': (19458, 'P', 'cerámico revestimiento 30x45'), 'AZULEJO LISO COLOR': (21000, 'E', 'según cerámico revestimiento'),
 'BALDOSA DE GOMA': (9000, 'E', ''), 'BALDOSA VINILICA': (22000, 'E', ''),
 'BALDOSON ADOQUINADO': (18000, 'E', ''), 'BALDOSON GRANZA': (20000, 'E', ''),
 'BARNIZ MARINO': (14000, 'E', ''),
 'BLOQUE DE H°': (1944, 'P', 'bloque 19x19x39'),
 'BOVEDILLA CERAMICA': (1500, 'E', ''), 'BOVEDILLA H°': (1300, 'E', ''), 'BOVEDILLA POLIEST.': (2414, 'P', 'bloque telgopor para losa'),
 'CAL': (9411 / 30, 'P', 'cal hidráulica 30 kg'), 'CAL AEREA HIDRATADA': (397, 'A', ''),
 'CASCOTES': (35659, 'P', ''), 'CASCOTES DE LADRILLO': (35659, 'P', ''),
 'CEMENTO': (16719 / 50, 'P', 'cemento portland 50 kg $16.719'), 'CEMENTO DE ALBAÑILERIA': (14118 / 50, 'P', 'bolsa 50 kg'),
 'CERAMICO COMUN': (11000, 'S', 'cerámico 45x45'), 'CERAMICO ESMALTADO': (23596, 'P', 'cerámico piso 45x45'),
 'CERAMICO P/ AZOTEA': (15000, 'E', ''), 'CERAMICO REVEST.': (19458, 'P', 'revestimiento 30x45'),
 'CHAPA ALUM. N° 24 (0.88 M)': (120000, 'E', 'por chapa'), 'CHAPA BRONCE': (35000, 'E', ''),
 'CHAPA FIBROCEM. (1.097 M) 6MM': (45000, 'E', 'por chapa'), 'CHAPA GALV. LISA N° 24 (0.88 M)': (65000, 'E', 'según chapa C25 1,10x3 $75.920'),
 'CHAPA N°18': (60000, 'E', ''),
 'CLAVO CABEZA DE PLOMO 3"': (120, 'E', ''), 'CLAVO PUNTA PARIS': (4586, 'P', ''), 'CLAVO PUNTA PARIS 1"': (4586, 'P', ''),
 'CORREA FILIG. "T" (3Ø8 + Ø6)': (4500, 'E', 'según precio de barras Ø8 y Ø6'),
 'VIGA FILIG. RECT.(4Ø10 + Ø8)': (9000, 'E', 'según precio de barras Ø10 y Ø8'),
 'CRISTAL ESMERILADO 3MM': (30000, 'E', 'según float 4 mm $28.500'), 'CRISTAL ESMERILADO 43MM': (34000, 'E', 'según float 4 mm'),
 'CRISTAL ESMERILADO 6MM': (48000, 'E', 'según float 4 mm'),
 'CRISTAL FLOAT 3MM COLOCADO': (24000, 'E', 'según float 4 mm'), 'CRISTAL FLOAT 4MM COLOCADO': (28500, 'S', ''),
 'CRISTAL FLOAT 5MM COLOCADO': (36000, 'E', 'según float 4 mm'), 'CRISTAL FLOAT 6MM COLOCADO': (43000, 'E', 'según float 4 mm'),
 'CRISTAL FLOAT 8MM COLOCADO': (58000, 'E', 'según float 4 mm'), 'CRISTAL FLOAT 10MM COLOCADO': (72000, 'E', 'según float 4 mm'),
 'CRISTAL GRIS/BRONCE 4MM': (37000, 'E', 'float +30 %'), 'CRISTAL GRIS/BRONCE 5MM': (47000, 'E', 'float +30 %'),
 'CRISTAL GRIS/BRONCE 6MM': (56000, 'E', 'float +30 %'), 'CRISTAL GRIS/BRONCE 8MM': (75000, 'E', 'float +30 %'),
 'CRISTAL GRIS/BRONCE 10MM': (94000, 'E', 'float +30 %'),
 'CRISTAL TEMPLADO 10MM': (140000, 'E', ''), 'CRISTAL TRASLUCIDO': (30000, 'E', ''),
 'DESMOLDANTE PARA ENCOFRADOS': (4500, 'E', ''), 'ELEMENTO PARA FIJACION': (150, 'E', ''),
 'EMULSION ASFALTICA': (4000, 'E', 'según membrana líquida 20 kg'), 'ENTAB. TARUGADO': (60000, 'E', ''),
 'ESMALTE SINTETICO': (56000 / 4, 'S', 'lata 4 L $56.000'),
 'ESPEJADO 4 MM': (38000, 'E', ''), 'ESPEJO 3 MM': (34000, 'E', ''), 'ESPEJO 4 MM': (40000, 'E', ''),
 'ESPEJO 5 MM': (48000, 'E', ''), 'ESPEJO 6 MM': (56000, 'E', ''), 'ESPEJO GRIS/BRONCE': (52000, 'E', ''),
 'FERRITE': (9000, 'E', ''), 'FIELTRO ASFALTICO': (1500, 'E', ''), 'GANCHOS PARA CHAPAS': (350, 'E', ''),
 'GRANITO': (180000, 'E', ''), 'GRANZA GRIS': (12000, 'E', ''), 'GRANZA RUBIA': (12000, 'E', ''),
 'HIERRO TORSIONADO': (2590, 'S', 'barra Ø10 12 m $19.190 (7,4 kg)'),
 'LAD. HUECO': (874, 'P', '12x18x33'), 'LAD. HUECO 12X18X25': (760, 'E', 'según 12x18x33'),
 'LAD. HUECO 12X18X33': (874, 'P', ''), 'LAD. HUECO 18X18X33': (1230, 'P', ''),
 'LAD. HUECO 8X18X25': (600, 'E', 'según 8x18x33 $763'), 'LAD. HUECO DECORADO': (1500, 'E', ''),
 'LADRILLITOS': (300, 'E', ''), 'LADRILLO COMUN': (470, 'P', ''), 'LADRILLO MACIZO': (470, 'P', 'ladrillo común'),
 'LADRILLO SELEC.': (482, 'P', 'ladrillo visto'), 'LISTON DE LADRILLO': (250, 'E', ''),
 'LAJA PIZARRA': (28000, 'E', ''), 'LAJA PIZARRA 15X30': (28000, 'E', ''), 'LAJA PIZARRA 20X20': (28000, 'E', ''),
 'LAJA PIZARRA 20X30': (28000, 'E', ''), 'LAJA PIZARRA 30X30': (30000, 'E', ''), 'LAJA PIZARRA 40X40': (32000, 'E', ''),
 'LIJA P/ MADERA': (900, 'E', ''), 'LIJA P/ METAL': (1100, 'E', ''), 'LOSETA H° 50X50': (22000, 'E', ''),
 # madera: tirante pino 2"x4"x3,05 m $25.000 (servidos) = 6,67 pie² → $3.750 por pie²
 'MADERA ESCUADRIA': (3750, 'E', 'pino, según tirante 2x4 $25.000'),
 'MADERA ESCUADRIA 1"X11/2"': (1540, 'E', '$3.750/pie²'), 'MADERA ESCUADRIA 1"X2"': (2050, 'E', '$3.750/pie²'),
 'MADERA ESCUADRIA 1"X3"': (3080, 'E', '$3.750/pie²'), 'MADERA ESCUADRIA 1"X31/2"': (3590, 'E', '$3.750/pie²'),
 'MADERA ESCUADRIA 1"X6"': (6150, 'E', '$3.750/pie²'), 'MADERA ESCUADRIA 11/2"X2"': (3080, 'E', '$3.750/pie²'),
 'MADERA ESCUADRIA 2"X3"': (6150, 'E', '$3.750/pie²'), 'MADERA ESCUADRIA 3"X3"': (3750, 'E', ''),
 'MADERA ESCUADRIA 3"X6"': (18460, 'E', '$3.750/pie²'), 'MADERA LISTON 1"X1 1/2" EN BRUTO': (3750, 'E', ''),
 'MADERA MACHIMBRADA 1"X6"': (4500, 'E', ''), 'MADERA QUINA': (90000, 'E', ''),
 'MADERA TABLA 1"X4"': (3750, 'E', ''), 'MADERA TABLA 1"X5"': (3750, 'E', ''),
 'MADERA TABLA PINO PARANA CEPILLADA 1"X4"': (4300, 'E', ''), 'MADERA TABLAS': (3750, 'E', ''),
 'MADERA TIRANTE 2"X3"': (3750, 'E', ''),
 'MALLA SIMA 15X15': (29890 / 6, 'P', 'malla Ø4,2 2x3 m $29.890'),
 'MARMOL': (150000, 'E', ''), 'MASILLA PLASTICA': (6000, 'E', ''), 'MASTIC ASFALTICO': (5000, 'E', ''),
 'MEMB. C/ ALUM. 3 MM': (9000, 'E', 'según membrana 4 mm'), 'MEMB. C/ ALUM. 4 MM': (11000, 'P', 'rollo 10 m² $110.000'),
 'MEMB. S/ ALUM. 2 MM': (5500, 'E', ''), 'MEMB. S/ ALUM. 3 MM': (7079, 'A', ''), 'MEMB. S/ ALUM. 4 MM': (9000, 'E', ''),
 'METAL DESP. LIVIANO 1X2': (9000, 'E', ''),
 'MONTANTES 69MM': (6089, 'S', 'montante 70 de 2,60 m'), 'SOLERAS 70MM': (5457, 'S', 'solera 70 de 2,60 m'),
 'MOS. CALCAREO 20X20 CLARO': (22000, 'E', ''), 'MOS. CALCAREO 20X20 OSCURO': (24000, 'E', ''),
 'MOS. GRANITICO CLARO': (26000, 'E', ''), 'MOS. GRANITICO OSCURO': (28000, 'E', ''),
 'PAPEL BASE P/': (1500, 'E', ''), 'PAPEL VINILICO': (12000, 'E', ''), 'PAPEL VINILIZADO': (9000, 'E', ''),
 'PARQUET ALGARROBO': (55000, 'E', ''), 'PARQUET LAPACHO 14': (70000, 'E', ''),
 'PASTINA': (22261 / 5, 'P', 'bolsa 5 kg $22.261'),
 'PEGAMENTO P/': (9000, 'E', ''), 'PEGAMENTO P/ GOMA': (12000, 'E', ''), 'PEGAMENTO P/ PAPEL': (6000, 'E', ''),
 'PEGAMENTO P/ VINILO': (9000, 'E', ''),
 'PIEDRA': (88272, 'P', 'piedra partida 6-20'), 'PIEDRA BOLA': (60000, 'E', ''), 'PIEDRA PARTIDA': (88272, 'P', ''),
 'PINT. AL AGUA': (3500, 'E', ''), 'PINT. AL AGUA COLOR': (4000, 'E', ''),
 'PINT. IMPERM. P/': (10275, 'A', ''), 'PINT. IMPRIMACION': (6000, 'E', 'según fijador $4.250/L'),
 'PINT. LATEX ACRIL.': (127516 / 20, 'P', 'látex exterior 20 L'), 'PINT. LATEX P/': (112500 / 20, 'P', 'látex interior 20 L'),
 'PINTURA ASFALTICA': (4500, 'E', ''),
 'PLACAS DE ROCA DE YESO 2,40X1,20': (18169, 'P', 'placa 12,5 mm'),
 'POLIESTIRENO EXP. 2 CM': (3500, 'E', 'según EPS 25 mm $4.380'), 'POLIESTIRENO EXPANDIDO 4,5CM - 1X1': (6700, 'E', 'según EPS 50 mm $7.400'),
 'POLIESTIRENO MOLIDO': (25000, 'E', ''),
 'PORCELLANATO 30X30': (26000, 'E', 'según porcelanato 60x60'), 'PORCELLANATO 40X40': (26000, 'E', 'según porcelanato 60x60'),
 'REVOQUE FINO': (12074 / 25, 'P', 'premezclado 25 kg'),
 'RIPIO': (35000, 'E', ''), 'RIPIO 1:3': (40000, 'E', 'entre cascote y piedra partida'), 'RIPIO BRUTO FINO': (35000, 'E', ''),
 'RIPIO BRUTO GRUESO': (33000, 'E', ''), 'RIPIO SELECCIONADO': (45000, 'E', ''),
 'SELLADOR P/ MADERA': (9000, 'E', ''),
 'TACO DE MADERA P/': (150, 'E', ''), 'TACOS DE FIJACION': (60, 'E', ''), 'TACOS DE MADERA': (150, 'E', ''),
 'TEJA COLONIAL': (1600, 'E', ''), 'TEJA COLONIAL GRANDE': (2000, 'E', ''), 'TEJA FRANCESA': (1900, 'S', ''),
 'TEJA FRANCESA COMUN': (1900, 'S', ''), 'TEJA FRANCESA ESM.': (3500, 'E', ''), 'TEJA FUEGUINA': (2300, 'E', ''),
 'TEJUELA 20X35': (900, 'E', ''), 'TIERRA NEGRA': (30000, 'E', ''),
 'TORNILLOS': (40, 'E', ''), 'TORNILLOS PARA MADERA': (50, 'E', ''),
 'VELAS RIGIDAS PARA COLGAR': (1500, 'E', ''), 'VELO DE VIDRIO': (1500, 'E', ''),
 'VIGUETA 4.30 A 4.80': (4350, 'P', 'vigueta TP12'),
 'YESO ESPECIAL': (22608 / 40, 'P', 'bolsa 40 kg'),
 'ZOC. CALCAREO 10 CM': (5500, 'E', ''), 'ZOC. CERAMICO': (4000, 'E', ''), 'ZOC. CERAMICO COMUN': (3500, 'E', ''),
 'ZOC. CERAMICO ROJO': (4000, 'E', ''), 'ZOC. GRANITICO 10 CM': (7000, 'E', ''), 'ZOC. LAJA PIZARRA': (6000, 'E', ''),
 'ZOC. MADERA 7CM': (3500, 'E', ''),
}
ALIAS = {'MALLA SIMA 15X15 ﾘ': 'MALLA SIMA 15X15', 'POLIESTIRENO EXP. 2CM': 'POLIESTIRENO EXP. 2 CM',
         'MADERA TABLA 1"x 4"': 'MADERA TABLA 1"X4"'}
MO = {'OFICIAL': 'XO', 'AYUDANTE': 'XA', 'AYUDANTE CARGA DE TIERRA': 'XA', 'AYUDANTE CARGA DE TIERRA TIERRA': 'XA',
      'AYUDANTE RETIRO ESCOMBROS': 'XA'}
TIPO = [('ARENA|RIPIO|PIEDRA|CASCOTE|TIERRA|GRANZA', 'Áridos'), ('CEMENTO|CAL\\b|CAL |YESO|REVOQUE', 'Cementos, cales y yesos'),
        ('LAD|BLOQUE|BOVEDILLA|VIGUETA|TEJUELA', 'Ladrillos, bloques y viguetas'), ('HIERRO|MALLA|ALAMBRE|FILIG|METAL', 'Hierros y metales'),
        ('MADERA|PARQUET|ENTAB', 'Maderas'), ('CRISTAL|ESPEJ', 'Vidrios y espejos'), ('PINT|ESMALTE|LATEX|BARNIZ|AGUARRAS|ANTIOXIDO|SELLADOR|LIJA|IMPRIMACION', 'Pinturas'),
        ('MEMB|ASFALT|FIELTRO|EMULSION|MASTIC|POLIESTIRENO|VELO', 'Aislaciones'), ('CHAPA|TEJA|GANCHOS', 'Cubiertas'),
        ('CERAMICO|AZULEJO|PORCELLANATO|MOS\\.|BALDOS|LOSETA|LAJA|MARMOL|GRANITO|ZOC|ALFOMBRA|PAPEL|PASTINA|ADHESIVO|PEGAMENTO', 'Pisos y revestimientos')]
UN = {'CU': 'u', 'U': 'u', 'KG': 'kg', 'M3': 'm3', 'M2': 'm2', 'ML': 'ml', 'LT': 'l', 'P2': 'pie²', 'PL': 'chapa', 'HS': 'hs'}


def tipo(n):
    for pat, t in TIPO:
        if re.search(pat, n): return t
    return 'Varios'


def cap(s):
    s = s.strip()
    return s[:1] + s[1:].lower()


def main():
    cuad = json.loads((D / 'cuad.json').read_text())
    # correcciones de lectura del cuadernillo
    out = []
    for a in cuad:
        if a['cod'] == '14.q' and len(a['lines']) > 9:
            out.append({**a, 'lines': a['lines'][:9]})
            out.append({**a, 'cod': '14.r', 'desc': 'CUBIERTA CHAPA ALUM. S/ EST. MADERA C/ TEJUELA', 'lines': a['lines'][9:]})
            continue
        if a['cod'] == '4.al' and a['desc'].startswith('DINTELES'):
            a = {**a, 'cod': '4.am'}
        out.append(a)
    cuad = out
    nombres = sorted({ALIAS.get(n, n) for a in cuad for n, u, c in a['lines'] if n not in MO})
    units = {}
    for a in cuad:
        for n, u, c in a['lines']:
            units.setdefault(ALIAS.get(n, n), u)
    falt = [n for n in nombres if n not in PM]
    assert not falt, falt
    insumos, codigo = [], {}
    for k, n in enumerate(nombres, 1):
        pu, f, nota = PM[n]
        cod = f'CI{k:03d}'
        codigo[n] = cod
        insumos.append({'cod': cod, 'tipo': tipo(n), 'desc': cap(n), 'pres': 1, 'u': UN.get(units[n], units[n].lower()), 'pu': 0,
                        'prop': {'pu': round(pu / IVA, 2), 'fuente': f, 'nota': nota, 'fecha': FECHA}})
    # hierro por diámetro en barras de 12 m (precio por ml); reparto típico del kg del cuadernillo por elemento
    # Hierro en BARRAS DE 12 m (criterio del estudio): por elemento y diámetro
    #   m de barra por ml: longitudinales n × 1 m; estribos (perímetro + ganchos) / separación; mallas ancho / separación
    #   barras por ml = m × 1,05 (empalmes) / 12 × 1,03 (desperdicio); barras por m³ = barras por ml / sección (m²)
    KGM = {6: 0.222, 8: 0.395, 10: 0.617, 12: 0.888, 16: 1.578, 20: 2.466, 25: 3.853}
    BARRA = {6: (7220, 'S'), 8: (12224, 'S'), 10: (19190, 'S'), 12: (26470, 'S'), 16: (46167, 'S'), 20: (70928, 'P'), 25: (110800, 'E')}
    for d, (pb, f) in BARRA.items():
        cod = f'HB{d:02d}'
        insumos.append({'cod': cod, 'tipo': 'Hierros y metales', 'desc': f'Hierro aletado ADN-420 Ø{d} mm, barra de 12 m', 'pres': 1, 'u': 'barra', 'pu': 0, 'kgm': KGM[d],
                        'prop': {'pu': round(pb / IVA, 2), 'fuente': f, 'nota': f'{KGM[d] * 12:.2f} kg por barra'.replace('.', ',') + (' · según Ø20 por peso' if f == 'E' else ''), 'fecha': FECHA}})
    L = lambda d, n: {'t': 'long', 'd': d, 'n': n}
    ES = lambda d, largo, sep: {'t': 'est', 'd': d, 'largo': largo, 'sep': sep}
    MA = lambda d, sep, ancho=1: {'t': 'malla', 'd': d, 'sep': sep, 'ancho': ancho}
    col = {'b': .2, 'h': .2, 'nota': 'Columna 20×20: 4 Ø12 + estribos Ø6 c/15', 'lin': [L(12, 4), ES(6, .74, .15)]}
    vig = {'b': .2, 'h': .3, 'nota': 'Viga 20×30: 3 Ø12 inferiores + 2 Ø10 superiores + estribos Ø6 c/15', 'lin': [L(12, 3), L(10, 2), ES(6, .94, .15)]}
    enc = {'b': .2, 'h': .2, 'nota': 'Encadenado 20×20: 4 Ø8 + estribos Ø6 c/20', 'lin': [L(8, 4), ES(6, .74, .2)]}
    ARM = {'4.a': {'b': 1, 'h': .4, 'nota': 'Base, por metro de ancho, h 40 cm: parrilla Ø10 c/15 en ambas direcciones', 'lin': [MA(10, .15), MA(10, .15)]},
           '4.b': col, '4.c': col, '4.d': vig, '4.e': vig, **{c: enc for c in ['4.f', '4.g', '4.h', '4.i', '4.j', '4.k']},
           '4.l': {'b': 1, 'h': .1, 'nota': 'Losa simple e=10 cm, por metro de ancho: Ø8 c/15 principal + Ø6 c/25 repartición', 'lin': [MA(8, .15), MA(6, .25)]},
           '4.m': {'b': 1, 'h': .2, 'nota': 'Losa de fundación e=20 cm, por metro de ancho: Ø10 c/15 en ambas direcciones', 'lin': [MA(10, .15), MA(10, .15)]},
           '4.n': {'b': 1, 'h': .12, 'nota': 'Losa cruzada e=12 cm, por metro de ancho: Ø8 c/15 en ambas direcciones', 'lin': [MA(8, .15), MA(8, .15)]},
           **{c: {'b': 1, 'h': h, 'nota': f'Losa alivianada e={round(h * 100)} cm, por metro de ancho: nervios c/45 con 2 Ø10 + capa de compresión Ø6 c/25', 'lin': [L(10, 4.44), MA(6, .25)]}
              for c, h in [('4.ag', .13), ('4.ah', .17), ('4.ai', .23), ('4.aj', .23)]},
           '4.ak': {'b': 1, 'h': .12, 'nota': 'Escalera, losa e=12 cm por metro de ancho: Ø10 c/15 principal + Ø6 c/20 repartición', 'lin': [MA(10, .15), MA(6, .2)]},
           '4.al': {'b': 1, 'h': .15, 'nota': 'Tabique o tanque e=15 cm, por metro de largo y 1 m de alto: Ø8 c/20 en ambas caras y direcciones', 'lin': [MA(8, .2), MA(8, .2), MA(8, .2), MA(8, .2)]},
           '4.am': {'b': .2, 'h': .2, 'nota': 'Dintel 20×20: 4 Ø10 + estribos Ø6 c/15', 'lin': [L(10, 4), ES(6, .74, .15)]}}
    def barras(arm):
        out = {}
        for l in arm['lin']:
            m = l['n'] if l['t'] == 'long' else l['largo'] / l['sep'] if l['t'] == 'est' else l['ancho'] / l['sep']
            out[l['d']] = out.get(l['d'], 0) + m * 1.05 / 12 * 1.03
        return out
    apus = []
    for a in cuad:
        mat, mo = [], []
        for n, u, c in a['lines']:
            if n in MO: mo.append({'cod': MO[n], 'cc': c})
            elif n == 'HIERRO TORSIONADO' and a['cod'] in ARM:
                A = ARM[a['cod']]['b'] * ARM[a['cod']]['h']
                for d, b in barras(ARM[a['cod']]).items(): mat.append({'cod': f'HB{d:02d}', 'cc': round(b / A, 3)})
            else: mat.append({'cod': codigo[ALIAS.get(n, n)], 'cc': c})
        ap = {'id': 'CI ' + a['cod'], 'desc': cap(a['desc']), 'u': a['u'].lower(), 'rubro': cap(a['rubro'][1]),
              'mat': mat, 'mo': mo, 'eq': [], 'origen': 'Cuadernillo de incidencias 2010'}
        if a['cod'] in ARM:
            arm = ARM[a['cod']]; ap['arm'] = arm; ap['kgCuad'] = next(c for n, u, c in a['lines'] if n == 'HIERRO TORSIONADO')
            apus.append(ap)
            A = arm['b'] * arm['h'] if a['u'].lower() == 'm3' else 1
            ml = {**ap, 'id': ap['id'] + ' ml', 'desc': ap['desc'] + ' – por ml', 'u': 'ml', 'mo': [{**l, 'cc': round(l['cc'] * A, 4)} for l in mo],
                  'mat': [({**l, 'cc': round(l['cc'] * A, 4)} if not l['cod'].startswith('HB') else None) for l in mat], 'arm': arm, 'kgCuad': ap['kgCuad'] * A}
            ml['mat'] = [l for l in ml['mat'] if l] + [{'cod': f'HB{d:02d}', 'cc': round(b, 3)} for d, b in barras(arm).items()]
            if a['u'].lower() == 'm3': apus.append(ml)
            continue
        apus.append(ap)
    # mano de obra por tarea (AyC lista 102): precio de la revista, aplicado
    tareas = []
    for ln in (D / 'mo_t.txt').read_text().splitlines():
        if not ln.strip(): continue
        n, rub, desc, p = ln.split('|')
        m = re.search(r'(?:\bx|/|\bel|\bpor)\s*(m3|m2|ml|m lineal|unidad|un)\b', desc, re.I)
        u = {'m lineal': 'ml', 'unidad': 'u', 'un': 'u'}.get(m.group(1).lower(), m.group(1).lower()) if m else 'u'
        tareas.append({'cod': f'AYC{int(n):03d}', 'rubro': cap(rub), 'desc': desc.strip(), 'u': u,
                       'pu': round(float(p.replace('.', '').replace(',', '.')), 2)})
    ref, rub = [], ''
    for ln in (D / 'ref_t.txt').read_text().splitlines():
        p = ln.split('|')
        if len(p) == 2: rub = cap(p[1]); continue
        if len(p) < 6: continue
        num = lambda x: float(x) if x.strip() else 0
        ref.append({'cod': p[0].rstrip('b'), 'rubro': rub, 'desc': p[1], 'u': p[2], 'mat': num(p[3]), 'mo': num(p[4]), 'total': num(p[5])})
    # jornales UOCRA y actualización de insumos existentes de la planilla 2021 (precio por unidad del insumo)
    jornales = {'XOE': 7828, 'XO': 6697, 'XMO': 6188, 'XA': 5696}
    existentes = {
        'P160100040': (763, 'S', 'ladrillo hueco 8x18x33'), 'P030200010': (16719 / 50, 'P', 'bolsa 50 kg'),
        'P030200011': (26185 / 30, 'P', 'bolsa 30 kg'), 'P020100020': (44000, 'E', ''), 'P020100030': (43609, 'P', ''),
        'P030100010': (9411 / 30, 'P', 'cal hidráulica'), 'P030100012': (14118 / 50, 'P', 'bolsa 50 kg'),
        'P04100010': (1700, 'E', 'según solera 70'), 'P04100011': (1900, 'E', 'según montante 70'),
        'P04100021': (5457 / 2.6, 'S', 'solera 70 de 2,60 m $5.457'), 'P04100022': (6089 / 2.6, 'S', 'montante 70 de 2,60 m $6.089'),
        'P04100014': (21214 / 2.88, 'S', 'placa 9,5 mm $21.214'), 'P04100019': (21769 / 2.88, 'S', 'placa 12,5 mm $21.769'),
        'P04100016': (2796, 'A', ''), 'P030400110': (22261 / 5, 'P', 'bolsa 5 kg'),
        'P070110020': (112500 / 20, 'P', 'látex interior 20 L'), 'P070110030': (112500 / 20, 'E', 'según látex interior'),
        'P070120040': (56000 / 4, 'S', 'lata 4 L'), 'P070118021': (32257 / 25, 'P', 'enduido 25 kg'),
        'P070118037': (6000, 'E', ''), 'P1CAÑO110': (8099 / 4, 'P', 'caño PVC 110 x 4 m'),
        'PELECAÑO01': (18389 / 25, 'P', 'rollo 25 m'),
    }
    # cotizaciones de proveedores cargadas por el estudio: precio unitario SIN IVA, ya aprobado
    # (u. neto del envase / contenido). Scopel Sergio, cotización 0001-00024751 del 14/12/2026
    COT = 'Scopel Sergio, cotización 0001-00024751 (14/12/2026)'
    for cod, tip, desc, u, pres, neto, marca, obs in [
        ('BRIMAX10', 'Ladrillos, bloques y viguetas', 'Ladrillo Brimax 60x20x10', 'u', 150, 553154.81, 'Brimax', 'Cód. proveedor BR2. Pallet de 150 u (18 m²). 8,33 u por m² de muro'),
        ('BRIMAX15', 'Ladrillos, bloques y viguetas', 'Ladrillo Brimax 60x20x15', 'u', 100, 567772.41, 'Brimax', 'Cód. proveedor BR3. Pallet de 100 u (12 m²). 8,33 u por m² de muro'),
        ('BRIMAX20', 'Ladrillos, bloques y viguetas', 'Ladrillo Brimax 60x20x20', 'u', 70, 532234.92, 'Brimax', 'Cód. proveedor BR4. Pallet de 70 u (8,4 m²). 8,33 u por m² de muro'),
        ('POROCOL25', 'Cementos, cales y yesos', 'Adhesivo Porocol gris para bloques, bolsa 25 kg', 'kg', 25, 12132.57, 'Mapei Porocol', 'Cód. proveedor MP38'),
    ]:
        insumos.append({'cod': cod, 'tipo': tip, 'desc': desc, 'pres': pres, 'u': u, 'pu': round(neto / pres, 2),
                        'fuente': COT, 'marca': marca, 'obs': obs, 'aprob': {'fecha': '2026-12-14', 'fuente': COT, 'como': 'cotización'}})
    # análisis del estudio aprobados por el usuario (14/12/2026): mampostería Brimax 60x20 con Porocol, por m²
    # oficial = base × 1,05 + 5 min; ayudante = 45 % de las horas base; hierro Ø6 1,5 m/m² en barras de 12 m
    for e, cons, xo, xa in [(10, 3.6, .71, .225), (15, 5.2, .77, .248), (20, 6.9, .87, .293)]:
        apus.append({'id': f'BRX {e}', 'desc': f'Mampostería de ladrillo Brimax 60x20x{e} con adhesivo Porocol y hierro Ø6 (1,5 m/m²)', 'u': 'm2', 'rubro': 'Mamposterias',
                     'mat': [{'cod': f'BRIMAX{e}', 'cc': 8.58}, {'cod': 'POROCOL25', 'cc': cons}, {'cod': 'HB06', 'cc': round(1.5 * 1.05 / 12 * 1.03, 3)}],
                     'mo': [{'cod': 'XO', 'cc': xo}, {'cod': 'XA', 'cc': xa}], 'eq': [], 'origen': 'Análisis del estudio (14/12/2026)'})
    # comparativa de proveedores "MODELO COMPARATIVA" (Poviña, req. .001 del 28/08/2026), en USD sin IVA:
    # se toma el precio más bajo de cada ítem y se pasa a pesos con el dólar BNA venta del 14/12/2026
    TC = 1655
    COT = 'Comparativa de proveedores req. .001 (28/08/2026), USD a TC BNA $1.655 (14/12/2026)'
    for cod, tip, desc, u, usd, marca, obs in [
        ('FOILROOF50', 'Cubiertas', 'Panel Foilroof techo trapezoidal negro con 50 mm de aislación', 'm2', round(5058 / 150, 4), 'Foilroof',
         'Proveedor 2: USD 101 el panel de 3 m y USD 152 el de 4,50 m (1 m útil) = USD 33,72/m² sin IVA. Flete aparte ($450.000 el pedido). Proveedor 1: USD 34,10/m² con flete incluido'),
        ('KITFIJPANEL', 'Cubiertas', 'Kit de fijación para panel: capuchón negro + autoperforante 14x5" + arandela de goma', 'u', 0.539, '',
         'Proveedor 1: USD 0,539 sin IVA. 4 u por m². Proveedor 2: USD 0,60'),
    ]:
        insumos.append({'cod': cod, 'tipo': tip, 'desc': desc, 'pres': 1, 'u': u, 'pu': round(usd * TC, 2),
                        'fuente': COT, 'marca': marca, 'obs': obs, 'usd': usd,
                        'aprob': {'fecha': '2026-12-14', 'fuente': COT, 'como': 'cotización'}})
    insumos.append({'cod': 'FLETEPANEL', 'tipo': 'Fletes', 'desc': 'Flete panel Foilroof Proveedor 2 – GLOBAL por pedido: agregar al ítem',
                    'pres': 1, 'u': 'gl', 'pu': 450000, 'fuente': COT, 'marca': '',
                    'obs': 'El precio del panel del Proveedor 2 NO incluye flete: $450.000 por pedido, sin IVA. En el APU de cubierta de panel '
                           'entra como global prorrateado: coeficiente = 1 / m² del pedido (150 m² en la comparativa)',
                    'aprob': {'fecha': '2026-12-14', 'fuente': COT, 'como': 'cotización'}})
    apus.append({'id': 'SSA CUB-PANEL', 'desc': 'Cubierta de panel sándwich Foilroof 50 mm s/ estructura metálica existente (+ flete global)', 'u': 'm2',
                 'rubro': 'Cubiertas', 'mat': [{'cod': 'FOILROOF50', 'cc': 1.05}, {'cod': 'KITFIJPANEL', 'cc': 4}, {'cod': 'FLETEPANEL', 'cc': round(1 / 150, 6)}],
                 'mo': [{'cod': 'AYC160', 'cc': 1}], 'eq': [], 'origen': 'Estudio SSA: comparativa de proveedores (14/12/2026)'})
    # instalación eléctrica, solo mano de obra: precios unitarios del estudio (18/12/2026)
    IE = [('Tablero seccional para 24 circuitos', 650000), ('Boca de luz (interior)', 45000), ('Toma corriente común 220 V', 45000),
          ('Toma de red/tel', 45000), ('Toma TV', 45000), ('Portero', 45000), ('Alimentación para bomba elevadora', 45000),
          ('Alimentación para bomba cloacal (380 V)', 60000), ('Automático de cisterna (subsuelo)', 45000), ('Alimentación para aire acondicionado', 45000)]
    for k, (d, pu) in enumerate(IE, 1):
        cod = f'IE{k:02d}'
        tareas.append({'cod': cod, 'rubro': 'Electricidad', 'desc': f'MO {d}', 'u': 'u', 'pu': pu, 'grupo': 'Estudio'})
        apus.append({'id': f'IE {k}', 'desc': f'{d} – solo mano de obra', 'u': 'u', 'rubro': 'Instalación eléctrica', 'mat': [], 'mo': [{'cod': cod, 'cc': 1}], 'eq': [],
                     'origen': 'Precios del estudio (18/12/2026)'})
    data = {
        'version': 10, 'fecha': FECHA, 'hierroKg': codigo['HIERRO TORSIONADO'],
        'fuentes': {k: {'nombre': v[0], 'url': v[1]} for k, v in FUENTES.items()},
        'insumos': insumos, 'apus': apus, 'tareas': tareas, 'ref': ref,
        'jornales': {k: {'pu': v, 'fuente': 'U', 'nota': 'valor hora sin cargas', 'fecha': FECHA} for k, v in jornales.items()},
        'existentes': {k: {'pu': round(v[0] / IVA, 2), 'fuente': v[1], 'nota': v[2], 'fecha': FECHA} for k, v in existentes.items()},
    }
    js = '// Generado por tools/build_catalogo.py. No editar a mano.\nwindow.CATALOGO = ' + json.dumps(data, ensure_ascii=False) + ';\n'
    (ROOT / 'app' / 'catalogo.js').write_text(js)
    cnt = {}
    for i in insumos:
        if 'prop' not in i: cnt['cotización'] = cnt.get('cotización', 0) + 1; continue
        cnt[i['prop']['fuente']] = cnt.get(i['prop']['fuente'], 0) + 1
    print(len(insumos), 'insumos', cnt, len(apus), 'APU', len(tareas), 'tareas', len(ref), 'ref')


main()
