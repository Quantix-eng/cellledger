// Decides whether e-mail sending is allowed, from the environment only. Pure: unit-tested.
// Sending stays OFF unless MAIL_ENABLED=1 is set on the server. Until a sender domain is verified
// in Resend, nothing must leave the site, not even test sends.
//
// User decision 2026-12-13: CellLedger never sends e-mail itself. The reviewer prepares a draft,
// copies it and sends it from their own mailbox. SENDING_DISABLED overrides every variable below
// (mailConfig in ./resend.ts and POST /api/admin/send both check it). Kept as code, not an env
// variable, so a deployment setting cannot switch sending back on by mistake.
export const SENDING_DISABLED = true;
export type MailPolicy = {
  enabled: boolean; // MAIL_ENABLED=1: the server may send at all
  ready: boolean; // enabled, with a Resend key and a sender address
  live: boolean; // enabled and MAIL_LIVE=1: messages go to the authors, not the test inbox
  from: string | null;
  testRecipient: string; // where test-mode sends go (MAIL_TEST_RECIPIENT, default Resend's test inbox)
  replyTo: string | null;
  signature: string;
};

export function sendPolicy(env: Record<string, string | undefined>): MailPolicy {
  const enabled = env.MAIL_ENABLED === "1";
  const from = env.MAIL_FROM || null;
  const keyed = Boolean(env.RESEND_API_KEY && from);
  return {
    enabled,
    ready: enabled && keyed,
    live: enabled && env.MAIL_LIVE === "1",
    from,
    testRecipient: env.MAIL_TEST_RECIPIENT?.trim() || "delivered@resend.dev",
    replyTo: env.MAIL_REPLY_TO || null,
    signature: env.MAIL_SIGNATURE || "The CellLedger team",
  };
}
