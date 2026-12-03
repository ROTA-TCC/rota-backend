import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as schema from '../../drizzle/schema';
import { SessionRepository } from './session.repository';

describe('SessionRepository', () => {
  let repository: SessionRepository;
  let select: jest.Mock;
  let from: jest.Mock;
  let leftJoin: jest.Mock;
  let selectWhere: jest.Mock;
  let insert: jest.Mock;
  let values: jest.Mock;
  let returning: jest.Mock;
  let update: jest.Mock;
  let set: jest.Mock;
  let updateWhere: jest.Mock;
  let deleteRows: jest.Mock;
  let deleteWhere: jest.Mock;

  beforeEach(() => {
    selectWhere = jest.fn().mockResolvedValue([]);
    leftJoin = jest.fn(() => ({ where: selectWhere }));
    from = jest.fn(() => ({ leftJoin }));
    select = jest.fn(() => ({ from }));

    returning = jest.fn().mockResolvedValue([]);
    values = jest.fn(() => ({ returning }));
    insert = jest.fn(() => ({ values }));

    updateWhere = jest.fn(() => ({ returning }));
    set = jest.fn(() => ({ where: updateWhere }));
    update = jest.fn(() => ({ set }));

    deleteWhere = jest.fn().mockResolvedValue(undefined);
    deleteRows = jest.fn(() => ({ where: deleteWhere }));

    const db = {
      select,
      insert,
      update,
      delete: deleteRows,
    } as unknown as NodePgDatabase<typeof schema>;

    repository = new SessionRepository(db);
  });

  it('cria uma sessão', async () => {
    const data = {
      userId: 'u1',
      refreshToken: 'r1',
      ipAddress: '127.0.0.1',
      userAgent: 'ua',
      expiresAt: new Date(),
    };
    const created = { id: 's1', ...data };
    returning.mockResolvedValueOnce([created]);

    await expect(repository.create(data)).resolves.toEqual(created);
    expect(insert).toHaveBeenCalledWith(schema.sessions);
    expect(values).toHaveBeenCalledWith(data);
  });

  it('busca sessão com usuário pelo refresh token', async () => {
    const session = {
      id: 's1',
      userId: 'u1',
      refreshToken: 'r1',
      user: { id: 'u1', email: 'user@example.com' },
    };
    selectWhere.mockResolvedValueOnce([session]);

    await expect(repository.findUniqueWithUser('r1')).resolves.toEqual(session);
    expect(from).toHaveBeenCalledWith(schema.sessions);
    expect(leftJoin).toHaveBeenCalledWith(schema.users, expect.anything());
    expect(selectWhere).toHaveBeenCalled();
  });

  it('atualiza uma sessão', async () => {
    const id = 's1';
    const data = { refreshToken: 'r2', expiresAt: new Date() };
    const updated = { id, ...data };
    returning.mockResolvedValueOnce([updated]);

    await expect(repository.update(id, data)).resolves.toEqual(updated);
    expect(update).toHaveBeenCalledWith(schema.sessions);
    expect(set).toHaveBeenCalledWith(data);
    expect(updateWhere).toHaveBeenCalled();
  });

  it('remove sessões pelo refresh token', async () => {
    await expect(repository.deleteManyByToken('r1')).resolves.toBeUndefined();
    expect(deleteRows).toHaveBeenCalledWith(schema.sessions);
    expect(deleteWhere).toHaveBeenCalled();
  });
});
