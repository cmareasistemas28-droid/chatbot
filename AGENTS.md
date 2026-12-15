# AGENTS.md — Ciber Max (Chatbot)

Instrucciones para el agente. Leer al inicio de cada jornada y seguir el orden.

## Contexto fijo

- Repo: `chatbot-ecommerce` (Supabase Edge Functions + Deno/TypeScript). Remote: `https://github.com/cmareasistemas28-droid/chatbot`.
- Función desplegable: `supabase/functions/chatbot-webhook` (webhook de WhatsApp Cloud API y HTTP local).
- Código compartido y pruebas: `supabase/functions/_shared` (api, conversation, nlu, whatsapp).
- Backend Laravel solo en WSL (`~/proyectos/ecommerce-backend`, rama `dev`). Espejo: `https://ecomers-ciber-max-laravel.onrender.com`.
- Documentación de historias: `docs/epicas-historias-usuario.md` (HU-01… del chatbot).
- Plan de la semana: `C:\Users\AREA DE SISTEMAS CM\Documents\contexto\PLAN_SEMANA_*.md` (usar el más reciente).
- Responder siempre en español.
- **Nunca leer ni tocar** `C:\Users\AREA DE SISTEMAS CM\Documents\codigos privados, no tocar-Jack.txt`.
- El usuario revisa solo lo visual (conversación del chatbot, web, pantalla). Código, API, tests y BD los verifica el agente y reporta "verificado, sigo".
- **Token de WhatsApp (regla):** la respuesta real de WhatsApp usa el secreto `WHATSAPP_ACCESS_TOKEN` de **Supabase** (proyecto `tqqvhowrxuscuuikcbiw`), no `supabase/functions/.env`. Cambiar solo `.env` no afecta a WhatsApp. Cuando el usuario diga que cambió el token: (1) no pedirlo otra vez si ya lo pegó en el chat; (2) validarlo contra Meta (`graph.facebook.com/<META_GRAPH_VERSION>/<WHATSAPP_PHONE_NUMBER_ID>` → 200); (3) `npx supabase secrets set WHATSAPP_ACCESS_TOKEN=...`; (4) `npx supabase functions deploy chatbot-webhook --no-verify-jwt`; (5) comprobar el desafío GET de Meta contra la URL pública. No guardar el token en Engram, docs ni archivos nuevos.

## Paso 0 — Jira (primera acción del día)

1. Pedir al usuario los IDs de Jira o confirmar los existentes.
2. Actualizar/crear las tareas del día. Títulos: `Chatbot - CHATBOT-0xx: …` (correlativo propio, independiente de la app).
3. No inventar IDs ni mover estados sin evidencia (tests, captura o PR).

## Paso 1 — Trabajo por bloques

Dividir la historia en bloques pequeños. Por cada bloque, en este orden:

0. **Marcar en curso en Engram** antes de tocar código (ver "Bloque en curso" abajo).
1. **Implementar** el cambio mínimo completo (incluye llamadores, tests y fixtures que rompa).
2. **Verificar**:
   - `deno test --allow-env supabase/functions/_shared` → todo en verde.
   - `deno check supabase/functions/chatbot-webhook/index.ts` (y los archivos tocados) → sin errores de tipos.
   - Si el cambio usa la API real: probar contra el backend local (`http://localhost:8000`) o el espejo de Render.
3. **Guardar en Engram** (obligatorio al terminar cada bloque, ver abajo).
4. **Reportar** en español: qué cambió, resultado de la verificación y un guion visual de 4–5 mensajes para revisar. Ofrecer la alternativa "solo reviso el diff".
5. **Esperar aprobación explícita** del usuario antes de empezar el siguiente bloque.

### Guion visual típico (chatbot)

Para revisar en WhatsApp (cuando ya está conectado): antes de entregar el guion, pedir confirmación explícita al usuario y el token de Meta de prueba (no fijo); validarlo, subirlo a Supabase y desplegar según la regla de token de arriba. El guion local no sustituye esta revisión.

1. `npx supabase functions serve chatbot-webhook --no-verify-jwt --env-file supabase/functions/.env.local`.
2. Enviar el mensaje por `curl` o WhatsApp de prueba.
3. Mostrar la respuesta real del bot (texto, lista o botones).
4. Variar el caso: sinónimo, producto inexistente, error de API.
5. Confirmar que el contexto de la conversación se conserva.

### Engram por bloque

