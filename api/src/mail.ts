// Mail sender: Resend when RESEND_API_KEY is set, otherwise logs to the console (dev).
// Every mail has a plain-text and an HTML version. MAIL_FROM must use a domain verified in Resend.
import { Resend } from 'resend';
import { config } from './config.js';

// Tests never reach the real provider, even when .env has a key.
const resend = config.RESEND_API_KEY && !config.isTest ? new Resend(config.RESEND_API_KEY) : null;

export interface MailInput {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

/** Last mails, kept in memory for tests and local debugging. */
export const sentMails: MailInput[] = [];

/** Test hook: make the next sends fail, to check how callers handle a provider error. */
export const mailTest = { failNext: 0 };

export class MailError extends Error {}

/** Counts since the process started, for the admin System status page (2026-12-01). */
export const mailStats = { sent: 0, failed: 0, lastFailedAt: null as string | null };

/** Sends one mail. Throws MailError when the provider refuses it (Resend returns errors, it does not throw). */
export async function sendMail(input: MailInput): Promise<void> {
  try {
    await deliver(input);
    mailStats.sent++;
  } catch (e) {
    mailStats.failed++;
    mailStats.lastFailedAt = new Date().toISOString();
    throw e;
  }
}

async function deliver(input: MailInput): Promise<void> {
  if (mailTest.failNext > 0) {
    mailTest.failNext--;
    throw new MailError('Simulated mail failure');
  }
  sentMails.push(input);
  if (sentMails.length > 50) sentMails.shift();
  if (!resend) {
    if (!config.isTest) console.log(`[mail] to=${input.to} subject="${input.subject}"\n${input.text}\n`);
    return;
  }
  let result: Awaited<ReturnType<typeof resend.emails.send>>;
  try {
    result = await resend.emails.send({ from: config.MAIL_FROM, to: input.to, subject: input.subject, text: input.text, html: input.html });
  } catch (e) {
    throw new MailError(`Resend request failed: ${(e as Error).message}`);
  }
  if (result.error) throw new MailError(`Resend refused the mail: ${result.error.name}: ${result.error.message}`);
}

/**
 * Sends a mail but never fails the request: the error is logged with the subject (never the link or token).
 * Used where the response must not reveal whether an account exists, and after a user row was already created.
 */
export async function sendMailSafe(input: MailInput): Promise<boolean> {
  try {
    await sendMail(input);
    return true;
  } catch (e) {
    console.error(`[mail] failed subject="${input.subject}":`, (e as Error).message);
    return false;
  }
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Simple, email-client-safe layout (tables + inline styles), white and blue like the site. */
function layout(o: { heading: string; intro: string; rows?: [string, string][]; button: string; link: string; note: string }) {
  const rows = o.rows?.length
    ? `<tr><td style="padding:16px 28px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #DCE5EF;font-size:14px">${o.rows
        .map(([k, v]) => `<tr><td style="padding:8px 12px 8px 0;color:#5B6B7F;border-bottom:1px solid #DCE5EF;white-space:nowrap;vertical-align:top">${esc(k)}</td><td style="padding:8px 0;border-bottom:1px solid #DCE5EF;font-weight:bold;word-break:break-word">${esc(v)}</td></tr>`)
        .join('')}</table></td></tr>`
    : '';
  return `<!doctype html>
<html><body style="margin:0;padding:0;background:#F4F7FB;font-family:Arial,Helvetica,sans-serif;color:#14213D">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F4F7FB;padding:32px 12px">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#FFFFFF;border:1px solid #DCE5EF;border-radius:6px">
<tr><td style="padding:24px 28px 0;font-size:15px;font-weight:bold;color:#1F6FB8">Online Training</td></tr>
<tr><td style="padding:16px 28px 0;font-size:20px;font-weight:bold">${esc(o.heading)}</td></tr>
<tr><td style="padding:12px 28px 0;font-size:15px;line-height:1.5;color:#3A4B5F">${esc(o.intro)}</td></tr>
${rows}
<tr><td style="padding:24px 28px">
<a href="${esc(o.link)}" style="display:inline-block;background:#1F6FB8;color:#FFFFFF;text-decoration:none;font-weight:bold;font-size:15px;padding:12px 22px;border-radius:4px">${esc(o.button)}</a>
</td></tr>
<tr><td style="padding:0 28px;font-size:13px;line-height:1.5;color:#5B6B7F">If the button does not work, copy this link into your browser:<br><a href="${esc(o.link)}" style="color:#1F6FB8;word-break:break-all">${esc(o.link)}</a></td></tr>
<tr><td style="padding:16px 28px 24px;font-size:13px;line-height:1.5;color:#5B6B7F">${esc(o.note)}</td></tr>
</table>
</td></tr></table>
</body></html>`;
}

export function verifyEmailMail(to: string, link: string): MailInput {
  return {
    to,
    subject: 'Verify your email for Online Training',
    text: `Welcome to Online Training.\n\nOpen this link to verify your email:\n${link}\n\nThe link works for 24 hours.`,
    html: layout({
      heading: 'Verify your email',
      intro: 'Welcome to Online Training. Confirm your email address to start learning.',
      button: 'Verify email',
      link,
      note: 'The link works for 24 hours. If you did not sign up, you can ignore this email.',
    }),
  };
}

export function resetPasswordMail(to: string, link: string): MailInput {
  return {
    to,
    subject: 'Reset your Online Training password',
    text: `We got a request to reset your password.\n\nOpen this link to choose a new one:\n${link}\n\nThe link works for 1 hour. If you did not ask for this, ignore this email.`,
    html: layout({
      heading: 'Reset your password',
      intro: 'We got a request to reset the password for your Online Training account.',
      button: 'Choose a new password',
      link,
      note: 'The link works for 1 hour and only once. If you did not ask for this, ignore this email: your password stays the same.',
    }),
  };
}

export function passwordChangedMail(to: string): MailInput {
  const link = `${config.WEB_URL}/forgot-password`;
  return {
    to,
    subject: 'Your Online Training password was changed',
    text: `The password for your Online Training account was just changed.\n\nIf this was not you, reset it now:\n${link}`,
    html: layout({
      heading: 'Your password was changed',
      intro: 'The password for your Online Training account was just changed.',
      button: 'This was not me: reset it',
      link,
      note: 'If you made this change, there is nothing else to do.',
    }),
  };
}

// Payment, enrolment, certificate and payout mails (2026-12-02). Each one matches an in-app notification.

const METHOD: Record<string, string> = { card: 'Card', promptpay: 'PromptPay', bank: 'Bank transfer', usdt: 'USDT transfer' };
const day = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const textRows = (rows: [string, string][]) => rows.map(([k, v]) => `${k}: ${v}`).join('\n');

export interface ReceiptInfo {
  course: string;
  amount: string;
  method: string | null;
  orderId: string;
  paidAt: Date;
  learnLink: string;
  ordersLink: string;
  /** Card / PromptPay receipt from Stripe, when there is one. */
  receiptUrl: string | null;
}

/** Receipt for every paid order (card, PromptPay, confirmed bank or USDT slip). Card and PromptPay also: "you are enrolled". */
export function receiptMail(to: string, r: ReceiptInfo): MailInput {
  const bank = r.method === 'bank' || r.method === 'usdt'; // checked by our team from a slip
  const rows: [string, string][] = [
    ['Course', r.course],
    ['Amount paid', r.amount],
    ['Payment method', METHOD[r.method ?? ''] ?? 'Online payment'],
    ['Paid on', day(r.paidAt)],
    ['Order number', r.orderId],
  ];
  const intro = bank
    ? `We checked your transfer and your payment for "${r.course}" is confirmed. Thank you.`
    : `Thank you for your payment. You are now enrolled in "${r.course}".`;
  const note = [
    r.receiptUrl ? `Card receipt: ${r.receiptUrl}` : '',
    `All your orders are on ${r.ordersLink}. Keep this email as your receipt.`,
  ]
    .filter(Boolean)
    .join(' ');
  return {
    to,
    subject: bank ? `Payment confirmed: ${r.course}` : `Receipt for ${r.course}`,
    text: `${intro}\n\n${textRows(rows)}\n\nStart learning:\n${r.learnLink}\n\n${note}`,
    html: layout({ heading: bank ? 'Your payment is confirmed' : 'Payment received', intro, rows, button: 'Start learning', link: r.learnLink, note }),
  };
}

/** Bank or USDT transfer slip not accepted: the reason and a link to send a new slip. */
export function slipRejectedMail(to: string, r: { course: string; amount: string; reason: string; link: string; courseClosed: boolean }): MailInput {
  const rows: [string, string][] = [
    ['Course', r.course],
    ['Amount', r.amount],
    ['Reason', r.reason],
  ];
  const intro = `We could not accept your transfer slip for "${r.course}".${r.courseClosed ? ' The course is closed until you send a correct slip. Your progress is saved.' : ''}`;
  const note = 'Upload a new slip from the same page, or cancel the transfer and choose another payment method.';
  return {
    to,
    subject: `Transfer slip not accepted: ${r.course}`,
    text: `${intro}\n\n${textRows(rows)}\n\nSend a new slip:\n${r.link}\n\n${note}`,
    html: layout({ heading: 'Your transfer slip was not accepted', intro, rows, button: 'Send a new slip', link: r.link, note }),
  };
}

/** Free course enrolment (paid courses get receiptMail instead). */
export function enrolledMail(to: string, r: { course: string; link: string }): MailInput {
  const intro = `You are enrolled in "${r.course}". Watch the lessons in order, then take the test to get your certificate.`;
  const note = 'Your courses are always on the My learning page.';
  return {
    to,
    subject: `You are enrolled: ${r.course}`,
    text: `${intro}\n\nStart learning:\n${r.link}\n\n${note}`,
    html: layout({ heading: 'You are enrolled', intro, button: 'Start learning', link: r.link, note }),
  };
}

/** Passed the test: certificate number, where to download it, and the public check link. */
export function certificateMail(to: string, r: { course: string; number: string; link: string; verifyLink: string; issuedAt: Date }): MailInput {
  const rows: [string, string][] = [
    ['Course', r.course],
    ['Certificate number', r.number],
    ['Issued on', day(r.issuedAt)],
  ];
  const intro = `Congratulations, you passed "${r.course}". Your certificate is ready to download.`;
  const note = `Anyone can check that your certificate is real at ${r.verifyLink}`;
  return {
    to,
    subject: `Your certificate for ${r.course}`,
    text: `${intro}\n\n${textRows(rows)}\n\nDownload it:\n${r.link}\n\n${note}`,
    html: layout({ heading: 'Your certificate is ready', intro, rows, button: 'Download certificate', link: r.link, note }),
  };
}

/** A payout to an instructor or partner was recorded. */
export function payoutMail(
  to: string,
  r: { name: string; amount: string; paidAt: Date; period: string | null; reference: string | null; link: string },
): MailInput {
  const rows: [string, string][] = [['Amount', r.amount], ['Paid on', day(r.paidAt)]];
  if (r.period) rows.push(['Period', r.period]);
  if (r.reference) rows.push(['Transfer reference', r.reference]);
  const intro = `We sent a payout to ${r.name}. It can take a few working days to reach your account.`;
  const note = 'The sales it covers, and the transfer slip once we add it, are on your earnings page.';
  return {
    to,
    subject: `Payout sent: ${r.amount}`,
    text: `${intro}\n\n${textRows(rows)}\n\nSee the details:\n${r.link}\n\n${note}`,
    html: layout({ heading: 'Payout sent', intro, rows, button: 'See earnings', link: r.link, note }),
  };
}

/** Instructor application approved: the instructor tools are open. */
export function instructorApprovedMail(to: string, r: { name: string; link: string }): MailInput {
  const intro = `Hi ${r.name}, your instructor application is approved. You can create your first course now.`;
  const note = 'Courses go to an admin for a check before they are published.';
  return {
    to,
    subject: 'Your instructor account is approved',
    text: `${intro}\n\nOpen your instructor area:\n${r.link}\n\n${note}`,
    html: layout({ heading: 'You are approved', intro, button: 'Create a course', link: r.link, note }),
  };
}

/** Instructor application turned down: the admin's reason and where to fix and send it again. */
export function instructorRejectedMail(to: string, r: { name: string; reason: string; link: string }): MailInput {
  const rows: [string, string][] = [['Reason', r.reason]];
  const intro = `Hi ${r.name}, your instructor application needs changes before we can approve it.`;
  const note = 'Update your profile or documents, then send the application again from the same page.';
  return {
    to,
    subject: 'Your instructor application needs changes',
    text: `${intro}\n\n${textRows(rows)}\n\nUpdate your application:\n${r.link}\n\n${note}`,
    html: layout({ heading: 'Your application needs changes', intro, rows, button: 'Update application', link: r.link, note }),
  };
}

export const mailDay = day;
