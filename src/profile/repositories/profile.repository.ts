import { Inject, Injectable } from '@nestjs/common';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { sql, eq } from 'drizzle-orm';
import { DRIZZLE } from '../../drizzle/drizzle.module';
import * as schema from '../../drizzle/schema';
import { UpdateProfileDto } from '../dtos/update-profile.dto';

@Injectable()
export class ProfileRepository {
  constructor(
    @Inject(DRIZZLE) private readonly db: NodePgDatabase<typeof schema>,
  ) {}

  async findByUserId(userId: string) {
    const [result] = await this.db
      .select({
        id: schema.profiles.id,
        userId: schema.profiles.userId,
        peso: schema.profiles.peso,
        altura: schema.profiles.altura,
        idade: schema.profiles.idade,
        genero: schema.profiles.genero,
        nivelDificuldade: schema.profiles.nivelDificuldade,
        avatarUrl: schema.profiles.avatarUrl,
        bio: schema.profiles.bio,
        fullName: schema.profiles.fullName,
        phone: schema.profiles.phone,
        latitude: sql<
          number | null
        >`ST_Y(${schema.profiles.hideoutLocation}::geometry)`,
        longitude: sql<
          number | null
        >`ST_X(${schema.profiles.hideoutLocation}::geometry)`,
        hideoutRadius: schema.profiles.hideoutRadius,
      })
      .from(schema.profiles)
      .where(eq(schema.profiles.userId, userId))
      .limit(1);

    return result || null;
  }

  async update(userId: string, data: UpdateProfileDto) {
    const {
      peso,
      altura,
      idade,
      genero,
      nivelDificuldade,
      avatarUrl,
      bio,
      fullName,
      phone,
      alias,
      mapaOcultacao,
    } = data;

    let hideoutExpr: any = undefined;
    if (mapaOcultacao) {
      const { latitude, longitude } = mapaOcultacao;
      hideoutExpr = sql`ST_SetSRID(ST_MakePoint(${longitude}::double precision, ${latitude}::double precision), 4326)::geometry`;
    }

    await this.db.transaction(async (tx) => {
      if (alias !== undefined) {
        await tx
          .update(schema.users)
          .set({ alias })
          .where(eq(schema.users.id, userId));
      }

      await tx
        .insert(schema.profiles)
        .values({
          userId,
          peso,
          altura,
          idade,
          genero,
          nivelDificuldade,
          avatarUrl,
          bio,
          fullName,
          phone,
          hideoutLocation: hideoutExpr,
          hideoutRadius: mapaOcultacao?.radiusMetres,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: schema.profiles.userId,
          set: {
            peso: peso !== undefined ? peso : sql`profiles.peso`,
            altura: altura !== undefined ? altura : sql`profiles.altura`,
            idade: idade !== undefined ? idade : sql`profiles.idade`,
            genero: genero !== undefined ? genero : sql`profiles.genero`,
            nivelDificuldade:
              nivelDificuldade !== undefined
                ? nivelDificuldade
                : sql`profiles."nivelDificuldade"`,
            avatarUrl:
              avatarUrl !== undefined ? avatarUrl : sql`profiles.avatar_url`,
            bio: bio !== undefined ? bio : sql`profiles.bio`,
            fullName:
              fullName !== undefined ? fullName : sql`profiles.full_name`,
            phone: phone !== undefined ? phone : sql`profiles.phone`,
            hideoutLocation: hideoutExpr ?? sql`profiles."hideoutLocation"`,
            hideoutRadius:
              mapaOcultacao?.radiusMetres ?? sql`profiles."hideoutRadius"`,
            updatedAt: new Date(),
          },
        });
    });

    return this.findByUserId(userId);
  }

  async deleteUser(userId: string): Promise<boolean> {
    const rows = await this.db
      .delete(schema.users)
      .where(eq(schema.users.id, userId))
      .returning({ id: schema.users.id });
    return rows.length > 0;
  }
}
