import nodemailer from 'nodemailer';

export interface EmailSendResult {
  sent: boolean;
  configured: boolean;
  provider: 'resend' | 'smtp' | 'none';
  error?: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function isEmailProviderConfigured(): { configured: boolean; provider: 'resend' | 'smtp' | 'none' } {
  if (process.env.RESEND_API_KEY) {
    return { configured: true, provider: 'resend' };
  }
  if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
    return { configured: true, provider: 'smtp' };
  }
  return { configured: false, provider: 'none' };
}

export async function sendEmail(params: {
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<EmailSendResult> {
  const { to, subject, html, text } = params;

  if (process.env.RESEND_API_KEY) {
    const from = process.env.EMAIL_FROM || process.env.SMTP_FROM || 'CLOUW <onboarding@resend.dev>';
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ from, to: [to], subject, html, text }),
      });
      if (!response.ok) {
        const errBody = await response.text();
        return {
          sent: false,
          configured: true,
          provider: 'resend',
          error: `Resend respondió ${response.status}: ${errBody.slice(0, 180)}`,
        };
      }
      return { sent: true, configured: true, provider: 'resend' };
    } catch (err: any) {
      return {
        sent: false,
        configured: true,
        provider: 'resend',
        error: err?.message || 'Error al conectar con Resend.',
      };
    }
  }

  if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
    const port = Number(process.env.SMTP_PORT || 587);
    const from = process.env.SMTP_FROM || process.env.EMAIL_FROM || process.env.SMTP_USER;
    try {
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port,
        secure: port === 465,
        auth: {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASS,
        },
      });
      await transporter.sendMail({ from, to, subject, text, html });
      return { sent: true, configured: true, provider: 'smtp' };
    } catch (err: any) {
      return {
        sent: false,
        configured: true,
        provider: 'smtp',
        error: err?.message || 'Error al enviar correo por SMTP.',
      };
    }
  }

  return {
    sent: false,
    configured: false,
    provider: 'none',
    error: 'No hay proveedor de correo configurado. Configura RESEND_API_KEY o SMTP_HOST/SMTP_USER/SMTP_PASS en las variables de entorno.',
  };
}

export async function sendInviteCodeEmail(to: string, code: string, usernameHint?: string): Promise<EmailSendResult> {
  const safeCode = escapeHtml(code);
  const safeUser = usernameHint ? escapeHtml(usernameHint) : '';
  const appUrl = process.env.APP_URL || '';
  const greeting = safeUser ? `Hola @${safeUser},` : 'Hola,';

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 520px; margin: 0 auto; padding: 32px 24px; background: #F7F5FC; color: #1B1829; border-radius: 16px;">
      <h1 style="font-family: Georgia, serif; font-style: italic; font-size: 32px; margin: 0 0 4px; color: #4A3F7A;">CLOUW</h1>
      <p style="font-size: 11px; letter-spacing: 2px; color: #6E678A; margin: 0 0 24px;">YOUR WORLD, YOUR SPACE</p>
      <p style="font-size: 15px; line-height: 1.6;">${greeting}</p>
      <p style="font-size: 15px; line-height: 1.6;">Tu invitación a <strong>CLOUW</strong> está lista. Utiliza este código único para completar tu registro:</p>
      <div style="margin: 24px 0; padding: 18px; background: #FFFFFF; border: 1px solid #DCD6F2; border-radius: 12px; text-align: center;">
        <span style="font-family: monospace; font-size: 22px; font-weight: 700; letter-spacing: 2px; color: #4A3F7A;">${safeCode}</span>
      </div>
      ${appUrl ? `<p style="font-size: 14px;"><a href="${escapeHtml(appUrl)}" style="color: #5B8FD9;">Abrir CLOUW</a></p>` : ''}
      <p style="font-size: 12px; color: #7C7498; margin-top: 24px;">Si no solicitaste acceso a CLOUW, puedes ignorar este mensaje.</p>
    </div>
  `;
  const text = `${greeting}\n\nTu código de invitación a CLOUW es: ${code}\n${appUrl ? `Ingresa en: ${appUrl}` : ''}`;

  return sendEmail({
    to,
    subject: 'Tu código de invitación para CLOUW',
    html,
    text,
  });
}

export async function sendPasswordResetEmail(to: string, token: string, username: string): Promise<EmailSendResult> {
  const safeToken = escapeHtml(token);
  const safeUser = escapeHtml(username);

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 520px; margin: 0 auto; padding: 32px 24px; background: #F7F5FC; color: #1B1829; border-radius: 16px;">
      <h1 style="font-family: Georgia, serif; font-style: italic; font-size: 32px; margin: 0 0 4px; color: #4A3F7A;">CLOUW</h1>
      <p style="font-size: 11px; letter-spacing: 2px; color: #6E678A; margin: 0 0 24px;">YOUR WORLD, YOUR SPACE</p>
      <p style="font-size: 15px; line-height: 1.6;">Hola @${safeUser},</p>
      <p style="font-size: 15px; line-height: 1.6;">Recibimos una solicitud para restablecer tu contraseña. Usa el siguiente código de recuperación (válido por 30 minutos):</p>
      <div style="margin: 24px 0; padding: 18px; background: #FFFFFF; border: 1px solid #DCD6F2; border-radius: 12px; text-align: center;">
        <span style="font-family: monospace; font-size: 20px; font-weight: 700; letter-spacing: 2px; color: #4A3F7A;">${safeToken}</span>
      </div>
      <p style="font-size: 12px; color: #7C7498;">Si no solicitaste este cambio, ignora este correo.</p>
    </div>
  `;
  const text = `Hola @${username},\n\nTu código para restablecer tu contraseña en CLOUW es: ${token}\nVálido por 30 minutos.`;

  return sendEmail({
    to,
    subject: 'Recuperación de contraseña en CLOUW',
    html,
    text,
  });
}
