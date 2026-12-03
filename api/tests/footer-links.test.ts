// Footer contact links (Admin > Landing page): only real web links of known platforms are saved.
import { beforeEach, describe, expect, it } from 'vitest';
import { as, makeUser, prisma, resetDb } from './helpers.js';

beforeEach(resetDb);

describe('footer contact links', () => {
  it('saves http(s) links and refuses scripts, unknown platforms and too many links', async () => {
    const admin = await makeUser('ADMIN');
    const save = (links: unknown[]) => as(admin.id).put('/admin/landing').send({ sections: [{ key: 'footer', content: { phone: '+66 2 123 4567', links }, isVisible: true, order: 9 }] });
    const ok = { platform: 'line', label: 'Chat', url: 'https://line.me/ti/p/example' };
    expect((await save([ok])).status).toBe(200);
    expect((await prisma.landingSection.findUniqueOrThrow({ where: { key: 'footer' } })).content).toMatchObject({ links: [ok] });
    const hidden = { ...ok, platform: 'x', visible: false };
    expect((await save([ok, hidden])).status).toBe(200);
    expect((await as(admin.id).get('/admin/landing')).body.find((s: { key: string }) => s.key === 'footer').content.links).toHaveLength(2);
    expect((await as(admin.id).get('/landing')).body.sections.footer.content.links).toEqual([{ ...ok, visible: true }]);
    expect((await save([{ ...ok, url: 'javascript:alert(1)' }])).status).toBe(400);
    expect((await save([{ ...ok, platform: 'nope' }])).status).toBe(400);
    expect((await save(Array(13).fill(ok))).status).toBe(400);
  });
});
