# Informe general de épicas e historias de usuario

## 1. Resumen del proyecto

`chatbot-ecommerce` es un chatbot conversacional para una tienda de comercio electrónico. El sistema está construido con TypeScript, Deno y Supabase Edge Functions, y consume una API REST externa desarrollada en Laravel para obtener categorías y productos reales.

El chatbot puede atender consultas locales mediante HTTP POST y está preparado para recibir y responder mensajes a través de WhatsApp Cloud API de Meta. Su objetivo es interpretar distintas formas de expresión del usuario, consultar información actualizada del catálogo, mantener el contexto de la conversación y responder de forma segura y confiable.

El sistema no depende de listas fijas de productos o categorías. La información comercial se obtiene desde la API de Laravel y se procesa dinámicamente.

## 2. Objetivo general

Construir un asistente conversacional de comercio electrónico que permita a los clientes:

- Conocer las categorías disponibles.
- Consultar productos del catálogo.
- Buscar productos por nombre, marca o descripción.
- Consultar precios, stock y disponibilidad.
- Comparar productos dentro del contexto actual.
- Continuar una conversación sin repetir toda la información anterior.
- Usar el chatbot tanto desde pruebas HTTP locales como desde WhatsApp.

## 3. Alcance actual

### Incluido

- Supabase Edge Function `chatbot-webhook`.
- Motor conversacional reutilizable.
- Normalización de texto y eliminación de tildes.
- Detección de intenciones mediante reglas, sinónimos y coincidencias del catálogo.
- Consulta de categorías y productos desde Laravel.
- Memoria de conversación mediante `conversationId`.
- Persistencia del contexto en Supabase.
- Integración con WhatsApp Cloud API.
- Validación de firma `X-Hub-Signature-256`.
- Prevención de mensajes duplicados.
- Cola persistente de eventos de WhatsApp.
- Pruebas automatizadas con Deno.
- Manejo de errores HTTP, red, JSON inválido y timeout.

### Fuera del alcance actual

- Pagos y checkout.
- Creación o modificación de pedidos.
- Gestión administrativa de productos.
- Autenticación de clientes finales.
- Integración con Facebook Messenger.
- Aplicación móvil Flutter.
- Despliegue automático a Supabase Cloud.
- Uso de modelos de inteligencia artificial de pago.

## 4. Arquitectura general

```text
Cliente HTTP / WhatsApp
          |
          v
chatbot-webhook/index.ts
          |
          +--> Verificación GET de Meta
          +--> Validación de firma POST
          +--> Adaptación del mensaje
          +--> Deduplificación y cola de eventos
          |
          v
ChatbotService
          |
          +--> Detector de intenciones
          +--> Resolución de categorías y productos
          +--> ContextStore
          +--> Constructor de respuestas
          |
          +--> EcommerceApi --> API Laravel
          +--> Supabase --> contexto y eventos
          +--> WhatsApp Cloud API --> respuesta al cliente
```

### Componentes principales

| Componente | Responsabilidad |
|---|---|
| `chatbot-webhook/index.ts` | Punto de entrada HTTP local y webhook de WhatsApp. |
| `ChatbotService` | Orquesta la conversación y utiliza el catálogo y la memoria. |
| `intent-detector.ts` | Identifica la intención del mensaje. |
| `normalizer.ts` | Normaliza minúsculas, tildes, signos y espacios. |
| `ecommerce-api.ts` | Consulta `/categories` y `/products` en Laravel. |
| `context-store.ts` | Guarda y recupera el contexto por conversación. |
| `meta-webhook.ts` | Verifica Meta y extrae mensajes de WhatsApp. |
| `whatsapp-handler.ts` | Encola y procesa eventos entrantes. |
| `whatsapp-client.ts` | Envía respuestas mediante Graph API. |
| `whatsapp-event-store.ts` | Persiste eventos y evita duplicados. |
| Migraciones SQL | Crean contexto y cola de eventos en Supabase. |

## 5. Épicas e historias de usuario

## ÉPICA 1 — Consulta e integración del catálogo

