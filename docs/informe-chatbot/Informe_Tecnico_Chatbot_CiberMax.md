# CIBER MAX

Área de Sistemas

## INFORME TÉCNICO N.º 002-2026

DESARROLLO E IMPLEMENTACIÓN DE UN CHATBOT DE WHATSAPP PARA LA ATENCIÓN COMERCIAL DE CIBER MAX

Responsable del desarrollo: [Completar]

Fecha: 4 de diciembre de 2026. Versión: 1.0.

<!-- Página 1 -->

---

<!-- Página 2 -->

## Índice general

1. Resumen ejecutivo — página 3
2. Introducción — página 3
3. Planteamiento del problema — página 4
4. Justificación — página 4
5. Objetivo general y específicos — página 4
6. Alcance y requerimientos — página 5
7. Stack tecnológico — página 6
8. Arquitectura del sistema — página 7
9. Estructura del proyecto — página 8
10. Funcionamiento del chatbot — página 9
11. Integración con Meta WhatsApp Cloud API — página 10
12. Integración con la API REST — página 11
13. Persistencia de datos — página 11
14. Seguridad del chatbot — página 12
15. Manejo de errores — página 12
16. Pruebas del chatbot — página 13
17. Despliegue del chatbot — página 14
18. Resultados obtenidos — página 14
19. Conclusiones — página 15
20. Recomendaciones — página 15
21. Referencias — página 15

Figuras: arquitectura (7), flujo (9), secuencia (10), modelo de datos (11).

Tablas: requerimientos (5), tecnologías (6), endpoints (11), riesgos (12), pruebas (13), implementación (14).

---

<!-- Página 3 -->

## 1. Resumen ejecutivo

Ciber Max dispone de un chatbot de WhatsApp desarrollado en TypeScript para automatizar la consulta comercial y orientar solicitudes de compra. El repositorio contiene recepción de eventos de Meta, menús interactivos, navegación por catálogo, búsqueda por nombre, detalle de productos y memoria conversacional. La solución consulta una API REST externa y utiliza PostgreSQL mediante Supabase para conservar contexto y eventos.

La revisión identifica una base funcional comprobable: 163 pruebas locales aprobadas y 5 integraciones externas omitidas en esta auditoría. Se verificaron 59 archivos de código, configuración y migraciones, incluidos 29 módulos de prueba. Estos resultados respaldan el comportamiento probado con dependencias controladas; no certifican la disponibilidad del servicio publicado ni la entrega efectiva de mensajes a clientes.

La atención de pedidos, el cierre comercial y la asesoría requieren distinguir implementación de integración real. Los pedidos se consultan con datos de ejemplo por defecto. El pago se registra para revisión manual; no existe comprobación bancaria, creación de pedidos en Laravel ni emisión de boletas o facturas. El rastreo resume el contexto local y presenta preparación y entrega pendientes de confirmación.

Se recomienda consolidar el piloto antes de ampliar su uso: proteger la ruta de pruebas sin firma, alinear el mensaje de pago con la aprobación administrativa y completar pedidos, comprobantes y recuperación de eventos fallidos. Los beneficios esperados son uniformidad de respuestas, acceso al catálogo y continuidad de la conversación; no se dispone de mediciones empresariales para cuantificarlos.

## 2. Introducción

WhatsApp constituye el canal de interacción seleccionado para que el cliente consulte información comercial sin recorrer previamente la tienda web. El chatbot vincula este intercambio con los datos del ecommerce y mantiene el punto de navegación entre mensajes. Su reconocimiento de intenciones utiliza reglas, normalización y similitud de palabras; no se evidenció uso de inteligencia artificial generativa en el flujo operativo.

El informe describe el árbol de trabajo local al 4 de diciembre de 2026. Combina inspección del código, configuración declarada, migraciones, historial Git y pruebas sin acceso de red. Los incidentes aportados en la conversación se clasifican como antecedentes, y no como comprobaciones actuales del entorno de producción.

Fuentes: [C01], [C07]–[C18]. Evidencias: inventario-codigo.json, resumen-auditoria.json y pruebas-deno.txt.


---

<!-- Página 4 -->

## 3. Planteamiento del problema

Las solicitudes documentadas durante el desarrollo plantean la necesidad de responder saludos, consultar productos con lenguaje informal, recorrer categorías y orientar compras desde WhatsApp. También solicitan continuidad del contexto, acceso a pedidos y atención de un asesor. Son necesidades funcionales del proyecto; el repositorio no aporta un estudio de volumen de consultas, tiempos de atención, ventas perdidas o satisfacción de clientes.

