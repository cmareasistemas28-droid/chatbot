# Informe técnico del chatbot de WhatsApp de Ciber Max

Fecha de corte: **4 de diciembre de 2026**. Documento **N.º 002-2026**, versión **1.0**.

## Entregables

- [Word editable](Informe_Tecnico_Chatbot_CiberMax.docx).
- [PDF para presentación](Informe_Tecnico_Chatbot_CiberMax.pdf).
- [Texto completo en Markdown](Informe_Tecnico_Chatbot_CiberMax.md).
- [Diagramas](diagramas/): arquitectura, flujo conversacional, secuencia WhatsApp y modelo de datos, en SVG y PNG; los `.mmd` permiten editarlos en Mermaid.
- [Evidencias](evidencias/): resultados de pruebas, inventario con huellas, fuentes, historial Git y comprobación de paginación.

## Formato y paginación

El informe principal contiene exactamente **15 páginas**, incluida portada, índice y referencias,
verificadas mediante Word y lectura del PDF. A4, márgenes de 2,54 cm, Arial 11 en el cuerpo,
títulos de 16, subtítulos de 12 e interlineado 1,15. Las tablas y notas emplean tamaño reducido
para mantener legibilidad y distribución. Índice de páginas controlado, editable y verificado.

La portada conserva **Responsable del desarrollo: [Completar]**, según el requerimiento.
No se encontró un logo ni una paleta oficial en el repositorio; el diseño no inventa un logotipo.

Los párrafos, tablas, encabezado y pie son objetos nativos de Word. Los cuatro diagramas están
insertados como figuras; para modificar sus nodos se editan los `.mmd`, se exportan y se reemplazan
las figuras. Los SVG se entregan también para edición vectorial. Modificar Word puede cambiar
su paginación; después de editar, actualizar campos y volver a exportar/verificar el PDF.

## Evidencia y alcance

La suite local ejecutada, sin permiso de red, finalizó con **163 aprobadas, 0 fallidas y 5 omitidas**.
Las cinco integraciones opt-in de Laravel no se ejecutaron en esta auditoría. No se levantó Docker,
no se enviaron mensajes reales, no se consultaron secretos ni se modificó la base de producción.

Las afirmaciones se sustentan en el código local y sus migraciones. Los pedidos reales, pagos
bancarios, emisión fiscal y transferencia automática a asesores no se presentan como integrados.
El mensaje de recepción del pago afirma verificación, aunque el estado interno sigue pendiente:
se documenta esa inconsistencia como riesgo, sin alterar el código durante este trabajo.

Los incidentes históricos aportados por el usuario se resumen sin identificadores privados;
no se confunden con resultados actuales de disponibilidad o entrega de mensajes.

## Reproducción de pruebas

Desde la raíz del repositorio, con Deno y las dependencias ya disponibles:

```powershell
deno test --allow-env supabase/functions/_shared
```

Este comando no activa las integraciones de red. La ejecución y su resultado están en
`evidencias/pruebas-deno.txt` y `evidencias/resumen-auditoria.json`.

## Conversión y revisión

El DOCX se exportó a PDF con Microsoft Word 16.0. Las 15 páginas se renderizaron con Poppler
y se inspeccionaron visualmente. El resultado de verificación final indica las dimensiones,
capítulos por página, vínculos oficiales, metadatos y consistencia con el inventario de código.
La paginación no depende de que el lector regenere un índice automático al abrirlo.

## Archivos de evidencia

- `inventario-codigo.json`: rutas relativas, líneas y SHA-256 de 59 archivos.
- `fuentes-repositorio.json` y `trazabilidad-fuentes.md`: correspondencia C01–C26.
- `pruebas-deno.txt`: salida de la suite, incluidos errores negativos esperados.
- `historial-git.txt`: único commit observado; `estado-git-inicial.txt`: cambios preexistentes.
- `versiones-herramientas.txt`: versiones observadas y declaradas, diferenciadas.
- `incidentes-reportados.md`: antecedentes de Meta 403 y Supabase 502 sanitizados.
- `paginacion-word.json` y `verificacion-final.json`: validación del documento entregado.

Solo se generó documentación dentro de `docs/informe-chatbot/`. No se realizaron despliegues,
actualizaciones de dependencias, commits, push ni cambios funcionales al chatbot.