### Objetivo de la épica

Permitir que el chatbot consulte información real y actualizada desde la API REST Laravel, sin almacenar categorías ni productos de forma fija en el código.

### HU-01 — Consultar categorías desde Laravel

**Como** cliente de la tienda,  
**quiero** solicitar las categorías disponibles,  
**para** conocer qué tipos de productos puedo consultar.

**Descripción:**

El sistema debe consultar el endpoint configurado en `ECOMMERCE_API_BASE_URL` agregando la ruta `/categories`. Debe leer el arreglo `data`, conservar únicamente categorías activas y construir una lista numerada con los nombres recibidos.

**Criterios de aceptación:**

- La URL final debe ser `https://prueba-host-lkan.onrender.com/api/v1/categories` cuando se utilice la configuración actual.
- Las categorías deben obtenerse desde la API.
- Las categorías inactivas no deben mostrarse.
- La respuesta debe ser numerada y comprensible.
- Si la API falla, el usuario debe recibir un mensaje controlado.

**Prioridad:** Alta.  
**Estado:** Implementada.

### HU-02 — Consultar productos del catálogo

**Como** cliente de la tienda,  
**quiero** ver productos disponibles,  
**para** conocer sus nombres, precios y stock.

**Descripción:**

El sistema debe consultar `/products`, procesar los productos activos y mostrar inicialmente una cantidad limitada para evitar respuestas demasiado extensas.

**Criterios de aceptación:**

- La URL final debe ser `https://prueba-host-lkan.onrender.com/api/v1/products`.
- Cada producto debe mostrar nombre, precio y stock.
- El precio debe mostrarse en soles peruanos.
- Los productos inactivos no deben aparecer.
- La respuesta debe indicar si existen más productos.

**Prioridad:** Alta.  
**Estado:** Implementada.

### HU-03 — Filtrar productos por categoría

**Como** cliente,  
**quiero** pedir productos de una categoría específica,  
**para** consultar únicamente artículos relacionados con mi interés.

**Descripción:**

El chatbot debe identificar el nombre de una categoría mencionado en el mensaje y filtrar los productos usando `categoryId` o `categoryName`.

**Criterios de aceptación:**

- Debe reconocer frases como “quiero ver audífonos” o “muéstrame parlantes”.
- Debe aceptar diferencias de mayúsculas y tildes.
- Debe mostrar solo productos relacionados con la categoría.
- Si la categoría no existe, debe solicitar una aclaración o informar que no fue encontrada.

**Prioridad:** Alta.  
**Estado:** Implementada.

### HU-04 — Buscar un producto específico

**Como** cliente,  
**quiero** buscar un producto por nombre o características,  
**para** saber si la tienda lo ofrece.

**Descripción:**

El sistema debe comparar el mensaje con el nombre, marca y descripción de los productos del catálogo, tolerando diferencias simples de escritura y tildes.

**Criterios de aceptación:**

- Debe reconocer consultas como “tienes cable HDMI”.
- Debe considerar nombre, marca y descripción.
- Debe devolver nombre, marca, precio, stock y disponibilidad cuando existan esos datos.
- Si no hay coincidencias, debe informar claramente que no encontró el producto.

**Prioridad:** Alta.  
**Estado:** Implementada.

### HU-05 — Manejar errores de la API de catálogo

**Como** responsable del sistema,  
**quiero** diferenciar errores HTTP, red, timeout y JSON inválido,  
**para** diagnosticar fallos sin exponer detalles internos al cliente.

**Descripción:**

El cliente de Laravel debe usar un tiempo máximo de espera y transformar errores técnicos en errores controlados. Los registros internos deben permitir saber qué recurso falló.

**Criterios de aceptación:**

- Un HTTP 500 debe registrarse como error de API.
- Un `AbortError` debe identificarse como timeout.
- Una respuesta no JSON debe identificarse como respuesta inválida.
- El chatbot no debe mostrar tokens, URLs sensibles ni trazas internas.
- Las pruebas deben cubrir HTTP 500 y timeout.