El reto técnico consiste en traducir mensajes libres y selecciones numéricas a acciones del catálogo sin confundir estados. Un mismo “1” puede abrir categorías, seleccionar un producto o elegir un método de entrega. La solución debe además separar recepción del evento, consulta a sistemas externos y aceptación del envío por Meta, pues cada etapa puede fallar independientemente.

## 4. Justificación

Tecnológica. TypeScript permite expresar contratos para productos, categorías y conversaciones; Deno y Edge Functions alojan la función HTTP. La separación de adaptadores de API, contexto, reglas y presentación facilita comprobar cambios sin enviar mensajes reales.

Comercial. La consulta del catálogo y la exposición de nombre, precio y stock pueden facilitar la identificación de artículos y la orientación de compra. El nombre original se conserva y los resultados se limitan a cuatro por página para ofrecer una selección manejable. El efecto sobre ventas o conversión permanece sin medir.

Operativa. La persistencia del estado evita depender exclusivamente de la memoria del proceso. La cola de eventos incorpora identificadores únicos para controlar duplicados. Su operación requiere supervisión y recuperación de fallos; la existencia de estas estructuras no equivale a un servicio con disponibilidad garantizada.

## 5. Objetivo general

Desarrollar e integrar un chatbot de WhatsApp para la atención comercial de Ciber Max, con consulta del catálogo electrónico, navegación contextual y registro de solicitudes, bajo una arquitectura verificable y mantenible.

### 5.1. Objetivos específicos

- Recibir eventos de Meta y validar su firma antes de procesar mensajes de WhatsApp.
- Reconocer saludos, comandos e intenciones comerciales mediante reglas y normalización.
- Consultar categorías y productos de la API REST, preservando identificadores y nombres originales.
- Gestionar selección, detalle y paginación de cuatro productos con contexto persistente.
- Registrar datos de entrega, documento y preferencia de comprobante sin atribuir una verificación bancaria inexistente.
- Comprobar el comportamiento mediante pruebas locales y documentar las integraciones pendientes.

Fuentes: [C02], [C03], [C07]–[C15], [C21], [C22]. Necesidades de negocio: solicitud de alcance del proyecto.


---

<!-- Página 5 -->

## 6. Alcance del proyecto

El alcance actual comprende atención por mensajes de texto, respuestas a botones y listas, recepción del identificador de una imagen y registro de solicitudes comerciales. El catálogo se obtiene de Laravel; los pedidos y la aprobación financiera no cuentan con una integración equivalente.

### 6.1. Requerimientos funcionales

**Tabla 1. Requerimientos y estado verificado**

| Código | Funcionalidad | Descripción y límite | Estado |
| --- | --- | --- | --- |
| RF-01 | Mensajes | POST de Meta, texto, respuestas e imagen; firma y cola. | Implementado |
| RF-02 | Saludos y menú | Normaliza signos y mayúsculas; tres opciones principales. | Implementado |
| RF-03 | Categorías | GET del árbol; nombres e IDs de categorías principales. | Implementado |
| RF-04 | Clases y subclases | Recorre hijos; regresa de nivel y gestiona hojas vacías. | Implementado |
| RF-05 | Búsqueda | Compara solo nombre; prefijos, orden libre y errores leves. | Implementado |
| RF-06 | Ficha de producto | Detalle por ID; precio, stock y atributos disponibles. | Implementado |
| RF-07 | Paginación | Hasta cuatro productos; M conserva selección y orden. | Implementado |
| RF-08 | Contexto | Estado JSONB en PostgreSQL, con respaldo en memoria. | Implementado |
| RF-09 | Asesor | Registra motivo; no transfiere ni notifica a un agente. | Parcial |
| RF-10 | Pedidos | Código/DNI, detalle y pendientes con proveedor de ejemplo. | Parcial |
| RF-11 | Compra y entrega | Recojo/delivery, total y captura/documento; sin crear orden. | Parcial |
| RF-12 | Pago y comprobante | Preferencia boleta/factura; aprobación manual y emisión ausente. | Parcial |
| RF-13 | Rastreo | Resumen de la compra local; sin estados logísticos reales. | Parcial |

### 6.2. Requerimientos no funcionales

