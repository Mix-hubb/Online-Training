// Mails decided inside a database transaction go out only after it commits (2026-12-02).
// A rolled-back transaction sends nothing; a failed mail never undoes the transaction (sendMailSafe logs it).
// Sending does not hold up the response: a slow or failing provider never delays a payment or a grade.
import { prisma, type Tx } from '../db.js';
import { config } from '../config.js';
import { sendMailSafe, type MailInput } from '../mail.js';

const queues = new WeakMap<object, MailInput[]>();

/** Sends now, without waiting for the provider. */
export function sendMailLater(mail: MailInput) {
  void sendMailSafe(mail);
}

/** prisma.$transaction that sends the mails queued with mailAfterCommit once it has committed. */
export async function transactionWithMail<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  let mails: MailInput[] = [];
  const result = await prisma.$transaction(async (tx) => {
    mails = [];
    queues.set(tx, mails);
    return fn(tx);
  });
  for (const m of mails) sendMailLater(m);
  return result;
}

/** Queues a mail on the transaction (started with transactionWithMail); outside a transaction it is sent now. */
export function mailAfterCommit(tx: Tx, mail: MailInput) {
  const q = queues.get(tx);
  if (q) return void q.push(mail);
  if (tx === prisma) return sendMailLater(mail);
  // A plain prisma.$transaction: the caller must use transactionWithMail. Tests fail loudly; production still sends.
  if (config.isTest) throw new Error('mailAfterCommit: start the transaction with transactionWithMail');
  console.error(`[mail] queued outside transactionWithMail, sent now: subject="${mail.subject}"`);
  sendMailLater(mail);
}

/** The user's address for a mail, or null for a missing or banned account. */
export async function mailAddressOf(tx: Tx, userId: string): Promise<string | null> {
  const u = await tx.user.findUnique({ where: { id: userId }, select: { email: true, status: true } });
  return u && u.status === 'ACTIVE' ? u.email : null;
}
