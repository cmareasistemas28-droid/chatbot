import type { WhatsAppInteractive } from "./interactive-menu.ts";

export interface WhatsAppSender {
  sendText(to: string, body: string): Promise<void>;
  sendInteractive?(to: string, interactive: WhatsAppInteractive): Promise<void>;
}

export class WhatsAppCloudClient implements WhatsAppSender {
  private readonly accessToken: string;
  private readonly phoneNumberId: string;
  private readonly graphVersion: string;

  constructor(private readonly request: typeof fetch = fetch) {
    this.accessToken = Deno.env.get("WHATSAPP_ACCESS_TOKEN") ?? "";
    this.phoneNumberId = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID") ?? "";
    this.graphVersion = Deno.env.get("META_GRAPH_VERSION") ?? "";
  }

  async sendText(to: string, body: string): Promise<void> {
    await this.send(to, { type: "text", text: { preview_url: false, body } });
  }

  async sendInteractive(
    to: string,
    interactive: WhatsAppInteractive,
  ): Promise<void> {
    await this.send(to, { type: "interactive", interactive });
  }

  private async send(
    to: string,
    message: Record<string, unknown>,
  ): Promise<void> {
    if (!this.accessToken || !this.phoneNumberId || !this.graphVersion) {
      throw new Error(
        "Faltan WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID o META_GRAPH_VERSION",
      );
    }
    console.log("Intentando enviar respuesta a WhatsApp");
    const response = await this.request(
      `https://graph.facebook.com/${
        this.graphVersion.replace(/^\/+|\/+$/g, "")
      }/${this.phoneNumberId}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to,
          ...message,
        }),
      },
    );
    console.log("Estado de respuesta de WhatsApp:", response.status);
    if (!response.ok) {
      const details = await response.text();
      throw new Error(
        `WhatsApp Cloud API ${response.status}: ${details.slice(0, 500)}`,
      );
    }
  }
}