**Prioridad:** Alta.  
**Estado:** Implementada.

## ÉPICA 2 — Comprensión del lenguaje del cliente

### Objetivo de la épica

Permitir que el cliente escriba de forma natural sin depender de una única frase exacta para cada acción.

### HU-06 — Normalizar mensajes

**Como** cliente,  
**quiero** escribir con mayúsculas, tildes o signos diferentes,  
**para** que el chatbot entienda mi intención igualmente.

**Descripción:**

El sistema debe convertir el texto a una representación comparable, eliminando tildes, normalizando mayúsculas, quitando signos irrelevantes y reduciendo espacios.

**Criterios de aceptación:**

- “Categorías”, “categorias” y “CATEGORÍAS” deben considerarse equivalentes.
- Los signos de interrogación y exclamación no deben impedir la detección.
- Los espacios duplicados no deben alterar el resultado.

**Prioridad:** Alta.  
**Estado:** Implementada.

### HU-07 — Detectar intenciones mediante conceptos

**Como** cliente,  
**quiero** usar distintas expresiones para pedir lo mismo,  
**para** conversar de forma fluida.

**Descripción:**

El detector debe combinar palabras clave, sinónimos, entidades del catálogo y reglas de prioridad. No debe depender únicamente de frases completas predefinidas.

**Intenciones contempladas:**

- `GREETING`
- `LIST_CATEGORIES`
- `LIST_PRODUCTS`
- `SEARCH_CATEGORY`
- `SEARCH_PRODUCT`
- `CHECK_PRICE`
- `CHECK_STOCK`
- `CHEAPEST_PRODUCT`
- `MOST_EXPENSIVE_PRODUCT`
- `SHOW_MORE`
- `UNKNOWN`

**Criterios de aceptación:**

- “Quiero categorías” y “listame las categorías” deben producir la misma intención.
- “Qué tipos de productos venden” debe interpretarse como consulta de categorías.
- Las intenciones específicas deben tener prioridad sobre reglas genéricas.
- Las consultas ambiguas deben generar una respuesta de aclaración.

**Prioridad:** Alta.  
**Estado:** Implementada mediante reglas y sinónimos.

### HU-08 — Resolver entidades del catálogo

**Como** cliente,  
**quiero** mencionar una categoría o producto por su nombre,  
**para** recibir resultados relacionados con ese elemento.

**Descripción:**

El sistema debe distinguir la intención de la entidad. La intención indica qué quiere hacer el cliente y la entidad indica sobre qué categoría o producto desea operar.

**Criterios de aceptación:**

- Debe identificar nombres reales obtenidos desde la API.
- Debe tolerar coincidencias parciales razonables.
- No debe guardar nombres del catálogo como valores fijos en el detector.
- Si hay varias coincidencias posibles, debe responder de manera segura o solicitar precisión.

**Prioridad:** Alta.  
**Estado:** Implementada parcialmente; puede ampliarse con similitud semántica.

### HU-09 — Responder ante intención desconocida

**Como** cliente,  
**quiero** recibir orientación cuando el bot no me entienda,  
**para** saber cómo reformular mi consulta.

**Descripción:**

Cuando la confianza sea insuficiente, el sistema debe evitar inventar una respuesta y ofrecer ejemplos de consultas soportadas.

**Criterios de aceptación:**

- Debe existir una respuesta para `UNKNOWN`.
- La respuesta debe sugerir categorías, productos o búsqueda.
- No debe ejecutar acciones comerciales basándose en una interpretación incierta.

**Prioridad:** Media.  
**Estado:** Implementada.

## ÉPICA 3 — Contexto y memoria conversacional

### Objetivo de la épica

Mantener el contexto suficiente para que el cliente pueda hacer preguntas de seguimiento sin repetir la categoría o el producto.

### HU-10 — Mantener contexto por conversación

**Como** cliente,  
**quiero** continuar una conversación usando preguntas cortas,  
**para** no repetir toda la consulta anterior.

**Descripción:**

El sistema debe identificar cada conversación mediante `conversationId` y guardar el último intento, categoría, productos mostrados, producto seleccionado y paginación.

