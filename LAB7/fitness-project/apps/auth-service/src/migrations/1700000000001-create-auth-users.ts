import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAuthUsers1700000000001 implements MigrationInterface {
  name = 'CreateAuthUsers1700000000001';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS auth_users (
        id SERIAL PRIMARY KEY,
        email VARCHAR(320) NOT NULL UNIQUE,
        "passwordHash" VARCHAR(150) NOT NULL,
        "userId" INTEGER NULL,
        "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE IF EXISTS auth_users');
  }
}
