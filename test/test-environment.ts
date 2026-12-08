import { GenericContainer, StartedTestContainer } from 'testcontainers';

// Reescrito sem @testcontainers/postgresql / @testcontainers/redis (não instalados).
// Usa `testcontainers` (instalado) com imagens PostGIS + Redis. Requer Docker no ambiente.
export class TestEnvironment {
  private postgres?: StartedTestContainer;
  private redis?: StartedTestContainer;

  async setup() {
    this.postgres = await new GenericContainer('postgis/postgis:16-3.4')
      .withEnvironment({
        POSTGRES_USER: 'test',
        POSTGRES_PASSWORD: 'test',
        POSTGRES_DB: 'test',
      })
      .withExposedPorts(5432)
      .start();

    this.redis = await new GenericContainer('redis:7-alpine')
      .withExposedPorts(6379)
      .start();

    const pgHost = this.postgres.getHost();
    const pgPort = this.postgres.getMappedPort(5432);
    process.env.DATABASE_URL = `postgresql://test:test@${pgHost}:${pgPort}/test`;
    process.env.REDIS_URL = `redis://${this.redis.getHost()}:${this.redis.getMappedPort(6379)}`;
  }

  async teardown() {
    await this.postgres?.stop();
    await this.redis?.stop();
  }
}