- Herramienta `mem_save`, proyecto `app-movil-ecomers`, scope `project` (es el único proyecto registrado en Engram).
- `type`: `architecture` | `decision` | `bugfix` | `discovery` | `pattern` | `config`.
- `topic_key` estable por tema, con prefijo `chatbot/` (ej. `app-movil-ecomers/chatbot-nlu-busqueda`) y `mem_update` si el tema ya existe.
- Contenido con este formato:
  - **What**: qué se hizo, en una o dos frases.
  - **Why**: por qué (historia, bug, rendimiento).
  - **Where**: archivos o rutas afectadas.
  - **Learned**: hallazgos, riesgos y resultado de la verificación.
- Nunca guardar secretos, tokens ni datos privados.

### Bloque en curso (por si la sesión se corta)

- Al **empezar** cada bloque, guardar en Engram con `topic_key` `app-movil-ecomers/chatbot-en-curso` (el mismo siempre, `mem_update` si existe): fecha, repo, historia Jira, qué se va a hacer y archivos que se tocarán.
- Al **terminar** el bloque, actualizar esa misma observación a "sin bloque en curso" y guardar el resultado en su `topic_key` de tema como siempre.
- Al **iniciar la sesión**, si `chatbot-en-curso` no dice "sin bloque en curso", la sesión anterior se cortó: revisar `git status`, `git diff` y `git stash list`, correr la verificación, informar en máximo 5 líneas y continuar desde ahí. Nunca descartar esos cambios sin preguntar.

## Paso 2 — Cierre del día (solo cuando el usuario diga que terminó)

Hacer estas 3 cosas en orden y **detenerse**:

### 1. Verificación final y evidencia

Ejecutar la suite completa y actualizar la evidencia:

```powershell
deno test --allow-env supabase/functions/_shared
deno check supabase/functions/chatbot-webhook/index.ts
```

- Guardar la salida en `docs/informe-chatbot/evidencias/pruebas-deno.txt` (reemplazar el contenido, no acumular).
- Informar el resumen: aprobadas, fallidas y omitidas. Las integraciones Laravel opt-in no se ejecutan salvo pedido explícito.
- No desplegar a Supabase ni enviar mensajes reales de WhatsApp sin pedido explícito.

### 2. Informe diario en Markdown

Crear `docs/informes/AAAA-MM-DD.md` con:

```markdown
# Informe diario — AAAA-MM-DD

## Historias / Jira
- CHATBOT-0xx: estado y puntos.

## Qué se hizo
- Bloque 1: …
- Bloque 2: …

## Verificación
- deno test: X aprobadas, Y omitidas.
- deno check: sin errores.
- Prueba manual / conversación: resultado.

## Riesgos y pendientes
- …

## Próximo paso
- …
```

Copiar el informe y la evidencia de pruebas a `C:\Users\AREA DE SISTEMAS CM\Documents\contexto\cierres\AAAA-MM-DD\` como `informe-chatbot-AAAA-MM-DD.md` y `pruebas-deno-chatbot-AAAA-MM-DD.txt`. Es una copia: los originales se quedan en el repo.

### 3. Confirmación explícita del usuario

Mostrar el resumen de pruebas y el informe. **No subir nada a GitHub** hasta que el usuario confirme:
- que probó la conversación (o revisó la evidencia), y
- que no hay nada que cambiar en el informe.

## Paso 3 — Subir a GitHub (después de la confirmación)

1. `git status` y revisar que solo se suba lo previsto (nunca `.env`, `.env.local`, `supabase/.temp`).
2. `git add` de código, tests y docs; commit descriptivo en español.
3. `git push` a la rama `feature/...` actual. **Nunca a `main`.**
4. Pasar el enlace para que el usuario cree el Pull Request:
   `https://github.com/cmareasistemas28-droid/chatbot/pull/new/<rama>`
5. El usuario crea el PR. El agente **no fusiona, no etiqueta y no toca `main`**; la revisión es al día siguiente.

## Excepciones

- **Viernes**: además del cierre diario, preparar el informe semanal y la etiqueta `vX.Y`. Solo se crea la etiqueta después de que el usuario haya fusionado el PR.
- **Sábado**: demo. No iniciar cambios nuevos antes de la demo.
- Si el usuario pide un cierre exprés, mantener igual el orden: pruebas → informe → confirmación → push.

## Reglas de git

- No `force push`, no `reset --hard`, no borrar ramas sin pedido.
- No fusionar a `main` ni crear etiquetas por cuenta propia.
- Identidad configurada: `eldiguis <diguisbono12@gmail.com>`.
