# Integración local con WhatsApp Cloud API

La función `supabase/functions/chatbot-webhook/index.ts` conserva el POST local existente y añade el adaptador de WhatsApp Cloud API en la misma URL.

## Flujo

1. Meta ejecuta un `GET` con `hub.mode`, `hub.verify_token` y `hub.challenge`.
2. La función compara `hub.verify_token` con `META_VERIFY_TOKEN` y devuelve el `hub.challenge` como texto plano.
3. Meta envía un `POST` firmado con `X-Hub-Signature-256`.
4. La función verifica el HMAC-SHA256 sobre el cuerpo original usando `META_APP_SECRET`.
5. Se extraen textos, imágenes y selecciones `interactive.button_reply` / `interactive.list_reply`; los estados se ignoran. Las selecciones propias se traducen al número o letra que ya entiende el chatbot.
6. El mensaje se guarda en `whatsapp_webhook_events`, usando el `message.id` como clave única.
7. La función responde `200` después de guardar el evento y procesa el mensaje en segundo plano.
8. El `conversationId` queda como `whatsapp:<numero-del-remitente>` y se envía al `ChatbotService` existente.
9. La respuesta se envía a `/{META_GRAPH_VERSION}/{WHATSAPP_PHONE_NUMBER_ID}/messages`.

La tabla de eventos evita procesar dos veces el mismo mensaje si Meta reintenta la entrega. Los eventos que fallen quedan con estado `failed` y el error se registra para recuperación/observabilidad.

## Presentación de los menús

Todas las opciones de los menús interactivos llevan un emoji, incluidos catálogo, búsqueda, pedidos, entrega, pagos y comprobantes. Los botones usan títulos breves para respetar los 20 caracteres de WhatsApp; las filas de lista admiten 24. Se conservan los identificadores y las funciones de las opciones. Los nombres de categorías y productos obtenidos de Laravel permanecen intactos.

El detalle del producto reúne sus seis acciones en una sola lista interactiva oficial, abierta con **📋 Más opciones**: **🛒 Comprar ahora** (`1`), **👤 Comprar con asesor** (`2`), **📋 Lista de productos** (`3`), **↩️ Volver a subclases** (`4`), **🌐 Comprar en la web** (`5`) e **🏠 Ir al menú principal** (`N`). Los títulos con emojis respetan los 24 caracteres máximos de las filas de lista. No se envía un segundo bloque «Más acciones» ni se duplican las acciones numeradas en el cuerpo de WhatsApp. Las selecciones `list_reply` conservan los comandos anteriores y su funcionamiento.

La ficha organiza nombre, precio, stock, marca, subcategoría, garantía, descripción y enlace de foto cuando están disponibles. Se retiran el código SKU y la unidad de venta de la presentación. Se elimina «¿Te interesa este producto?» y se sustituye la indicación de pulsar Comprar ahora por **👉 Abre 📋 Más opciones para elegir cómo comprar o continuar.** El horario del asesor se conserva. Si los datos superan los 1024 caracteres del cuerpo interactivo, se envían completos como texto y la indicación queda junto al único menú desplegable.

El menú principal conserva los nombres completos **Explorar productos y comprar.**, **Consultar pedido o problema.** y **Hablar con un asesor.** Debajo aparecen sus tres botones directos **🛒 1**, **📦 2** y **👤 3**. El POST local mantiene las acciones como texto y la lógica del chatbot permanece igual.

El listado de categorías mantiene los nombres numerados como texto y añade únicamente el botón directo **🏠 Regresar al menú**. Este botón envía el comando `0`, igual que escribirlo manualmente, sin convertir las categorías en botones o en una lista con **Ver opciones**. El POST local conserva la opción textual **0. Regresar al menú**.

Los listados de clases y subclases también conservan sus nombres numerados y muestran dos botones directos. En clases son **↩️ Ir a categorías** (`0`) y **🏠 Regresar al menú** (`N`); en subclases son **↩️ Regresar a clases** (`0`) y **🏠 Regresar al menú** (`N`). Las opciones de navegación aparecen solo como botones, sin repetirse en el texto del mensaje de WhatsApp. El POST local conserva las opciones textuales. Los avisos de subclases vacías conservan estos mismos controles. No se cambian la selección por número ni el contexto de navegación.

El listado de productos conserva cuatro productos por página y muestra únicamente tres botones directos juntos: **➕ Ver más productos** (`M`), **🏠 Ir a menú** (`N`) y **↩️ Ver subclases** (`0`). Se retira **Volver a clases** de las opciones ofrecidas en este listado. No se envía un segundo bloque, **Más acciones** ni una lista desplegable. La pregunta **¿Te interesa alguno?** permanece al final del listado, antes de los botones; las acciones no se repiten en el cuerpo del mensaje. `M` conserva la paginación existente y `0` regresa un nivel. Los tres controles se conservan al llegar al final del listado. Escribir las letras/números sigue funcionando y el POST local mantiene las opciones textuales. El detalle del producto reúne sus seis acciones en la lista Más opciones.