**Criterios de aceptación:**

- El mismo `conversationId` debe recuperar el contexto anterior.
- Conversaciones con distintos identificadores no deben mezclar información.
- WhatsApp debe utilizar un identificador estable por número de remitente.

**Prioridad:** Alta.  
**Estado:** Implementada.

### HU-11 — Consultar el producto más barato o más caro

**Como** cliente,  
**quiero** preguntar cuál producto es más barato o más caro,  
**para** comparar las opciones que estoy viendo.

**Descripción:**

El sistema debe ordenar los productos asociados al contexto actual por precio y seleccionar el resultado correspondiente.

**Criterios de aceptación:**

- “Cuál es el más barato” debe usar los productos de la conversación activa.
- Si no existe contexto, debe usar el catálogo general o pedir primero una consulta.
- Debe mostrar el producto elegido y su precio.

**Prioridad:** Media.  
**Estado:** Implementada.

### HU-12 — Consultar precio y stock por contexto

**Como** cliente,  
**quiero** preguntar “cuánto cuesta” o “cuántos quedan” después de ver un producto,  
**para** obtener información puntual sin repetir el nombre.

**Descripción:**

El sistema debe usar el producto seleccionado o el último producto relevante cuando el mensaje no incluya explícitamente el nombre.

**Criterios de aceptación:**

- “¿Cuánto cuesta?” debe consultar el producto seleccionado cuando exista.
- “¿Cuántos quedan?” debe devolver el stock contextual.
- Si no existe producto relacionado, el bot debe solicitar el nombre.

**Prioridad:** Alta.  
**Estado:** Implementada.

### HU-13 — Paginar el catálogo

**Como** cliente,  
**quiero** escribir “ver más”,  
**para** continuar viendo productos sin recibir todo el catálogo en un solo mensaje.

**Descripción:**

El sistema debe guardar el desplazamiento de la lista y entregar la siguiente página de productos.

**Criterios de aceptación:**

- La primera respuesta debe mostrar como máximo cinco productos.
- “Ver más” debe mostrar la siguiente página.
- Al llegar al final, debe informar que no existen más productos.
- La paginación debe pertenecer a la conversación correcta.

**Prioridad:** Media.  
**Estado:** Implementada.

## ÉPICA 4 — Persistencia y confiabilidad con Supabase

### Objetivo de la épica

Evitar que la memoria y los eventos dependan únicamente de la memoria temporal de una instancia de Edge Function.

### HU-14 — Persistir contexto conversacional

**Como** sistema,  
**quiero** guardar el estado de la conversación en Supabase,  
**para** conservar el contexto entre ejecuciones de la función.

**Descripción:**

La tabla `conversation_context` almacena el estado serializado de cada conversación, su fecha de actualización y su fecha de vencimiento.

**Criterios de aceptación:**

- Debe existir una clave única por `conversation_id`.
- El estado debe almacenarse como `jsonb`.
- Debe existir fecha de actualización.
- Debe poder configurarse una expiración del contexto.
- Si la persistencia falla, el error debe registrarse sin revelar información sensible.

**Prioridad:** Alta.  
**Estado:** Implementada mediante migración y `ContextStore`.

### HU-15 — Persistir eventos de WhatsApp

**Como** sistema,  
**quiero** guardar cada evento recibido antes de procesarlo,  
**para** evitar perder mensajes si ocurre un reinicio o fallo temporal.

**Descripción:**

La tabla `whatsapp_webhook_events` funciona como una cola persistente. El identificador del mensaje de WhatsApp es la clave primaria y permite deduplicar reintentos de Meta.

**Criterios de aceptación:**

- El evento debe guardarse antes de responder al webhook.
- `message_id` debe ser único.
- Deben registrarse estados `pending`, `processing`, `sent` y `failed`.
- Los errores deben quedar registrados de forma controlada.

**Prioridad:** Alta.  
**Estado:** Implementada mediante migración y `WhatsAppEventStore`.

### HU-16 — Evitar duplicación de eventos