Seguridad: HMAC y secretos de servidor; quedan riesgos en la ruta local sin firma y en el tratamiento de datos. Disponibilidad: depende de Meta, Supabase y Laravel; sin SLA verificado. Rendimiento: caché de 30 s y páginas de API de 100 registros; sin prueba de carga. Escalabilidad: procesamiento en segundo plano y persistencia, sin garantía de orden entre solicitudes distintas. Mantenibilidad: módulos e interfaces con inyección de dependencias y pruebas; sin automatización CI evidenciada.

Fuentes: [C01]–[C22]. “Implementado” se refiere al código y las pruebas locales, no a una certificación de producción.


---

<!-- Página 6 -->

## 7. Stack tecnológico

Las versiones se distinguen entre configuración del repositorio y herramientas observadas al ejecutar las pruebas. No se presume que la versión local sea idéntica a la del servicio publicado.

**Tabla 2. Tecnologías y aplicación en el proyecto**

| Tecnología | Finalidad y aplicación comprobada | Versión o verificación |
| --- | --- | --- |
| TypeScript | Contratos, servicios, reglas e interfaces en archivos .ts. | 6.0.3 en el Deno local ejecutado. |
| Deno | Deno.serve, fetch, Web Crypto y Deno.test. | 2.9.6 local; configuración edge: mayor 2. |
| Supabase Edge Functions | Alojamiento del webhook y tareas con waitUntil. | functions-js 2.118.0 en deno.lock. |
| Supabase CLI | Servir y desplegar la función; administrar entorno. | 2.122.0 fijada en package-lock.json. |
| PostgreSQL | Contexto JSONB y cola durable de eventos mediante REST. | Mayor 17 declarada; servidor real no consultado. |
| Meta WhatsApp Cloud API | Webhooks y POST de mensajes con token Bearer. | META_GRAPH_VERSION configurable; ejemplo v23.0. |
| API REST ecommerce | Categorías y productos; adaptación de data a contratos. | Laravel externo; versión no verificable aquí. |
| JSON y HTTPS | Intercambio de eventos, catálogo y persistencia REST. | API fetch nativa; sin versión JSON adicional. |
| Docker Desktop | Soporte del entorno local de Supabase. | No se inició; versión y motor no verificados. |
| Git y GitHub | Control de fuentes y remote origin configurado. | Un commit visible; remoto no auditado. |
| Pruebas HTTP | curl en documentación; Request/Response y fetch en pruebas. | Ejecución actual: Deno, con red deshabilitada. |

### Dependencias y límites de interpretación

El import map de la función declara @supabase/functions-js y @supabase/server. La suite importa @std/assert 1.0.19 según el lock. La presencia de openai en deno.lock no acredita uso de un modelo generativo: los módulos operativos revisados implementan búsqueda y detección mediante reglas, sin llamadas a ese servicio.

No se encontraron logo ni una paleta corporativa verificables entre los archivos del proyecto. El informe adopta Arial y una composición sobria en azul y verde petróleo como decisión editorial, sin presentarlos como identidad oficial de Ciber Max.

Fuentes: [C23]–[C26], deno.json e import map de la función. Evidencia: versiones-herramientas.txt e historial-git.txt.


---

<!-- Página 7 -->

## 8. Arquitectura del sistema

La solución se organiza alrededor de una función HTTP y servicios internos desacoplados. Meta entrega eventos al webhook; el adaptador valida la firma, identifica mensajes compatibles y los encola. El motor utiliza el contexto para decidir la respuesta y la presentación transforma sus acciones en componentes nativos de WhatsApp.

![Figura 1. Arquitectura real y límites entre canal, motor y datos.](diagramas/arquitectura.svg)

*Figura 1. Arquitectura real y límites entre canal, motor y datos.*

### Entrada, procesamiento y salida

El GET resuelve el desafío de Meta. El POST firmado pasa a handleWhatsAppPost; la inserción por message_id evita volver a encolar duplicados. processWhatsAppEvent reclama el evento y ejecuta ChatbotService.respond mediante waitUntil. El contexto se guarda antes del envío. WhatsAppCloudClient entrega texto o contenido interactivo a Graph API y la cola pasa a sent o failed según el resultado de esa llamada.

### Integración y separación de responsabilidades

EcommerceApi construye las rutas desde la URL base y transforma los datos del catálogo. ContextStore encapsula lectura y escritura de estado; WhatsAppEventStore encapsula la cola. CatalogNlu procesa navegación y búsqueda; payment-flow y order-flow mantienen sus propios estados. Estas fronteras permiten sustituir fetch y los almacenes en pruebas sin alterar el contrato del servicio.

