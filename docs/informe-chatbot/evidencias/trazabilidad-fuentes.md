# Trazabilidad de afirmaciones al código

Las líneas corresponden al inventario SHA-256 entregado. No se reproducen valores de secretos.

| Fuente | Ruta relativa | Localizadores verificados |
| --- | --- | --- |
| C01 | `supabase/functions/chatbot-webhook/index.ts` | Deno.serve (línea 31); function verificationResponse (línea 21); const isMetaRequest (línea 44) |
| C02 | `supabase/functions/_shared/whatsapp/meta-webhook.ts` | export async function verifyMetaSignature (línea 61); export function extractIncomingTextMessages (línea 92) |
| C03 | `supabase/functions/_shared/whatsapp/whatsapp-handler.ts` | export async function handleWhatsAppPost (línea 16); export async function processWhatsAppEvent (línea 53) |
| C04 | `supabase/functions/_shared/whatsapp/whatsapp-event-store.ts` | export class SupabaseWhatsAppEventStore (línea 62); async claim( (línea 28); export function createWhatsAppEventStore (línea 168) |
| C05 | `supabase/functions/_shared/whatsapp/whatsapp-client.ts` | export class WhatsAppCloudClient (línea 8); private async send( (línea 30) |
| C06 | `supabase/functions/_shared/whatsapp/interactive-menu.ts` | export function interactiveCommand (línea 25); export function createInteractiveMenu (línea 40) |
| C07 | `supabase/functions/_shared/conversation/chatbot-service.ts` | export class ChatbotService (línea 82); async respond( (línea 93); private async respondToMessage (línea 101) |
| C08 | `supabase/functions/_shared/conversation/catalog-nlu.ts` | export class CatalogNlu (línea 104); private async selectCategory (línea 495) |
| C09 | `supabase/functions/_shared/nlu/catalog-search.ts` | export function nameTokenSimilarity (línea 86); export function searchProducts (línea 221) |
| C10 | `supabase/functions/_shared/nlu/intent-detector.ts` | export function detectIntent (línea 75) |
| C11 | `supabase/functions/_shared/nlu/normalizer.ts` | export function normalizeText (línea 3); export function editDistance (línea 31) |
| C12 | `supabase/functions/_shared/nlu/synonyms.ts` | export const SEARCH_CONFIG (línea 345) |
| C13 | `supabase/functions/_shared/api/ecommerce-api.ts` | export class EcommerceApi (línea 30); getCategories() (línea 109); private async fetchData (línea 157) |
| C14 | `supabase/functions/_shared/conversation/context-store.ts` | export class SupabaseContextStore (línea 20); async get( (línea 28); async save( (línea 44) |
| C15 | `supabase/functions/_shared/conversation/payment-flow.ts` | function receiptMenu (línea 33); function purchaseTracking (línea 56); export function handlePaymentFlow (línea 70) |
| C16 | `supabase/functions/_shared/conversation/order-flow.ts` | export async function handleOrderFlow (línea 32) |
| C17 | `supabase/functions/_shared/api/orders-api.ts` | export class ExampleOrderSource (línea 9); export function createOrderSource (línea 32) |
| C18 | `supabase/functions/_shared/types.ts` | export interface ConversationContext (línea 66); export interface CustomerOrder (línea 94) |
| C19 | `supabase/functions/_shared/supabase-env.ts` | export function getSupabaseServerKey (línea 22) |
| C20 | `supabase/functions/_shared/performance-log.ts` | export async function timeOperation (línea 12) |
| C21 | `supabase/migrations/20261102000000_create_conversation_context.sql` | create table (línea 1); enable row level security (línea 8) |
| C22 | `supabase/migrations/20261102001000_create_whatsapp_webhook_events.sql` | create table (línea 1); create index (línea 16); enable row level security (línea 19) |
| C23 | `supabase/config.toml` | [api] (línea 7); [db] (línea 32); [edge_runtime] (línea 376); [functions.chatbot-webhook] (línea 418) |
| C24 | `supabase/functions/.env.example` | ECOMMERCE_API_BASE_URL (línea 17); WHATSAPP_ACCESS_TOKEN (línea 8); ORDER_LOOKUP_MODE (línea 25) |
| C25 | `deno.lock` | "version" (línea 2) |
| C26 | `package-lock.json` | "version" (línea 3) |
