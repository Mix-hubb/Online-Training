// In-app notifications.
import { prisma, type Tx } from '../db.js';

export async function notify(userId: string, text: string, link?: string, tx: Tx = prisma) {
  await tx.notification.create({ data: { userId, text, link: link ?? null } });
}

/** Same notification for every active admin (instructor applications, courses sent for review). */
export async function notifyAdmins(text: string, link?: string, tx: Tx = prisma) {
  const admins = await tx.user.findMany({ where: { role: 'ADMIN', status: 'ACTIVE' }, select: { id: true } });
  if (admins.length) await tx.notification.createMany({ data: admins.map((a) => ({ userId: a.id, text, link: link ?? null })) });
}