**Como** responsable del sistema,  
**quiero** que un reintento de Meta no procese dos veces el mismo mensaje,  
**para** evitar respuestas duplicadas al cliente.

**Descripción:**

La recepción debe considerar `message.id` como identificador idempotente. Si el evento ya existe, debe marcarse como duplicado y no volver a iniciar el procesamiento.

**Criterios de aceptación:**

- Un segundo evento con el mismo `message.id` no debe llamar al chatbot.
- Un segundo evento no debe enviar una segunda respuesta.
- La respuesta HTTP debe indicar cuántos eventos fueron duplicados.

**Prioridad:** Alta.  
**Estado:** Implementada y probada.

## ÉPICA 5 — Integración con WhatsApp Cloud API

### Objetivo de la épica

Permitir que los clientes utilicen el chatbot desde WhatsApp mediante los webhooks y la Graph API de Meta.

### HU-17 — Verificar el webhook de Meta

**Como** administrador,  
**quiero** validar el webhook con Meta,  
**para** habilitar la recepción oficial de eventos de WhatsApp.

**Descripción:**

El endpoint GET debe validar `hub.mode`, `hub.verify_token` y `hub.challenge`. Cuando el token sea correcto, debe devolver el challenge como texto plano.

**Criterios de aceptación:**

- Debe aceptar `hub.mode=subscribe`.
- Debe comparar el token contra `META_VERIFY_TOKEN`.
- Debe devolver el valor exacto de `hub.challenge`.
- Debe responder `403` cuando el token sea incorrecto.

**Prioridad:** Alta.  
**Estado:** Implementada.

### HU-18 — Validar la firma de Meta

**Como** sistema,  
**quiero** validar `X-Hub-Signature-256`,  
**para** aceptar únicamente solicitudes firmadas con el secreto de la aplicación.

**Descripción:**

El sistema debe calcular HMAC-SHA256 sobre el cuerpo original utilizando `META_APP_SECRET` y comparar el resultado con la firma recibida.

**Criterios de aceptación:**

- La firma debe calcularse sobre el cuerpo sin modificar.
- Una firma válida debe continuar el procesamiento.
- Una firma inválida debe responder `401`.
- El secreto no debe aparecer en registros ni respuestas.

**Prioridad:** Alta.  
**Estado:** Implementada y probada.

### HU-19 — Recibir mensajes de texto

**Como** cliente de WhatsApp,  
**quiero** enviar un mensaje de texto al número de la tienda,  
**para** obtener una respuesta del chatbot.

**Descripción:**

El webhook debe extraer el número del remitente, el identificador del mensaje y el texto del payload de WhatsApp.

**Criterios de aceptación:**

- Debe aceptar eventos `whatsapp_business_account`.
- Debe procesar mensajes de tipo `text`.
- Debe ignorar eventos de estados como `delivered` o `read`.
- Debe ignorar tipos de mensaje no soportados sin generar error innecesario.

**Prioridad:** Alta.  
**Estado:** Implementada.

### HU-20 — Responder mediante WhatsApp

**Como** cliente de WhatsApp,  
**quiero** recibir la respuesta del chatbot en el mismo canal,  
**para** completar la conversación sin cambiar de aplicación.

**Descripción:**

El sistema debe enviar la respuesta obtenida de `ChatbotService` al número remitente usando el endpoint de mensajes de Graph API.

**Criterios de aceptación:**

- Debe usar `WHATSAPP_ACCESS_TOKEN`.
- Debe usar `WHATSAPP_PHONE_NUMBER_ID`.
- Debe usar `META_GRAPH_VERSION`.
- Debe enviar mensajes de texto con `messaging_product=whatsapp`.
- Los errores de Graph API deben registrarse sin mostrar el token.

**Prioridad:** Alta.  
**Estado:** Implementada; requiere credenciales válidas y configuración de Meta.

### HU-21 — Responder rápidamente al webhook

**Como** Meta,  
**quiero** recibir un HTTP 200 rápidamente después de la recepción,  
**para** no considerar fallido el webhook ni reenviar innecesariamente el evento.

