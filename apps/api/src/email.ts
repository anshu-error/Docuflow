type ResendSettings = {
  apiKey: string;
  from: string;
};

class ResendApiError extends Error {
  readonly code: string;

  constructor(status: number) {
    super(`Resend email request failed with HTTP ${status}.`);
    this.name = 'ResendApiError';
    this.code = `RESEND_HTTP_${status}`;
  }
}

function getResendSettings(): ResendSettings | null {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.RESEND_FROM?.trim();
  if (!apiKey || !from) return null;
  return { apiKey, from };
}

export function isPasswordResetEmailConfigured(): boolean {
  return getResendSettings() !== null;
}

export async function sendPasswordResetEmail(to: string, resetUrl: string): Promise<void> {
  const settings = getResendSettings();
  if (!settings) {
    throw new Error('RESEND_API_KEY and RESEND_FROM must be configured for password reset email.');
  }

  const htmlEscapes: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  };
  const escapedResetUrl = resetUrl.replace(/[&<>"']/g, (character) => htmlEscapes[character]);
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${settings.apiKey}`,
      'Content-Type': 'application/json',
    },
    signal: AbortSignal.timeout(10_000),
    body: JSON.stringify({
      from: settings.from,
      to,
      subject: 'Reset your DocuFlow password',
      text: `Use this link to reset your DocuFlow password. It expires in 30 minutes:\n\n${resetUrl}\n\nIf you did not request this, you can ignore this email.`,
      html: `<p>Use this link to reset your DocuFlow password. It expires in 30 minutes:</p><p><a href="${escapedResetUrl}">Reset password</a></p><p>If you did not request this, you can ignore this email.</p>`,
    }),
  });
  await response.text();
  if (!response.ok) throw new ResendApiError(response.status);
}
