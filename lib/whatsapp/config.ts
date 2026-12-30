// WhatsApp Cloud API (Meta) configuration, read from env at runtime.

export type WhatsAppEvent = 'approval' | 'rejection';

/** Template name per event; override with env vars. */
export const TEMPLATE_ENV: Record<WhatsAppEvent, [string, string]> = {
  approval: ['WHATSAPP_TEMPLATE_APPROVAL', 'ee_application_approved'],
  rejection: ['WHATSAPP_TEMPLATE_REJECTION', 'ee_application_needs_fix'],
};

export function getTemplateName(event: WhatsAppEvent) {
  const [envName, fallback] = TEMPLATE_ENV[event];
  return process.env[envName] || fallback;
}

export function getWhatsAppConfig() {
  const token = process.env.WHATSAPP_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  return {
    token,
    phoneNumberId,
    language: process.env.WHATSAPP_TEMPLATE_LANG || 'en',
    apiVersion: process.env.WHATSAPP_API_VERSION || 'v21.0',
    configured: Boolean(token && phoneNumberId),
  };
}
