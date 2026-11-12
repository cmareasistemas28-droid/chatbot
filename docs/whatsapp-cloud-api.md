# Integración local con WhatsApp Cloud API

La función `supabase/functions/chatbot-webhook/index.ts` conserva el POST local existente y añade el adaptador de WhatsApp Cloud API en la misma URL.

## Flujo

1. Meta ejecuta un `GET` con `hub.mode`, `hub.verify_token` y `hub.challenge`.
2. La función compara `hub.verify_token` con `META_VERIFY_TOKEN` y devuelve el `hub.challenge` como texto plano.
3. Meta envía un `POST` firmado con `X-Hub-Signature-256`.
4. La función verifica el HMAC-SHA256 sobre el cuerpo original usando `META_APP_SECRET`.
5. Solo se extraen mensajes de tipo `text`; los estados y otros tipos se ignoran.
6. El mensaje se guarda en `whatsapp_webhook_events`, usando el `message.id` como clave única.
7. La función responde `200` después de guardar el evento y procesa el mensaje en segundo plano.
8. El `conversationId` queda como `whatsapp:<numero-del-remitente>` y se envía al `ChatbotService` existente.
9. La respuesta se envía a `/{META_GRAPH_VERSION}/{WHATSAPP_PHONE_NUMBER_ID}/messages`.

La tabla de eventos evita procesar dos veces el mismo mensaje si Meta reintenta la entrega. Los eventos que fallen quedan con estado `failed` y el error se registra para recuperación/observabilidad.

## Variables de entorno

Copia `supabase/functions/.env.example` a un archivo local que no publiques, por ejemplo `supabase/functions/.env.local`, y completa:

- `META_VERIFY_TOKEN`: token elegido por ti y configurado idénticamente en Meta.
- `META_APP_SECRET`: App Secret de Meta.
- `WHATSAPP_ACCESS_TOKEN`: token de acceso con permiso de mensajería de WhatsApp.
- `WHATSAPP_PHONE_NUMBER_ID`: Phone Number ID de WhatsApp Cloud API.
- `META_GRAPH_VERSION`: por ejemplo `v23.0`, según la versión habilitada en Meta.
- `ECOMMERCE_API_BASE_URL`: opcional; por defecto usa el endpoint Laravel actual.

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