La base de datos se utiliza mediante la Data API de Supabase, no con conexiones SQL abiertas desde cada mensaje. La memoria local es un respaldo del contexto, no un sustituto durable. Los servicios de pedidos reales, pagos bancarios y emisión fiscal permanecen fuera de la integración implementada.

Fuentes: [C01], [C03]–[C08], [C13]–[C19]. Figura derivada del código; no representa infraestructura adicional.


---

<!-- Página 8 -->

## 9. Estructura del proyecto

```text
supabase/
  functions/
    chatbot-webhook/index.ts      Entrada HTTP
    _shared/
      api/                       Catálogo y fuente de pedidos
      conversation/              Estados y contexto
      nlu/                       Reglas y búsqueda por nombre
      whatsapp/                  Firma, cola, menús y envío
      types.ts                   Contratos compartidos
      supabase-env.ts            Clave de servidor
      performance-log.ts         Tiempos opcionales
  migrations/                    Dos tablas con RLS
  config.toml                    Configuración local y función
docs/                            Documentación y este informe
deno.json, deno.lock              Imports y resolución
package.json, package-lock.json   Herramientas Node / Supabase
```

### Servicios y contratos principales

- EcommerceApi: getCategories, getCategory, getProducts, getProductsByCategory y getProduct. Normaliza respuestas, pagina y clasifica errores externos.
- ChatbotService: orquesta el contexto, menús y flujos; CatalogNlu administra referencias, búsquedas, detalle y consultas de precio/stock.
- ContextStore y WhatsAppEventStore: interfaces con implementaciones para memoria y Supabase. Product, Category y ConversationContext definen la información intercambiada.
- WhatsAppCloudClient y WhatsAppSender: separan composición de respuestas y transporte. createInteractiveMenu conserva los comandos mediante IDs propios.
- handlePaymentFlow y handleOrderFlow: funciones que actualizan la etapa comercial o de soporte y devuelven intención y respuesta.

### Patrones sustentados en el código

Se observan adaptadores para REST y mensajería, repositorios de estado y eventos, e inyección de dependencias mediante constructores y parámetros. El flujo conversacional es una máquina de estados explícita implementada con condiciones, sin biblioteca de estados. La caché agrega solicitudes simultáneas por recurso. No se evidencia una arquitectura de microservicios desplegados por cada módulo.

### Historial y trazabilidad

Git registra el commit f0a67b7 del 12/11/2026, “chatbot inicio”. El árbol de trabajo incorpora cambios y módulos sin seguimiento que contienen parte importante del desarrollo actual. Por ello, el informe se sustenta también en un inventario con huellas SHA-256. El remoto origin apunta a GitHub; no se revisaron issues, ramas remotas ni una canalización CI.

Fuentes: [C03]–[C20]. Evidencias: inventario-codigo.json, fuentes-repositorio.json, historial-git.txt y estado-git-inicial.txt.


---

<!-- Página 9 -->

## 10. Funcionamiento del chatbot

El estado da significado a los números. Desde el menú principal, 1 abre el catálogo, 2 inicia la consulta de pedidos y 3 registra una solicitud de asesor. Durante el catálogo se conserva el orden de las opciones y su ID. El diagrama resume el recorrido; las ramas de pedidos y asesoría tienen alcance parcial.

![Figura 2. Flujo conversacional y etapas comerciales implementadas.](diagramas/flujo-conversacional.svg)

*Figura 2. Flujo conversacional y etapas comerciales implementadas.*

### Intenciones, búsqueda y navegación

GREETING presenta el menú; LIST_CATEGORIES y LIST_SUBCATEGORIES muestran categorías, clases y subclases. LIST_CLASSES y LIST_SUBCLASSES permiten referencias a niveles. SEARCH_CATEGORY y SEARCH_PRODUCT activan consultas por texto; LIST_PRODUCTS, PRODUCT_DETAIL y SHOW_MORE gestionan listados y selección. CHECK_PRICE y CHECK_STOCK consultan el detalle actualizado. Las intenciones de precio extremo están declaradas, pero la búsqueda prioriza similitud por nombre, no ordenamiento por precio.

La búsqueda normaliza mayúsculas, acentos y espacios, admite palabras desordenadas, prefijos y errores acotados, y conserva números de modelos sin aproximarlos. Compara únicamente Product.name. Los sinónimos y palabras de control ayudan a interpretar la consulta, pero marcas, SKU, descripción y categorías no identifican coincidencias de productos.