La elección de entrega muestra **🏬 Recojo en tienda** (`1`), **🛵 Delivery** (`2`) y **🏠 Ir a menú** (`N`) como tres botones directos, respetando el límite de 20 caracteres. El mensaje dice «¡Perfecto! 🙌 Ahora elige cómo deseas recibir tu pedido» y «🚚 ¿Qué método de entrega prefieres?», sin repetir las opciones numeradas. Los botones activan los mismos flujos de pago en tienda, captura de dirección y menú principal, conservando el producto y el contexto actuales.

Las instrucciones de pago para recojo en tienda muestran primero **🛍️ Producto** y **💰 Total a pagar (incluye IGV)** a partir del producto seleccionado. Se usa el precio final del catálogo, sin sumar IGV nuevamente. Después organizan Yape/Plin, titular y cuentas bancarias con emojis y etiquetas destacadas, conservando los datos existentes. Se solicita la captura del pago y el DNI o RUC. **Ir al menú principal** se muestra como un único botón directo (`N`), sin repetir la opción dentro del mensaje. La recepción de la captura, los datos y la posterior selección de comprobante mantienen su funcionamiento.

Tanto en recojo como en delivery se avisa antes del pago que la verificación puede tardar unos minutos. Una vez recibidas la captura y el DNI o RUC, el menú de comprobantes muestra el texto solicitado: **📩 Recibimos tu captura de pago y tu DNI o RUC. ✅ Se ha verificado tu pago correctamente.** Se elimina de esa respuesta «Vamos a verificar tu pago. Este proceso puede tardar unos minutos». Es un cambio de presentación: no consulta el banco ni acredita una revisión real, y el estado interno continúa pendiente hasta que el asesor lo apruebe. Con RUC de 11 dígitos se ofrecen **🧾 Boleta de venta** (`1`), **🧾 Factura** (`2`) y **🏠 Ir a menú** (`N`); con DNI de 8 dígitos, solo **🧾 Boleta de venta** (`1`) y **🏠 Ir a menú** (`N`). Escribir `2` o usar un botón antiguo de factura con DNI mantiene el menú de boleta sin iniciar factura.

El aviso de espera se destaca con **⚠️ Importante**. La aprobación del pago es manual: después de revisar el abono, el asesor registra `state.payment.status = "verified"` en `conversation_context`, junto con `verifiedAt` para la fecha de aprobación. El bot conserva `pending_verification` al recibir la imagen y el DNI/RUC; ningún texto del cliente concede la aprobación.

El texto de recepción no modifica el estado administrativo del pago. En el agradecimiento, **✅ Se ha verificado tu pago correctamente.** aparece únicamente con el estado `verified` y los datos de pago recibidos, manteniendo la emisión del comprobante pendiente. Si se reemplaza la captura o el documento durante la recepción del pago, se descarta la aprobación anterior y se vuelve a requerir revisión del asesor.

Para registrar la revisión desde Supabase Studio/SQL Editor, un administrador autorizado puede ejecutar este ejemplo después de comprobar el pago. Debe sustituir los tres valores de ejemplo por la conversación, captura y documento que realmente revisó; las condiciones evitan aplicar la aprobación a una captura o documento distintos. No se ejecuta automáticamente ni cambia permisos de la tabla.

```sql
update public.conversation_context
set state = jsonb_set(
      jsonb_set(state, '{payment,status}', '"verified"'::jsonb, false),
      '{payment,verifiedAt}', to_jsonb(now()), true
    ),
    updated_at = now()
where conversation_id = 'whatsapp:NUMERO_CLIENTE'
  and state ->> 'flow' in ('RECEIPT_TYPE', 'INVOICE_DETAILS', 'RECEIPT_COMPLETE', 'PURCHASE_TRACKING')
  and state #>> '{payment,status}' = 'pending_verification'
  and state #>> '{payment,imageId}' = 'ID_CAPTURA_REVISADA'
  and state #>> '{payment,document}' = 'DOCUMENTO_REVISADO';
```

El estado se lee al procesar el siguiente mensaje de la conversación. Esta adaptación no crea un panel para asesores ni una notificación automática al cambiar el registro. Las actualizaciones administrativas requieren acceso autorizado a Supabase; el webhook y sus firmas no cambian.

El agradecimiento tras elegir el comprobante ofrece **📦 Rastrear pedido** (`1`) y **🏠 Ir a menú** (`N`) como dos botones directos, tanto en recojo como en delivery y con boleta o factura. El POST local incluye `1. Rastreo de este pedido`. Las acciones no se repiten dentro del cuerpo de WhatsApp. Se conservan los datos del comprobante y de la entrega; la preferencia fiscal no aprueba pagos ni emite documentos automáticamente.

**📦 Rastrear pedido** abre directamente `PURCHASE_TRACKING` y muestra producto, método de entrega, dirección de delivery, total y el estado general pendiente de confirmación de la tienda. Este estado aparece en un bloque separado con líneas divisorias de texto, el título **📋 ESTADO DEL PEDIDO** y **⏳ Pendiente de confirmación de la tienda** en negrita, tanto en recojo como en delivery. Se retiran las líneas de pago, comprobante, emisión, preparación y disponibilidad para recojo/despacho, además del botón Ver resumen. Ofrece únicamente **🏠 Ir a menú** (`N`). Los datos de pago y comprobante siguen guardados en `conversation_context`, sin modificar su verificación. El cierre todavía no recibe los estados de entrega ni un código de pedido de Laravel; no consulta el proveedor de demostración ni reutiliza un pedido anterior. El comando escrito `0` conserva compatibilidad con mensajes antiguos para regresar al resumen.

