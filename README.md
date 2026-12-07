# Presupuesto de Obra

Maqueta funcional de una app para armar presupuestos de obra en Tucumán: análisis de precios, cómputo y presupuesto, plan de trabajo con curva de inversión, compras anticipadas, pliego resumido para cotizar, contratos, órdenes de trabajo, hojas de medición y certificados.

Abrí `app/index.html` en el navegador. No necesita instalación ni servidor. Los cambios se guardan en el navegador (menú **Datos…** para exportar o importar un respaldo).

## Cómo se encadena

```
Insumos + jornales ─► Análisis de precios (coef. de consumo, GG, GF, beneficio, impuestos)
        │                      │
        │                      ▼
        │            Cómputo y presupuesto (P.U. material + P.U. mano de obra, incidencias, IVA)
        │                      │
        ▼                      ├─► Plan de trabajo (% por semana) ─► Curva de inversión (plan vs certificado)
Compras anticipadas ◄──────────┤
(cómputo × coef., por semana)  └─► Contratos por rubro ─► Órdenes de trabajo
                                          │
                                          ▼
                     Mediciones y certificados encadenados (por cantidades)
                     redeterminación · fondo de reparo · anticipo · control > 100 %
```

## Datos de ejemplo

`app/seed.js` se genera con `tools/build_seed.py` a partir de las planillas originales:

- **Analisis de Precios unitarios 11-2021.xlsx**: 108 análisis, insumos, jornales y los dos presupuestos de la hoja "Presupuesto OPC3 PB" (Reforma de baños y Mover cuarto de limpieza y AA). Los precios calculados coinciden con la planilla.
- **07_CONTRATISTA CERTIF N°07_201126.xlsx**: contrato de mano de obra de la Casa PRC (66 ítems, 12 rubros) y los certificados 00 a 07, convertidos a mediciones por cantidad. Los subtotales 00 a 06 coinciden con la planilla.
- **Pliego de especificaciones AER Malbrán**: textos base por rubro para el pliego resumido.
- **Revista AyC nov-2026**: valor del m² de construcción en Tucumán como índice de referencia para redeterminación.

```
pdftotext -layout "PLIEGO DE ESPECIFICACIONES AER Malbranl.pdf" pliego.txt
python3 tools/build_seed.py "Analisis de Precios unitarios 11-2021.xlsx" "07_CONTRATISTA CERTIF N°07_201126.xlsx" pliego.txt app/seed.js
```