**Descripción:**

El webhook debe validar y guardar el evento antes de responder. El procesamiento conversacional y el envío de respuesta deben ejecutarse en segundo plano mediante `EdgeRuntime.waitUntil`.

**Criterios de aceptación:**

- El evento debe persistirse antes de confirmar la recepción.
- La respuesta no debe esperar toda la consulta a Laravel ni el envío a WhatsApp.
- Un evento ya guardado debe tratarse como duplicado.
- Los fallos de procesamiento deben quedar registrados.

**Prioridad:** Alta.  
**Estado:** Implementada.

## ÉPICA 6 — Seguridad y configuración

### Objetivo de la épica

Proteger credenciales, mensajes y recursos internos, manteniendo la configuración separada de la lógica.

### HU-22 — Gestionar secretos mediante variables de entorno

**Como** responsable del sistema,  
**quiero** configurar tokens y secretos mediante variables de entorno,  
**para** no incluir credenciales en el código fuente.

**Variables principales:**

- `META_VERIFY_TOKEN`.
- `META_APP_SECRET`.
- `WHATSAPP_ACCESS_TOKEN`.
- `WHATSAPP_PHONE_NUMBER_ID`.
- `META_GRAPH_VERSION`.
- `ECOMMERCE_API_BASE_URL`.
- `SUPABASE_SERVICE_ROLE_KEY` o la clave de servidor equivalente.

**Criterios de aceptación:**

- Los valores reales no deben estar en archivos versionados.
- `.env` debe estar incluido en `.gitignore`.
- El sistema debe fallar de forma clara si falta una variable crítica.
- Los logs no deben incluir los valores de las variables.

**Prioridad:** Alta.  
**Estado:** Implementada localmente; debe revisarse nuevamente antes del despliegue.

### HU-23 — Proteger la cola con RLS

**Como** responsable de seguridad,  
**quiero** que la tabla de eventos no sea pública,  
**para** impedir que clientes externos lean o modifiquen mensajes de WhatsApp.

**Descripción:**

La tabla debe tener RLS habilitado y las escrituras de la función deben utilizar una credencial de servidor. No se debe usar la clave pública como sustituto de una credencial administrativa para la cola.

**Criterios de aceptación:**

- RLS debe estar habilitado.
- No deben existir políticas públicas innecesarias.
- La función debe utilizar una clave de servidor.
- Las pruebas de permisos deben ejecutarse antes de producción.

**Prioridad:** Alta.  
**Estado:** Parcial; existe la migración de RLS y el uso de clave de servidor, pero se debe verificar en el proyecto Supabase objetivo.

### HU-24 — Ocultar errores internos al cliente

**Como** cliente,  
**quiero** recibir mensajes de error comprensibles,  
**para** saber qué hacer sin ver información técnica o sensible.

**Descripción:**

El sistema debe registrar detalles técnicos en el servidor y devolver respuestas genéricas en el canal del cliente.

**Criterios de aceptación:**

- No deben enviarse stack traces al usuario.
- No deben aparecer tokens ni secretos.
- Los números telefónicos deben limitarse a lo necesario para el procesamiento.
- Los errores deben incluir suficiente contexto técnico para diagnóstico interno.

**Prioridad:** Alta.  
**Estado:** Implementada parcialmente y con diagnósticos seguros.

## ÉPICA 7 — Pruebas y calidad del sistema

### Objetivo de la épica

Garantizar que el chatbot pueda evolucionar sin romper la detección de intenciones, las consultas del catálogo ni la integración de WhatsApp.

### HU-25 — Probar el detector de intenciones

**Como** desarrollador,  
**quiero** tener pruebas para las diferentes formas de preguntar,  
**para** detectar regresiones en el lenguaje conversacional.

**Criterios de aceptación:**

- Debe probar saludos.
- Debe probar variaciones de categorías.
- Debe probar productos y categorías.
- Debe probar precios, stock y comparaciones.
- Debe probar intenciones desconocidas.

**Prioridad:** Alta.  
**Estado:** Implementada.