Cada página muestra hasta cuatro productos y M avanza sobre los resultados guardados. Un número abre un detalle por ID; 0 permite regresar según el nivel y N abre el menú. Una subclase vacía vuelve a ofrecer sus alternativas. La recepción de imagen registra su identificador; no descarga ni interpreta la captura. Los estados comerciales guardan entrega y comprobante sin crear una orden en el ecommerce.

Fuentes: [C07]–[C12], [C15]–[C18]. Figura: las conexiones de retorno se simplifican; el detalle numérico está en los servicios.


---

<!-- Página 10 -->

## 11. Integración con Meta WhatsApp Cloud API

Meta requiere una aplicación con WhatsApp, una URL de callback y un verify token coincidente. La función compara hub.mode, hub.verify_token y hub.challenge en GET. Para POST de Meta exige META_APP_SECRET y valida X-Hub-Signature-256 mediante HMAC-SHA256 sobre el cuerpo original, antes de encolar mensajes.

![Figura 3. Recepción durable y respuesta; HTTP 200 no acredita entrega al cliente.](diagramas/secuencia-whatsapp.svg)

*Figura 3. Recepción durable y respuesta; HTTP 200 no acredita entrega al cliente.*

### Mensajes, credenciales y presentación

extractIncomingTextMessages admite texto, imágenes con identificador y respuestas button_reply/list_reply. Los IDs cibermax:menu preservan comandos; los títulos visibles no deciden la operación. Los estados de entrega de Meta se ignoran en este extractor. Los menús usan hasta tres botones o listas nativas; la apariencia final depende del cliente de WhatsApp.

WhatsAppCloudClient publica en /{versión}/{phone_number_id}/messages con Authorization: Bearer y messaging_product=whatsapp. WHATSAPP_PHONE_NUMBER_ID es el ID del emisor; WHATSAPP_ACCESS_TOKEN requiere acceso al activo y permiso whatsapp_business_messaging. Los valores reales se omiten. Un resultado aceptado marca sent en la cola, sin verificar lectura o entrega final.

### Estado real y antecedentes

Las pruebas locales validan firma, extracción, deduplicación y construcción de mensajes con sustitutos de red. Los registros aportados del 02/12/2026 muestran HTTP 403 y código 131005 al enviar: acceso o permisos rechazados por Meta. No se revalidó ese permiso ni se enviaron mensajes reales en esta auditoría. Su resolución actual permanece no verificada.

Fuentes: [C01]–[C06], [C24]. Antecedentes sanitizados: evidencias/incidentes-reportados.md. Documentación oficial: R1 y R2, página 15.


---

<!-- Página 11 -->

## 12. Integración con la API REST

EcommerceApi elimina barras finales de ECOMMERCE_API_BASE_URL y agrega recursos en español. Usa GET y Accept: application/json. Lee data, valida ID/nombre y recorre hijos, con compatibilidad para subcategorias. Filtra registros inactivos y continúa la paginación conservando los filtros; no consulta /products.

**Tabla 3. Endpoints efectivamente utilizados**

| HTTP | Recurso relativo | Finalidad | Responsable |
| --- | --- | --- | --- |
| GET | categorias?arbol=1&por_pagina=100 | Árbol del catálogo | getCategories |
| GET | categorias/{id} | Completar hijos faltantes | getCategory |
| GET | productos?por_pagina=100 | Búsqueda en catálogo completo | getProducts |
| GET | productos?id_categoria={id}<br>&por_pagina=100 | Productos de una hoja | getProductsByCategory |
| GET | productos/{id} | Detalle, precio y stock actual | getProduct |

La caché pública dura 30 segundos, conserva hasta 32 claves por almacén y agrupa solicitudes simultáneas. El detalle por ID no usa esa caché. El timeout predeterminado es 60 segundos por fetchData; no se encontró una política de reintentos automáticos de Laravel. Los endpoints de pedidos reales y creación de compras no están implementados.

## 13. Persistencia de datos

![Figura 4. Modelo simplificado; la correlación por conversación no tiene clave foránea SQL.](diagramas/modelo-datos.svg)

*Figura 4. Modelo simplificado; la correlación por conversación no tiene clave foránea SQL.*

conversation_context guarda conversation_id como PK, state JSONB, updated_at y expires_at. El servicio escribe vencimiento a 24 horas, pero no filtra filas vencidas ni realiza limpieza automática. Ante errores recurre a memoria del proceso. whatsapp_webhook_events conserva message_id único, remitente, texto, payload, estado, intentos y fechas; incorpora un índice por status/received_at y reclama pending mediante PATCH condicionado.

