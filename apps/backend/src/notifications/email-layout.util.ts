import type { EmailLocale } from './email-template-data';

export function escapeEmailHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface BrandedEmailOptions {
  locale?: EmailLocale;
  eyebrow?: string;
  title: string;
  subtitle?: string;
  /** Pre-escaped HTML paragraphs / lists / details. */
  bodyHtml: string;
  ctaLabel?: string;
  ctaUrl?: string;
  footerNote?: string;
  /** Optional accent color for header bar; defaults to Rendasua primary blue #0A4FB5. */
  accentColor?: string;
}

/**
 * Email-client safe (table-based, inline styles) HTML shell using Rendasua brand tokens:
 * primary #0A4FB5, navy #0B2E6F, CTA green #0B7A3B, gold #F5B91E, bg #FAF9F7,
 * text #0F172A / #64748B.
 */
export function renderBrandedEmailHtml(opts: BrandedEmailOptions): string {
  const locale = opts.locale ?? 'en';
  const year = new Date().getFullYear();
  const accent = opts.accentColor ?? '#0A4FB5';
  const eyebrowHtml = opts.eyebrow
    ? '<p style="margin:0 0 8px 0;font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#F5B91E;">' + escapeEmailHtml(opts.eyebrow) + '</p>'
    : '';
  const subtitleHtml = opts.subtitle
    ? '<p style="margin:8px 0 0 0;font-size:15px;line-height:1.5;color:#DBEAFE;">' + escapeEmailHtml(opts.subtitle) + '</p>'
    : '';
  const ctaHtml =
    opts.ctaLabel && opts.ctaUrl
      ? '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0 8px 0;"><tr><td align="center" bgcolor="#0B7A3B" style="border-radius:8px;background-color:#0B7A3B;"><a href="' + escapeEmailHtml(opts.ctaUrl) + '" target="_blank" style="display:inline-block;padding:13px 24px;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:15px;font-weight:600;color:#FFFFFF;text-decoration:none;border-radius:8px;">' + escapeEmailHtml(opts.ctaLabel) + '</a></td></tr></table>'
      : '';
  const signoff =
    locale === 'fr'
      ? 'Cordialement,<br />L’équipe Rendasua'
      : 'Best regards,<br />The Rendasua Team';
  const defaultFooter =
    locale === 'fr'
      ? '&copy; ' + year + ' Rendasua. Tous droits réservés. Ce message est automatique, merci de ne pas y répondre.'
      : '&copy; ' + year + ' Rendasua. All rights reserved. This is an automated message, please do not reply.';
  const footerText = opts.footerNote ? escapeEmailHtml(opts.footerNote) : defaultFooter;

  return [
    '<!DOCTYPE html>',
    '<html lang="' + locale + '">',
    '<head>',
    '  <meta charset="UTF-8" />',
    '  <meta name="viewport" content="width=device-width, initial-scale=1.0" />',
    '  <title>' + escapeEmailHtml(opts.title) + ' — Rendasua</title>',
    '</head>',
    '<body style="margin:0;padding:0;background-color:#FAF9F7;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#0F172A;">',
    '  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#FAF9F7" style="background-color:#FAF9F7;width:100%;">',
    '    <tr><td align="center" style="padding:24px 12px;">',
    '      <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background-color:#FFFFFF;border-radius:12px;overflow:hidden;border:1px solid #E2E8F0;">',
    '        <tr><td style="height:4px;background-color:' + accent + ';font-size:0;line-height:0;">&nbsp;</td></tr>',
    '        <tr><td bgcolor="#0B2E6F" style="background-color:#0B2E6F;padding:28px 28px 24px 28px;">' + eyebrowHtml + '<h1 style="margin:0;font-size:22px;line-height:1.3;font-weight:700;color:#FFFFFF;">' + escapeEmailHtml(opts.title) + '</h1>' + subtitleHtml + '</td></tr>',
    '        <tr><td style="padding:28px;font-size:15px;line-height:1.6;color:#0F172A;">' + opts.bodyHtml + ctaHtml + '<p style="margin:24px 0 0 0;font-size:14px;line-height:1.5;color:#64748B;">' + signoff + '</p></td></tr>',
    '        <tr><td bgcolor="#F8FAFC" style="background-color:#F8FAFC;padding:18px 28px;border-top:1px solid #E2E8F0;text-align:center;font-size:12px;line-height:1.5;color:#64748B;">' + footerText + '</td></tr>',
    '      </table>',
    '    </td></tr>',
    '  </table>',
    '</body>',
    '</html>',
  ].join('\n');
}