### HU-26 — Probar la integración con Laravel

**Como** desarrollador,  
**quiero** simular respuestas de la API Laravel,  
**para** probar el chatbot sin depender de Internet o del hosting externo.

**Criterios de aceptación:**

- Debe comprobarse la URL final de `/categories`.
- Debe comprobarse la URL final de `/products`.
- Deben probarse respuestas exitosas con `data`.
- Debe probarse HTTP 500.
- Debe probarse timeout y `AbortError`.
- Debe probarse JSON inválido.

**Prioridad:** Alta.  
**Estado:** Implementada.

### HU-27 — Probar el webhook de WhatsApp

**Como** desarrollador,  
**quiero** probar la verificación, firma, extracción y deduplicación,  
**para** asegurar que Meta pueda comunicarse con el sistema de forma segura.

**Criterios de aceptación:**

- Debe probarse el challenge GET correcto.
- Debe probarse un token incorrecto.
- Debe probarse una firma válida.
- Debe rechazarse una firma inválida.
- Deben ignorarse estados.
- Debe evitarse el procesamiento duplicado.

**Prioridad:** Alta.  
**Estado:** Implementada.

### HU-28 — Probar fallos de persistencia

**Como** desarrollador,  
**quiero** simular errores 503 de Supabase REST,  
**para** verificar que el diagnóstico sea útil y no exponga información sensible.

**Criterios de aceptación:**

- Debe identificarse el estado HTTP.
- Debe registrarse el código PostgREST cuando exista.
- No debe imprimirse la clave de Supabase.
- No debe imprimirse el contenido completo del mensaje ni el teléfono.

**Prioridad:** Media.  
**Estado:** Implementada.

## ÉPICA 8 — Operación y evolución futura

### Objetivo de la épica

Preparar el sistema para pasar de pruebas locales a un entorno controlado de producción.

### HU-29 — Aplicar migraciones de forma controlada

**Como** responsable del proyecto,  
**quiero** aplicar las migraciones de Supabase de forma reproducible,  
**para** mantener iguales los entornos local y remoto.

**Migraciones actuales:**

- `20261102000000_create_conversation_context.sql`.
- `20261102001000_create_whatsapp_webhook_events.sql`.

**Criterios de aceptación:**

- Las migraciones deben ejecutarse en orden.
- Debe verificarse la existencia de las tablas.
- Deben verificarse RLS, permisos e índices.
- No debe hacerse `db reset` en un entorno con datos importantes.

**Prioridad:** Alta.  
**Estado:** Preparada; pendiente de validación en Supabase Cloud.

### HU-30 — Configurar el entorno de producción

**Como** administrador,  
**quiero** registrar los secretos en Supabase y Meta,  
**para** operar el chatbot fuera del entorno local.

**Criterios de aceptación:**

- Las variables deben estar configuradas en Supabase Cloud.
- La URL del webhook debe ser HTTPS y pública.
- Meta debe verificar correctamente el endpoint.
- El número y el token deben tener permisos vigentes.
- Debe probarse un mensaje real de extremo a extremo.

**Prioridad:** Alta.  
**Estado:** Pendiente; no se debe publicar hasta completar la revisión de credenciales y base de datos.

### HU-31 — Supervisar eventos y errores

**Como** responsable operativo,  
**quiero** consultar eventos pendientes, procesados y fallidos,  
**para** detectar problemas y recuperar mensajes cuando sea necesario.

**Criterios de aceptación:**

- Deben poder distinguirse eventos `pending`, `processing`, `sent` y `failed`.
- Debe existir información de fecha y número de intentos.
- Los errores deben ser útiles para soporte técnico.
- No deben almacenarse secretos en la tabla de eventos.

**Prioridad:** Media.  
**Estado:** Parcial; la tabla registra estados y errores, pero falta una estrategia de reintento y monitoreo formal.

### HU-32 — Ampliar tipos de mensajes y canales

**Como** responsable del producto,  
**quiero** incorporar nuevos canales y tipos de mensaje posteriormente,  
**para** ampliar la atención al cliente sin reescribir el motor conversacional.