Las dos migraciones habilitan RLS, sin políticas adicionales declaradas. No hay tabla de pedidos, pagos bancarios ni comprobantes emitidos. La cola conserva el evento entrante y su resultado operativo, no un historial completo de cada respuesta saliente. La aplicación de migraciones y permisos en producción no se verificó mediante consultas a la base real.

Fuentes: [C04], [C13], [C14], [C19], [C21], [C22]. Modelo reducido: atributos adicionales constan en las migraciones originales.


---

<!-- Página 12 -->

## 14. Seguridad del chatbot

Implementado: firma HMAC para la rama de eventos Meta, verify token para el desafío GET, credenciales mediante variables de entorno y acceso REST con clave de servidor. .gitignore excluye archivos de entorno; .env.example contiene parámetros de ejemplo. Las migraciones habilitan RLS. Las pruebas cubren firmas inválidas y duplicados, pero no constituyen una auditoría de penetración ni acreditan políticas cloud aplicadas.

La rama de POST local acepta mensaje y conversationId sin firma cuando el cuerpo no se clasifica como evento Meta. Con verify_jwt=false, debe restringirse antes de exponerla a clientes. La información de documentos, dirección, texto y payload exige controles de acceso y retención. La expiración declarada no tiene limpieza efectiva, y los errores operativos pueden incluir identificadores o detalles del proveedor.

## 15. Manejo de errores

El webhook devuelve 400 ante JSON o datos locales inválidos, 401 ante firma incorrecta y 500 ante configuración o cola fallida. WhatsAppCloudClient propaga respuestas no exitosas, incluidos 400/401/403/500; el trabajador marca failed. EcommerceApi distingue http, timeout, network e invalid_response, y el servicio devuelve una respuesta amigable. UNKNOWN solicita otra consulta; un catálogo vacío se diferencia de una respuesta inválida.

**Tabla 4. Riesgos observados y recomendaciones**

| Riesgo | Nivel | Evidencia / estado actual | Acción propuesta |
| --- | --- | --- | --- |
| Ruta local sin firma | Alto | POST de prueba accesible con JWT desactivado. | Separar o deshabilitar esa ruta en producción. |
| Texto de pago aprobado | Alto | La recepción dice verificado aunque status sigue pending_verification. | Alinear el mensaje con aprobación real del asesor. |
| Retención y datos | Alto | DNI/RUC, payload y dirección; sin purga por expires_at. | Definir mínimos, acceso, redacción y eliminación. |
| Recuperación de cola | Medio | failed/processing sin reintento o reaper evidenciado. | Trabajador de recuperación, límites y alertas. |
| Concurrencia y contexto | Medio | Orden solo dentro de un mismo lote; fallback no durable. | Serialización por conversación y monitoreo de persistencia. |
| Acceso Meta / externos | Alto | Antecedente 131005; disponibilidad y credenciales actuales no verificadas. | Validar activos y permisos; probar en entorno controlado. |

Estas acciones son recomendaciones: no se modificaron código, permisos, secretos, bases ni despliegues para generar el informe. timeOperation permite medir etapas sin texto ni teléfonos cuando CHATBOT_TIMING_LOGS=true, pero no existe evidencia de su activación actual en producción.

Fuentes: [C01]–[C05], [C14], [C15], [C19]–[C24]. RLS y tokens: referencias oficiales R2 y R6.


---

<!-- Página 13 -->

## 16. Pruebas del chatbot

Se ejecutó la suite existente con deno test --allow-env supabase/functions/_shared, sin permiso de red. Resultado: 163 aprobadas, 0 fallidas y 5 omitidas. Los 29 módulos de prueba incluyen contratos API, reglas, conversación, presentación, firma, cola y persistencia con sustitutos controlados. No se levantó Docker ni se escribió en servicios de producción.

**Tabla 5. Matriz de escenarios ejecutados**

