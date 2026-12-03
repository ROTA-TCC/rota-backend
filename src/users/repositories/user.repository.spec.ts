import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as schema from '../../drizzle/schema';
import { UserRepository } from './user.repository';

describe('UserRepository', () => {
  let repository: UserRepository;
  let select: jest.Mock;
  let from: jest.Mock;
  let where: jest.Mock;
  let insert: jest.Mock;
  let values: jest.Mock;
  let returning: jest.Mock;

  beforeEach(() => {
    where = jest.fn().mockResolvedValue([]);
    from = jest.fn(() => ({ where }));
    select = jest.fn(() => ({ from }));

    returning = jest.fn().mockResolvedValue([]);
    values = jest.fn(() => ({ returning }));
    insert = jest.fn(() => ({ values }));

    const db = { select, insert } as unknown as NodePgDatabase<typeof schema>;
    repository = new UserRepository(db);
  });

  it('busca usuário por e-mail', async () => {
    const user = { id: '1', email: 'test@example.com' };
    where.mockResolvedValueOnce([user]);

    await expect(repository.findUniqueByEmail(user.email)).resolves.toEqual(
      user,
    );
    expect(select).toHaveBeenCalled();
    expect(from).toHaveBeenCalledWith(schema.users);
    expect(where).toHaveBeenCalled();
  });

  it('retorna null quando o e-mail não existe', async () => {
    await expect(
      repository.findUniqueByEmail('none@example.com'),
    ).resolves.toBeNull();
  });

  it('busca usuário por e-mail ou alias', async () => {
    const user = { id: '1', email: 'test@example.com', alias: 'test' };
    where.mockResolvedValueOnce([user]);

    await expect(
      repository.findFirstByEmailOrAlias(user.email, user.alias),
    ).resolves.toEqual(user);
    expect(from).toHaveBeenCalledWith(schema.users);
    expect(where).toHaveBeenCalled();
  });

  it('cria usuário e retorna os campos públicos', async () => {
    const data = { email: 'a@b.com', alias: 'a', password: 'hash' };
    const created = {
      id: '1',
      email: data.email,
      alias: data.alias,
      role: 'USER',
    };
    returning.mockResolvedValueOnce([created]);

    await expect(repository.create(data)).resolves.toEqual(created);
    expect(insert).toHaveBeenCalledWith(schema.users);
    expect(values).toHaveBeenCalledWith(data);
  });
});