**Descripción:**

La arquitectura debe mantener separados el adaptador del canal, el motor conversacional y el acceso al catálogo. Esto permitirá incorporar botones, listas, imágenes, Messenger u otros canales en fases futuras.

**Criterios de aceptación:**

- El motor conversacional no debe depender directamente de WhatsApp.
- Los nuevos adaptadores deben reutilizar `ChatbotService`.
- La persistencia debe continuar identificando correctamente cada conversación.
- Las pruebas del canal existente deben continuar pasando.

**Prioridad:** Baja.  
**Estado:** Preparada arquitectónicamente; pendiente de futuras fases.

## 6. Resumen del estado del proyecto

| Área | Estado actual | Próximo paso recomendado |
|---|---|---|
| API Laravel | Implementada | Validar disponibilidad y contrato en el entorno objetivo. |
| Categorías y productos | Implementado | Agregar más casos de búsqueda si aparecen consultas reales. |
| Detección de intenciones | Implementada con reglas | Evaluar similitud semántica cuando exista suficiente historial. |
| Memoria conversacional | Implementada | Validar expiración y permisos en Supabase Cloud. |
| WhatsApp Webhook | Implementado | Probar con URL HTTPS pública y eventos reales. |
| Firma de Meta | Implementada | Confirmar `META_APP_SECRET` correcto en producción. |
| Cola de eventos | Implementada | Agregar reintentos y monitoreo operativo. |
| Seguridad | Parcialmente implementada | Verificar RLS, grants y claves de servidor. |
| Pruebas automatizadas | Implementadas | Integrarlas al flujo de CI. |
| Despliegue | Pendiente | Publicar solo después de validar migraciones y secretos. |
| Aplicación móvil | Fuera del alcance | No forma parte del chatbot actual. |

## 7. Riesgos principales

1. **API Laravel no disponible:** el chatbot puede responder con error controlado, pero no podrá mostrar información del catálogo.
2. **Credenciales incorrectas de Meta:** los mensajes podrían recibirse, pero las respuestas no se enviarían.
3. **Migraciones no aplicadas:** la cola persistente produciría errores en Supabase REST.
4. **Uso de una clave pública para la cola:** puede producir errores RLS o dejar la persistencia expuesta.
5. **Falta de reintentos:** un fallo temporal de Graph API puede dejar un evento en estado `failed`.
6. **Cambios en el contrato Laravel:** si cambia la forma del JSON, deben actualizarse los adaptadores y sus pruebas.

## 8. Criterio general de finalización

El proyecto podrá considerarse listo para producción cuando:

- Todas las migraciones estén aplicadas en Supabase Cloud.
- Las variables de entorno estén configuradas fuera del repositorio.
- Meta verifique correctamente el webhook.
- La firma de Meta sea validada en cada POST.
- Los mensajes se guarden y dedupliquen correctamente.
- El motor consulte la API Laravel y responda por WhatsApp.
- Las pruebas automatizadas pasen.
- Los errores y eventos fallidos puedan supervisarse.
- Se haya probado una conversación completa con un usuario real.

## 9. Archivos relevantes del proyecto

- `supabase/functions/chatbot-webhook/index.ts`
- `supabase/functions/_shared/conversation/chatbot-service.ts`
- `supabase/functions/_shared/conversation/context-store.ts`
- `supabase/functions/_shared/api/ecommerce-api.ts`
- `supabase/functions/_shared/nlu/intent-detector.ts`
- `supabase/functions/_shared/whatsapp/meta-webhook.ts`
- `supabase/functions/_shared/whatsapp/whatsapp-handler.ts`
- `supabase/functions/_shared/whatsapp/whatsapp-client.ts`
- `supabase/functions/_shared/whatsapp/whatsapp-event-store.ts`
- `supabase/migrations/20261102000000_create_conversation_context.sql`
- `supabase/migrations/20261102001000_create_whatsapp_webhook_events.sql`
- `docs/whatsapp-cloud-api.md`