| Código | Escenario | Entrada | Esperado | Obtenido | Estado |
| --- | --- | --- | --- | --- | --- |
| PT-01 | Saludo | ¡HOLA! | Menú con tres opciones. | Aserciones de menú aprobadas. | Conforme |
| PT-02 | Categorías | Hola → 1 | Nombres e IDs; solo categorías. | Ruta y contexto comprobados. | Conforme |
| PT-03 | Jerarquía | 1 → clase → hoja | Respetar niveles y número. | Navegación y hoja vacía aprobadas. | Conforme |
| PT-04 | Búsqueda | tienes ssd / errores | Relevancia solo por nombre. | Casos de términos/modelos aprobados. | Conforme |
| PT-05 | Paginación | M / número | Cuatro por página y detalle. | Orden y selección aprobados. | Conforme |
| PT-06 | Inválido | 99 / vacío | Orientar sin perder el estado. | Casos de inválidos aprobados. | Conforme |
| PT-07 | Fallo externo | fetch falla / 503 | Mensaje amigable y diagnóstico. | Errores inyectados gestionados. | Conforme |
| PT-08 | Evento Meta | POST firmado / duplicado | Validar y procesar una vez. | Firma y deduplicación aprobadas. | Conforme |
| PT-09 | Pago y entrega | Captura + DNI/RUC | Guardar datos y opciones válidas. | Recojo, delivery y comprobante aprobados. | Conforme |
| PT-10 | API real | Integración Laravel | Catálogo real por GET. | 5 pruebas opt-in omitidas. | No ejecutada |

### Evidencia de consola y alcance

```text
deno test --allow-env supabase/functions/_shared
...
ok | 163 passed | 0 failed | 5 ignored (4s)
```

La matriz resume familias de aserciones, no diez envíos manuales al chatbot publicado. Los datos de catálogo y documentos utilizados por la suite son fixtures de prueba, no información de clientes. Las cinco integraciones de laravel.integration.test.ts requieren activación explícita y no se ejecutaron en esta revisión.

El log íntegro, la versión de Deno y las huellas del código se entregan como archivos complementarios. No se declara cobertura porcentual, rendimiento de producción ni éxito de mensajes reales. Los errores esperados que aparecen dentro del log corresponden a escenarios negativos controlados, y no a fallos de la suite.

Evidencia: pruebas-deno.txt y resumen-auditoria.json. Archivos: chatbot-service.test.ts, catalog-search.test.ts, meta-webhook.test.ts y demás módulos del inventario.


---

<!-- Página 14 -->

## 17. Despliegue del chatbot

El entorno local declara API 55431, base 55432, Studio 55433, correo de prueba 55434 y analytics 55437. Supabase local utiliza Docker; no se inició ni se restableció la base durante la revisión. Antes de servir, se requiere un archivo local de entorno con los valores válidos y las migraciones aplicadas en un entorno autorizado.

```text
npx supabase start
npx supabase functions serve chatbot-webhook \
  --env-file supabase/functions/.env.local --no-verify-jwt

# Referencia de publicación; NO ejecutada en la auditoría
npx supabase functions deploy chatbot-webhook --no-verify-jwt
```

Variables requeridas: META_VERIFY_TOKEN, META_APP_SECRET, WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID, META_GRAPH_VERSION, ECOMMERCE_API_BASE_URL y las credenciales de servidor de Supabase. Son opcionales la plantilla de URL del producto, ORDER_LOOKUP_MODE y los tiempos por etapa. No se leen ni reproducen valores reales en este informe.

En Meta se configura el callback de la función, el mismo verify token y la suscripción a mensajes. Desactivar la verificación JWT de Supabase permite recibir el webhook externo; la firma de Meta debe seguir activa. La ruta local sin firma requiere corrección previa. El 02/12 se aportó un 502 de api.supabase.com durante deploy: fue un incidente del plano de administración y no demuestra un defecto de compilación. Su estado actual no se revalidó.

## 18. Resultados obtenidos

**Tabla 6. Balance de implementación**

| Estado | Resultado sustentado | Límite |
| --- | --- | --- |
| Implementado | Catálogo, reglas, menús, contexto, cola y pruebas locales. | 163 pruebas con dependencias controladas. |
| Parcialmente implementado | Pedidos demo, asesoría registrada, solicitud de compra y rastreo local. | Sin integración transaccional completa. |
| Pendiente | Pedidos reales, validación bancaria, emisión fiscal, recuperación de cola. | Requiere servicios y trabajo adicional. |
| No verificado | Entrega actual por Meta, permisos cloud, SLA, carga y migraciones publicadas. | Sin envíos ni consultas productivas en esta auditoría. |

El desarrollo automatiza recorridos de consulta y estandariza información del catálogo. Su impacto comercial esperado debe medirse en un piloto con indicadores definidos y datos autorizados; no se atribuyen ahorros, porcentajes de avance, ventas adicionales ni tiempos garantizados.

Fuentes: [C01], [C07], [C13]–[C24]. Comandos: documentación del repositorio. Antecedentes: incidentes-reportados.md; publicación no ejecutada.


---

<!-- Página 15 -->

## 19. Conclusiones

