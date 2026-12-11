// Las claves VAPID mal pegadas no tienen que dar "Error interno".
const webpush = require('web-push');

function load(env) {
  jest.resetModules();
  Object.assign(process.env, env);
  return require('../../src/services/pushService');
}
const fakePrisma = (subs = []) => ({
  pushSubscription: {
    findMany: async () => subs,
    delete: jest.fn(async () => ({})),
  },
});

describe('pushService', () => {
  const keys = webpush.generateVAPIDKeys();
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
    jest.restoreAllMocks();
  });

  test('acepta claves con comillas, espacios o relleno y un subject sin mailto', async () => {
    const push = load({
      VAPID_PUBLIC_KEY: ` "${keys.publicKey}=" `,
      VAPID_PRIVATE_KEY: `'${keys.privateKey}'`,
      VAPID_SUBJECT: 'vos@gmail.com',
    });
    const s = await push.status({ pushSubscription: { count: async () => 0 } }, 'u');
    expect(s.publicKey).toBe(keys.publicKey);
    // Sin dispositivos: 400 con explicación, no 500.
    await expect(push.test(fakePrisma(), 'u')).rejects.toMatchObject({ statusCode: 400 });
  });

  test('suscripción con otras claves: se borra y pide volver a activar', async () => {
    const webpush2 = require('web-push');
    const push = load({ VAPID_PUBLIC_KEY: keys.publicKey, VAPID_PRIVATE_KEY: keys.privateKey, VAPID_SUBJECT: 'mailto:vos@gmail.com' });
    jest.spyOn(require('web-push'), 'sendNotification').mockRejectedValue(Object.assign(new Error('x'), { statusCode: 403 }));
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const prisma = fakePrisma([{ id: 's1', endpoint: 'https://e', p256dh: 'p', auth: 'a' }]);
    await expect(push.test(prisma, 'u')).rejects.toMatchObject({ statusCode: 409 });
    expect(prisma.pushSubscription.delete).toHaveBeenCalled();
    expect(webpush2).toBeTruthy();
  });

  test('claves inválidas: mensaje claro', async () => {
    const push = load({ VAPID_PUBLIC_KEY: 'abc', VAPID_PRIVATE_KEY: 'def' });
    jest.spyOn(console, 'error').mockImplementation(() => {});
    await expect(push.test(fakePrisma(), 'u')).rejects.toThrow(/claves de notificaciones/);
  });
});