Se retira del agradecimiento el párrafo «Recibimos tu captura de pago y tus datos. Verificaremos tu pago». La selección de comprobante, los enlaces pendientes y la promoción permanecen en el mensaje. En este agradecimiento, la confirmación de pago verificado solo aparece cuando el asesor ya registró su aprobación.

Después del cierre (`RECEIPT_COMPLETE`) o del rastreo (`PURCHASE_TRACKING`), una búsqueda explícita como «tienes impresoras» o «tines impresoras» inicia una nueva consulta de catálogo sin repetir el agradecimiento. Funciona para recojo/delivery y boleta/factura, conservando los datos del pago y comprobante anteriores. Si no hay coincidencias, muestra el aviso de búsqueda vacía. Los estados donde todavía se reciben dirección, captura, documento o RUC conservan su captura actual.

`_shared/whatsapp/interactive-menu.ts` adapta únicamente la presentación de estos menús. Los identificadores `cibermax:menu:<comando>` conservan los números/letras originales; escribirlos manualmente sigue funcionando. Las demás respuestas y el POST local siguen siendo texto. Si el detalle o el listado de categorías supera los 1024 caracteres del cuerpo interactivo, se envía íntegro como texto antes del control nativo. Los formatos no compatibles conservan el texto original.

WhatsApp controla el centrado, la disposición, los colores y las separaciones de sus controles: Cloud API no permite HTML/CSS ni líneas divisorias personalizadas. No se garantiza una copia exacta de la imagen ni botones apilados en todas las versiones de WhatsApp. Se respetan los límites de Meta: tres botones (título de hasta 20 caracteres) o diez filas de lista (título de hasta 24 y descripción de hasta 72).