- El repositorio implementa un chatbot modular en TypeScript/Deno que vincula WhatsApp con catálogo y contexto persistente; su base local cuenta con 163 pruebas aprobadas.
- La búsqueda identifica productos exclusivamente por nombre y preserva numeración, modelos y paginación. El control por estados distingue las acciones durante el recorrido comercial.
- La solución registra solicitudes de compra, pero no acredita pagos, crea pedidos reales ni emite comprobantes. Los pedidos de ejemplo y el rastreo local deben diferenciarse de servicios productivos.
- La firma y la deduplicación aportan controles concretos; la ruta local sin firma, la retención y la recuperación de eventos requieren atención antes de escalar.
- No existe evidencia actual suficiente para certificar continuidad operativa, entrega por Meta o beneficios económicos. Estos resultados deben validarse mediante un piloto supervisado.

## 20. Recomendaciones

- Priorizar la restricción de la ruta local y alinear el texto de pago verificado con una aprobación administrativa trazable.
- Definir minimización y retención de DNI/RUC, direcciones y payloads, con purga efectiva y revisión de acceso de servidor.
- Incorporar recuperación de eventos fallidos, control de orden por conversación y alertas de errores y latencia.
- Completar las API de pedidos y comprobantes, la vinculación de compras y la atención de asesores con validación de identidad y autorización.
- Versionar el trabajo pendiente de Git y automatizar la suite en CI; ejecutar pruebas de carga y un piloto con métricas antes de ampliar la operación.

## 21. Referencias

Fuentes del repositorio: códigos [C01]–[C26] en evidencias/fuentes-repositorio.json; inventario con huellas en inventario-codigo.json. Las conclusiones corresponden al árbol de trabajo local del 04/12/2026.

- [R1. Meta. WhatsApp Business Platform.](https://developers.facebook.com/documentation/business-messaging/whatsapp/overview)
- [R2. Meta. Errores y permisos de WhatsApp.](https://developers.facebook.com/documentation/business-messaging/whatsapp/support/error-codes)
- [R3. Supabase. Edge Functions.](https://supabase.com/docs/guides/functions)
- [R4. Deno. Runtime y pruebas.](https://docs.deno.com/runtime/)
- [R5. Microsoft. Documentación de TypeScript.](https://www.typescriptlang.org/docs/)
- [R6. PostgreSQL 17. Row Security Policies.](https://www.postgresql.org/docs/17/ddl-rowsecurity.html)
Referencias oficiales consultadas el 04/12/2026. Responsable del desarrollo: [Completar]. No se realizaron despliegues, commits ni modificaciones funcionales.


### Localización de fuentes del repositorio

- [C01] `supabase/functions/chatbot-webhook/index.ts`
- [C02] `supabase/functions/_shared/whatsapp/meta-webhook.ts`
- [C03] `supabase/functions/_shared/whatsapp/whatsapp-handler.ts`
- [C04] `supabase/functions/_shared/whatsapp/whatsapp-event-store.ts`
- [C05] `supabase/functions/_shared/whatsapp/whatsapp-client.ts`
- [C06] `supabase/functions/_shared/whatsapp/interactive-menu.ts`
- [C07] `supabase/functions/_shared/conversation/chatbot-service.ts`
- [C08] `supabase/functions/_shared/conversation/catalog-nlu.ts`
- [C09] `supabase/functions/_shared/nlu/catalog-search.ts`
- [C10] `supabase/functions/_shared/nlu/intent-detector.ts`
- [C11] `supabase/functions/_shared/nlu/normalizer.ts`
- [C12] `supabase/functions/_shared/nlu/synonyms.ts`
- [C13] `supabase/functions/_shared/api/ecommerce-api.ts`
- [C14] `supabase/functions/_shared/conversation/context-store.ts`
- [C15] `supabase/functions/_shared/conversation/payment-flow.ts`
- [C16] `supabase/functions/_shared/conversation/order-flow.ts`
- [C17] `supabase/functions/_shared/api/orders-api.ts`
- [C18] `supabase/functions/_shared/types.ts`
- [C19] `supabase/functions/_shared/supabase-env.ts`
- [C20] `supabase/functions/_shared/performance-log.ts`
- [C21] `supabase/migrations/20261102000000_create_conversation_context.sql`
- [C22] `supabase/migrations/20261102001000_create_whatsapp_webhook_events.sql`
- [C23] `supabase/config.toml`
- [C24] `supabase/functions/.env.example`
- [C25] `deno.lock`
- [C26] `package-lock.json`