Referencias de Meta: [mensajes interactivos](https://whatsapp.github.io/WhatsApp-Nodejs-SDK/api-reference/messages/interactive/), [filas de lista](https://whatsapp.github.io/WhatsApp-Nodejs-SDK/api-reference/types/RowObject/).

Para verificar, ejecuta `deno test --allow-env supabase/functions/_shared`. Las pruebas cubren los formatos enviados a Meta, selecciones firmadas, deduplicación, conservación del producto/estado, firmas inválidas y detalles extensos. Los envíos HTTP se interceptan en las pruebas; no envían mensajes reales. Para revisión visual, en un entorno de prueba conectado a WhatsApp escribe **Hola**, abre un producto y pulsa **Ver opciones**. El POST local con `mensaje` solo muestra el texto, no representa los controles de WhatsApp. Esta adaptación no requiere migraciones ni cambios en Laravel o las credenciales.

La pantalla para consultar pedidos por código o DNI muestra **Ir al menú principal** como botón directo (`0`), conservando la compatibilidad con escribir `0`. La opción no se repite en el cuerpo de WhatsApp. El aviso de demostración, la búsqueda por código/DNI y los mensajes de error conservan su contenido y comportamiento. El POST local utiliza el texto **0. Ir al menú principal**.

Las respuestas de búsqueda sin coincidencias (`SEARCH_PRODUCT`) muestran **Ir al menú principal** como un único botón directo (`N`). Se conserva el mensaje que permite intentar otra búsqueda y se retira la opción textual «N. Volver al menú principal» del cuerpo de WhatsApp. El POST local conserva su formato textual y la búsqueda no cambia.

Todas las respuestas que incluyen una opción textual de regreso al menú principal se adaptan a un botón nativo cuando no tienen ya un menú específico. Esto incluye la solicitud/corrección de RUC (`INVOICE_DETAILS`), reportes, asesoría, precio, stock, errores y mensajes no comprendidos. Se retira la línea de navegación del cuerpo, se conserva el resto del contenido y se reutiliza su comando existente (N, 0 o 4). Los menús específicos de productos, categorías, entrega y comprobantes conservan todas sus opciones. El menú principal no recibe un botón para ir a sí mismo. No se modifica el flujo de conversación ni la validación de firma de Meta.

La solicitud de dirección y las instrucciones de pago por delivery (`DELIVERY_ADDRESS` y `DELIVERY_PAYMENT`) ofrecen dos botones directos: **📋 Ver productos** (`P`) e **🏠 Ir a menú** (`N`). No repiten P/N dentro del cuerpo. Se conservan la dirección, importes, cuentas y aviso de verificación; si el cuerpo supera 1024 caracteres, se envía completo antes de los botones. Los mismos controles se ofrecen al corregir una dirección o completar los datos de pago. El texto local y los comandos existentes permanecen compatibles.

## Motor NLU del catálogo sin IA

### Presentación de los productos

El listado muestra hasta cuatro productos, conservando su numeración y orden de resultados. Cada producto presenta en líneas separadas: nombre, precio final, stock y marca (cuando existe). La ficha individual agrupa nombre/precio/stock, información del producto (marca, subcategoría y garantía), descripción e imagen cuando Laravel la proporciona. Los campos opcionales ausentes se omiten, sin inventar valores. Se conservan los botones, la selección por número y la paginación. No se agregan atributos fiscales ni identificadores internos al mensaje del cliente.

### Bienvenida

El menú saluda con «¡Hola! 👋🤖 Bienvenido a la tienda (Ciber-Max) 🛒💻» y continúa: «¡Qué gusto saludarte! 💚 Soy tu asistente virtual y estoy aquí para ayudarte a encontrar lo que necesitas, consultar tu pedido o hablar con un asesor. 🤝». Conserva la pregunta «¿En qué puedo ayudarte hoy? 😊», las tres opciones originales y sus botones.

### Diagnóstico de demora (2 de diciembre de 2026)

Las mediciones desde el equipo de desarrollo encontraron una petición pública de productos que agotó 60 segundos, seguida de otra de 14,5 segundos. Con Laravel activo, descargar los 165 productos en páginas de 15 requirió 11 peticiones y unos 5,04 segundos. Se verificó que Laravel acepta `por_pagina=100`: el cliente ahora lo solicita tanto para catálogo completo como para categoría, conservando la paginación, los filtros y la caché de 30 segundos. La medición de la versión optimizada obtuvo los mismos 165 productos en dos peticiones y 2,13 segundos; una segunda lectura reutilizó la caché sin peticiones nuevas. Estas cifras dependen del servidor y no garantizan tiempos de entrega de WhatsApp. WhatsApp sigue mostrando cuatro productos por página; los detalles de precio/stock continúan sin caché. No se cambió el límite de espera para ocultar el problema del servidor.

Un saludo local con memoria local tardó aproximadamente 3 ms y no consultó Laravel. En producción hay esperas adicionales por encolar/reclamar el evento, leer/guardar `conversation_context` y enviar a Meta. Estos tiempos locales no miden el recorrido completo de WhatsApp. Los GET de comprobación al webhook publicado devolvieron 403 por ausencia de verificación y tardaron aproximadamente 0,9–1,1 segundos; no enviaron mensajes ni midieron operaciones de base de datos.

`CHATBOT_TIMING_LOGS=true` habilita logs opcionales `chatbot_timing` con `stage`, `elapsed_ms`, `ok` y estado HTTP cuando corresponde. Las etapas son `whatsapp.queue.enqueue`, `whatsapp.queue.claim`, `supabase.context.read`, `supabase.context.save`, `laravel.request`, `chatbot.respond`, `whatsapp.send` y `whatsapp.queue.complete`. No incluyen texto, números de teléfono, documentos, imágenes, claves ni respuestas de proveedores. `chatbot.respond` incluye sus etapas internas: no sumar ese tiempo otra vez con contexto/Laravel. `whatsapp.send` mide hasta la aceptación de la API, no la entrega al dispositivo. Para localizar por qué también tarda «Hola», revisar esas etapas en los logs de la función publicada con esa opción habilitada; los cambios están preparados localmente y requieren autorización antes de desplegar o activar configuraciones en producción.

### Consultas sobre medios de pago

`PAYMENT_METHODS` reconoce preguntas como «qué métodos de pago aceptan», «formas de pago», «cómo puedo pagar», «quiero pagar», «número de cuenta», «aceptan Yape/Plin» o «puedo pagar por BCP», con o sin signos, tildes o mayúsculas y con errores leves como «metdos de pago» o «pagra». Devuelve los datos existentes de Yape/Plin, titular, BCP e Interbank, compartidos mediante `PAYMENT_ACCOUNTS` con las instrucciones de recojo y delivery. No confirma métodos adicionales ni cambia importes.

La respuesta incluye el botón **Ir al menú principal**. La consulta conserva el estado de la conversación, producto, dirección, captura, documento y comprobante; la siguiente respuesta puede continuar el paso pendiente. No inicia una compra ni solicita pagar sin un producto seleccionado. «Ya pagué» o una afirmación de verificación no se interpretan como consulta de métodos. Las imágenes siguen su flujo de recepción, incluso si el caption también menciona cómo pagar. No se aprueban pagos automáticamente ni se consulta Laravel para responder esta pregunta.

### Búsqueda exclusivamente por nombre

La identificación y la relevancia usan solamente `Product.name`, mapeado desde `nombre` de Laravel. No se consultan descripción, marca, categoría, SKU, código de barras, precio ni stock para encontrar o clasificar coincidencias. Los datos adicionales siguen disponibles para presentar el listado y la ficha del producto seleccionado. La disponibilidad del catálogo conserva el filtro de productos activos.

`nameQueryTerms` normaliza minúsculas, tildes, espacios y puntuación; retira palabras conversacionales y conserva cifras y separadores de modelos. No transforma tipos de productos mediante equivalencias predefinidas: «disco sólido» solo coincide con palabras del nombre, no con un SSD cuyo título no contenga esos términos. Una palabra de marca coincide únicamente si está escrita en el nombre. `canonicalText`/`importantTerms` permanecen para interpretación de comandos y navegación, sin aportar otros atributos a la comparación de nombres.

`productQueryTerms` reconoce la parte solicitada dentro de un relato utilizando el vocabulario de los nombres actuales. Si un título contiene «para» u otras palabras de contexto, conserva el nombre completo cuando sus términos coinciden con el catálogo. `nameTokenSimilarity` permite palabras reordenadas, plurales, prefijos de tres o más letras, fragmentos internos de cuatro o más letras y errores ortográficos acotados. Las cifras no se aproximan: NV2 no coincide con NV20/NV3, DDR4 no se confunde con DDR5 ni 4060 con 4070. Un número completo puede identificar la parte numérica de un nombre, como 3110 en L3110; RTX4060 y RTX 4060 también se comparan como variantes tipográficas.

### Relevancia y resultados

Se exige coincidencia de los términos significativos con el nombre. Se priorizan palabras completas, varias palabras coincidentes, números/modelos, coincidencias parciales y similitud ortográfica. La similitud general del nombre resuelve diferencias menores; los empates conservan el orden recibido, sin usar IDs ni atributos adicionales. Los pesos son internos y no se muestran porcentajes al cliente. No hay listas de marcas, categorías o familias admitidas en el algoritmo de productos.

La búsqueda textual consulta todos los productos activos del catálogo paginado mediante `EcommerceApi.getProducts()`, incluso si había una categoría seleccionada. La navegación explícita por categorías/clases/subclases mantiene sus filtros y botones; ese listado de navegación es independiente de la identificación por nombre. Las peticiones «más barato»/«más caro» no usan el precio para seleccionar o reordenar las coincidencias del buscador. Las consultas de precio/stock del producto elegido mantienen su respuesta con datos actuales.

Cuando hay varios resultados se muestran en relevancia, cuatro por página, sin elegir automáticamente el primero ni modificar los nombres originales. Solo una coincidencia específica e inequívoca puede abrir directamente su ficha. Si no hay coincidencias se pide otra palabra o parte del nombre. SKU, código de barras y unidad de venta se conservan internamente, pero no se muestran en la ficha. Escribir un SKU o unas barras no encuentra el producto salvo que ese texto forme parte de su nombre.

### Contexto y navegación

`catalogSearch.query` conserva los términos de nombre utilizados; `lastProducts`, `selectedProduct` y `listingOffset` conservan los IDs y el orden para seleccionar y paginar. Una búsqueda por nombre no conserva un filtro de categoría anterior. Una nueva capacidad puede reemplazar la capacidad de la búsqueda anterior, comparándose únicamente con nombres. No se modifica el esquema de Supabase.

Los comandos de menú tienen prioridad cuando son opciones de navegación. En los listados y fichas se conserva el manejo de números cortos; números de modelo como 515, 3110 o 4060 pueden iniciar búsquedas cuando no son una selección del listado. También se puede escribir «modelo 42» para distinguir una búsqueda de una opción numérica. Después del cierre de compra se permiten nombres o partes del nombre sin exigir un verbo como «quiero».

Los flujos de pedido, entrega, recepción de foto/documento y factura conservan su estado y su interpretación de números. La firma de Meta, cola, deduplicación y menús nativos permanecen en sus adaptadores. No se modifican credenciales ni se despliega a producción.

### API y rendimiento

Se reutilizan `GET categorias?arbol=1&por_pagina=100`, `GET categorias/{id}`, `GET productos?por_pagina=100`, `GET productos?id_categoria={id}&por_pagina=100` y `GET productos/{id}`, construidos desde `ECOMMERCE_API_BASE_URL`. La búsqueda lee todas las páginas de productos. No se inventan parámetros de búsqueda en Laravel. La caché pública de 30 segundos permite incorporar nombres nuevos al renovarse; no exige editar reglas. El detalle, precio y stock se consultan por ID sin caché al abrirlos.

### Pruebas

```bash
deno test --allow-env supabase/functions/_shared
```

Las pruebas verifican que cambiar metadatos sin cambiar nombres no altera resultados ni relevancia; que palabras solo presentes en descripción/marca/categoría/SKU/barras no produzcan coincidencias; y que modelos numéricos, abreviaturas, palabras reordenadas, nombres nuevos y errores ortográficos funcionen. También cubren ausencia de resultados, ambigüedad, nombre original, paginación, contexto, navegación, precios actuales, pedidos, pagos, firma y deduplicación de WhatsApp. Solo las pruebas usan datos simulados; producción consulta Laravel.

Las integraciones de `conversation/laravel.integration.test.ts` son opcionales con `RUN_LARAVEL_INTEGRATION=1`, `ECOMMERCE_API_BASE_URL` y acceso de red al ecommerce. La búsqueda real utiliza un nombre del catálogo y selecciona explícitamente un resultado si hay varios; después verifica su detalle/precio por ID. No envía mensajes ni escribe en Laravel o Supabase Cloud.

## Diagnóstico del catálogo y HTTP 403 de Meta (2026-12-02)

La revisión de la función publicada `chatbot-webhook`, versión 83, confirmó que su código de API, servicio de conversación, menú, webhook y validación de firma coincide con el código local. La huella del secreto publicado `ECOMMERCE_API_BASE_URL` coincide con la URL base pública documentada, sin leer ni cambiar su valor. Están presentes las variables requeridas de Meta. Su presencia no demuestra que el token conserve sus permisos.

El GET real a `categorias?arbol=1&por_pagina=100` respondió HTTP 200 y devolvió seis categorías. La prueba real `Hola → 1` mostró sus nombres y permitió abrir las clases. El mensaje anterior «No pude consultar el catálogo» no se reprodujo durante esta comprobación; hace falta su excepción concreta para atribuirlo a red, tiempo de espera, HTTP o JSON. No se atribuye automáticamente al error de envío posterior.

Los registros aportados muestran que Supabase recibe el webhook con HTTP 200, pero el envío a Meta falla con HTTP 403 y código `131005`, `Access denied`. Según la [referencia oficial de errores de Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/support/error-codes), este código corresponde a un permiso no concedido o retirado. El HTTP 200 del webhook confirma recepción, no entrega del mensaje al cliente. La línea `shutdown` por sí sola no explica este rechazo.

Para precisar y corregir el acceso, abrir el registro completo y revisar `error_data.details`. Comprobar el token utilizado por Supabase en el [depurador de tokens de Meta](https://developers.facebook.com/tools/debug/accesstoken), su permiso `whatsapp_business_messaging` y el acceso de la aplicación/usuario del sistema a la cuenta y al `WHATSAPP_PHONE_NUMBER_ID` emisor. La [guía oficial de tokens](https://developers.facebook.com/documentation/business-messaging/whatsapp/access-tokens) explica la asignación de activos. No pegar tokens en mensajes ni registros. La revisión no modifica credenciales, permisos, secretos ni despliegues, y no realiza envíos reales por WhatsApp.

La integración de búsqueda cuenta exclusivamente filas numeradas desde 1: el comando `0. Volver a subclases` no debe contarse como producto cuando el catálogo devuelve menos de cuatro coincidencias.

## Variables de entorno

Copia `supabase/functions/.env.example` a un archivo local que no publiques, por ejemplo `supabase/functions/.env.local`, y completa:

- `META_VERIFY_TOKEN`: token elegido por ti y configurado idénticamente en Meta.
- `META_APP_SECRET`: App Secret de Meta.
- `WHATSAPP_ACCESS_TOKEN`: token de acceso con permiso de mensajería de WhatsApp.
- `WHATSAPP_PHONE_NUMBER_ID`: Phone Number ID de WhatsApp Cloud API.
- `META_GRAPH_VERSION`: por ejemplo `v23.0`, según la versión habilitada en Meta.
- `ECOMMERCE_API_BASE_URL`: obligatoria; URL base de Laravel, por ejemplo `https://ecomers-ciber-max-laravel.onrender.com/api/v1/`, sin el nombre de un endpoint.

No guardes valores reales en Git.

## Migración local

La cola durable necesita la migración `20261102001000_create_whatsapp_webhook_events.sql`. Si tu base local no contiene datos importantes, aplica todas las migraciones con:

```bash
npx supabase db reset
```

Si tienes datos locales que no quieres perder, aplica la migración desde Supabase Studio/SQL Editor en lugar de hacer reset.

## Ejecutar localmente

Desde la raíz del proyecto:

```bash
npx supabase functions serve chatbot-webhook --no-verify-jwt --env-file supabase/functions/.env.local
```

Meta necesita una URL pública HTTPS. Para una prueba local puedes exponer el puerto de Supabase con un túnel HTTPS, por ejemplo:

```bash
ngrok http 54321
```

La URL de callback será la URL pública del túnel seguida de:

```text
/functions/v1/chatbot-webhook
```

## Verificar el GET manualmente

```bash
curl -i "http://127.0.0.1:54321/functions/v1/chatbot-webhook?hub.mode=subscribe&hub.verify_token=TU_TOKEN&hub.challenge=123456"
```

Debe devolver `200` y el cuerpo exacto `123456`.

## Probar el POST firmado

El test automatizado calcula la firma con Web Crypto. Para una prueba manual, genera el HMAC-SHA256 del cuerpo exacto con tu `META_APP_SECRET` y envía:

```bash
curl -i \
  -X POST \
  'http://127.0.0.1:54321/functions/v1/chatbot-webhook' \
  -H 'Content-Type: application/json' \
  -H 'X-Hub-Signature-256: sha256=FIRMA_HEX' \
  -d '{"object":"whatsapp_business_account","entry":[]}'
```

La respuesta de recepción será `200` con `received: true`. Un mensaje de texto real se encolará y luego el cliente llamará al motor conversacional y a la Graph API.

## Pruebas automatizadas

Desde la raíz:

```bash
deno test supabase/functions/_shared/nlu/intent-detector.test.ts supabase/functions/_shared/whatsapp/meta-webhook.test.ts
deno check supabase/functions/chatbot-webhook/index.ts
```

Para pruebas unitarias que no requieren una base local ni un token real, se puede usar `WHATSAPP_EVENT_STORE=memory` y mocks del sender/event store. No uses ese modo para producción porque no ofrece persistencia ante reinicios.

## Diagnóstico del HTTP 404 de categorías (2026-11-20)

La versión de `ecommerce-api.ts` guardada en `HEAD` consulta `/categories`. Se comprobó que `GET https://ecomers-ciber-max-laravel.onrender.com/api/v1/categories` devuelve HTTP 404, mientras que `/api/v1/categorias` devuelve HTTP 200. El archivo de trabajo ya contiene la corrección a `categorias`; no se deben descartar esos cambios pendientes al ejecutar o publicar la función.

La configuración comprobada en `supabase/functions/.env` y en el contenedor local es:

```ini
ECOMMERCE_API_BASE_URL=https://ecomers-ciber-max-laravel.onrender.com/api/v1/
```

El cliente elimina las barras finales de la base y agrega `/categorias` o `/categorias/{id}`. No utiliza una URL fija de respaldo. El detalle por ID permite obtener las subcategorías adicionales que no vienen incluidas en el listado inicial.

Se verificó `Hola → 1 → 1` mediante el webhook local en el puerto 55431, con una conversación de diagnóstico aislada: devolvió categorías y subcategorías correctamente. Esto verifica el entorno local; no confirma la versión ni los secretos del webhook público utilizado por Meta. No se desplegaron cambios ni se modificó la validación de firma.

Pruebas de regresión:

```bash
deno test --allow-env supabase/functions/_shared
```

La prueba `regresión 404: usa ECOMMERCE_API_BASE_URL y rutas Laravel en español` rechaza rutas distintas de `/api/v1/categorias` y `/api/v1/categorias/22`. La integración opcional existente en `laravel.integration.test.ts` permite verificar las respuestas reales de Laravel con `RUN_LARAVEL_INTEGRATION=1`, `ECOMMERCE_API_BASE_URL` y permisos de red al dominio del ecommerce.

## Listado conforme a la referencia del catálogo (2026-11-24)

Referencia revisada: https://claude.ai/artifact/5fqEsuHhqXYmhd1cqJkE5x#listado (secciones de categorías y listado).

- `getCategories()` consulta `categorias?arbol=1&por_pagina=100` con `Accept: application/json`, usando `ECOMMERCE_API_BASE_URL`. Lee `hijos` de forma recursiva y conserva compatibilidad con `subcategorias` cuando `hijos` no viene. Solo muestra nombres principales en el menú y conserva los IDs y descendientes en el contexto.
- `getProductsByCategory(id)` consulta `productos?id_categoria={id}`. Laravel incluye los productos de todo el subárbol. El cliente ya no descarga el catálogo completo para filtrarlo por una lista local de IDs.
- La paginación conserva los parámetros originales y sigue `links.next` hasta que sea `null`, con compatibilidad con `meta.last_page` si no viene ese campo. No utiliza el dominio de los enlaces recibidos para cambiar el destino de las peticiones.
- El tiempo de espera predeterminado pasa a 60 segundos para admitir el arranque del servidor gratuito de Render. Se mantienen los mensajes amigables de error, el contexto, las páginas de cuatro productos y la firma de Meta.

Validación: 42 pruebas locales y dos integraciones contra Laravel aprobadas. No se desplegaron cambios a producción.

## Captura de pago y preferencia de comprobante

En recojo en tienda, el chatbot espera la foto del pago y un DNI de 8 dígitos o RUC de 11 dígitos. Pueden llegar en cualquier orden o con el documento en el texto de la imagen. La comprobación de longitud es de formato y no valida identidad ni datos fiscales contra un servicio externo.

El webhook admite mensajes de imagen además de texto, conservando la validación de firma, el registro y la deduplicación. El ID de la imagen de Meta se recupera del payload persistido y se guarda en `conversation_context.state.payment` junto al documento. No se descarga ni archiva el archivo binario, no hay OCR y no se interpreta la captura como confirmación del pago. Los mensajes del mismo lote y conversación se procesan en secuencia.

Cuando se reciben ambos datos, el flujo cambia a `RECEIPT_TYPE` y muestra Boleta de venta / Factura. La boleta registra la preferencia y recuerda traer el DNI. Si se elige factura habiendo enviado DNI, solicita RUC. El estado de pago permanece `pending_verification` y el comprobante `pending_issuance`. Ningún pedido ni comprobante fiscal se crea mediante este flujo.

La respuesta incluye el texto promocional de 5% solicitado por el negocio, pero no aplica descuentos automáticamente. Los enlaces de boleta/factura y tienda aparecen pendientes, porque aún no se proporcionaron esos enlaces ni un servicio de emisión. El mensaje final de recojo y delivery, tanto para boleta como factura, muestra las redes proporcionadas por el negocio: Instagram `https://www.instagram.com/tiendacibermax/`, Facebook `https://www.facebook.com/tiendascibermax` y TikTok `https://www.tiktok.com/@cm.tiendadigital`. `P` recupera el listado de productos y `N` vuelve al menú principal.

Pruebas cubren foto y documento en ambos órdenes, caption, DNI/RUC incompletos, selección de boleta/factura, persistencia, eventos firmados, firma inválida y deduplicación. No se realizaron envíos reales ni despliegue.

## Delivery

Al elegir `2. Delivery`, el estado pasa a `DELIVERY_ADDRESS` y pide departamento, provincia, distrito, dirección y referencia. Tras recibir la dirección, conserva en `conversation_context` la dirección y el importe del producto seleccionado, suma una tarifa fija de S/ 6.00 (indicada por el negocio) y cambia a `DELIVERY_PAYMENT`. El total utiliza céntimos enteros y el precio final con IGV ya entregado por Laravel, sin añadir IGV de nuevo. No se calcula una tarifa por distancia ni se crea un pedido o cobro en este paso.

Tanto recojo como delivery muestran **🛍️ Producto** y **💰 Total a pagar (incluye IGV)** antes de los medios de pago. En delivery se añaden el precio del producto con IGV y el envío desglosado; el total es el precio final más envío, sin volver a sumar IGV. Los nombres e importes corresponden al producto seleccionado. Luego se reutilizan la recepción de foto y DNI/RUC y la selección boleta/factura de recojo. `P` permite volver al listado de productos durante la captura de dirección o pago, y `N` vuelve al menú. La verificación del pago y emisión del comprobante siguen pendientes de integración. Los enlaces de comprobante y tienda se mantienen pendientes de configurar; las tres redes sociales aparecen en el cierre de compra con los enlaces proporcionados.

## Consulta de pedidos en modo de ejemplo

La opción 2 pide código de pedido o DNI y muestra la navegación de pedidos solicitada. Mientras no exista el contrato de una API real y la autorización del cliente, se utilizan por defecto los tres pedidos ficticios del ejemplo autorizado. `ORDER_LOOKUP_MODE=demo` los activa explícitamente y `ORDER_LOOKUP_MODE=disabled` los desactiva. Cada respuesta de la demostración lo identifica expresamente. Antes de consultar pedidos reales, configurar el proveedor autorizado y desactivar los ejemplos con `ORDER_LOOKUP_MODE=disabled`. Borrar la variable no desactiva la demostración.

Códigos de prueba: `PED-000125`, `PED-000126`, `PED-000127`. DNI ficticio de prueba: `12345678`. El detalle identifica los datos simulados con el título «Pedido de ejemplo», sin el aviso largo de demostración ni «¡Hemos encontrado tu pedido!». La consulta por código mantiene tres botones directos: «⚠️ Reportar problema», «👤 Hablar con asesor» y «🏠 Ir a menú», conservando los comandos internos 1, 2 y 4. El comando escrito 3 sigue siendo compatible con mensajes anteriores. Los estados son coherentes entre listado y detalle. El importe de productos es subtotal por cantidad, más envío para formar el total.

Al consultar por DNI se abre el pedido de fecha más reciente, incluso si ya fue entregado. Se guarda `orderContext.lookupType=document` junto a los pedidos y el ID seleccionado en `conversation_context`. El detalle ofrece además «📦 Ver otro pedido» (comando 3); las cuatro acciones se agrupan en una lista interactiva oficial de WhatsApp, con el botón «📦 Opciones pedido». El listado muestra únicamente pedidos con estados Pendiente, Pendiente de pago, En preparación, En proceso, Procesando, Confirmado, En camino, Enviado o En reparto (ignorando mayúsculas, tildes y espacios). No usa el estado del pago para decidir si la entrega sigue pendiente, ni incluye estados desconocidos. La numeración y la selección utilizan el mismo arreglo filtrado, conservando los IDs originales. Si no hay pendientes se informa y se mantiene el botón «Ir al menú principal». La consulta por código y las conversaciones antiguas sin `lookupType` conservan su comportamiento previo. Para probar: Hola → 2 → 12345678 → Opciones del pedido → Ver otro pedido → número del pedido. Se reutiliza el proveedor de ejemplo actual; no se añadió una API real de pedidos.

El flujo guarda `orderContext` y los estados `ORDER_SUPPORT`, `ORDER_DETAIL`, `ORDER_LIST`, `ORDER_PROBLEM` y `ORDER_ADVISOR` en el JSON de `conversation_context`. Reportes y solicitudes de asesoría se registran en la conversación con el código del pedido, pero no envían notificaciones a personas. No se crean pedidos, no se modifican pagos y no se genera una imagen ficticia: si no hay URL, se indica que la imagen no está disponible en el ejemplo.

Para conectar pedidos reales, proporcionar endpoint, estructura JSON y mecanismo que verifique que la conversación puede acceder al pedido. No basta un código o DNI para autorizar la exposición de información de clientes reales. El proveedor `OrderSource` separa esa integración de los textos y la navegación.

Después de añadir o cambiar `ORDER_LOOKUP_MODE`, reiniciar el servidor local de funciones con el archivo de entorno correspondiente. No se desplegaron cambios a producción.

Actualización de consulta por documento: en demostración, una entrada numérica de 8 o 9 dígitos abre el pedido con fecha más reciente (PED-000127 en los datos del ejemplo). Se admiten 9 dígitos únicamente para reproducir la entrada de prueba solicitada; fuera de demo, la validación de DNI permanece en 8 dígitos. Un código con formato PED-000125 selecciona exclusivamente ese código. No se agregan prefijos PED- a los documentos. Las entradas mal formadas reciben un aviso explícito. Esta demostración no verifica identidad ni la pertenencia de un pedido real.
