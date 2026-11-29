import 'dotenv/config';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import mercurius, { IResolvers } from 'mercurius';
import { pool } from './db';
import { schema } from './schema';
import { RELEASE_STEPS, TOTAL_STEPS, computeStatus, ReleaseStatus } from './constants';

interface ReleaseRow {
  id: number;
  name: string;
  date: Date | string;
  status: ReleaseStatus;
  additional_info: string | null;
  completed_steps: number[] | null;
  created_at: Date | string;
  updated_at: Date | string;
}

interface MappedStep {
  id: number;
  title: string;
  completed: boolean;
}

interface MappedRelease {
  id: string;
  name: string;
  date: string;
  status: ReleaseStatus;
  additionalInfo: string;
  steps: MappedStep[];
  completedCount: number;
  totalSteps: number;
  createdAt: string;
  updatedAt: string;
}

function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function parseReleaseId(rawId: string | number): number {
  const parsed = Number(rawId);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`Invalid release id: "${rawId}"`);
  }
  return parsed;
}

/**
 * Transforms a PostgreSQL release row (storing only completed step IDs in INT[])
 * into the full GraphQL Release representation with all 8 ordered steps.
 */
export function mapReleaseRow(row: ReleaseRow): MappedRelease {
  const completedSet = new Set<number>(
    Array.isArray(row.completed_steps) ? row.completed_steps : []
  );

  const steps: MappedStep[] = RELEASE_STEPS.map((step) => ({
    id: step.id,
    title: step.title,
    completed: completedSet.has(step.id),
  }));

  const completedCount = steps.filter((step) => step.completed).length;

  return {
    id: String(row.id),
    name: row.name,
    date: toIsoString(row.date),
    status: row.status,
    additionalInfo: row.additional_info ?? '',
    steps,
    completedCount,
    totalSteps: TOTAL_STEPS,
    createdAt: toIsoString(row.created_at),
    updatedAt: toIsoString(row.updated_at),
  };
}

const resolvers: IResolvers = {
  Query: {
    releases: async () => {
      const { rows } = await pool.query<ReleaseRow>(
        `SELECT id, name, date, status, additional_info, completed_steps, created_at, updated_at
         FROM releases
         ORDER BY date DESC, id DESC`
      );
      return rows.map(mapReleaseRow);
    },

    release: async (_parent, args: { id: string }) => {
      const releaseId = parseReleaseId(args.id);
      const { rows } = await pool.query<ReleaseRow>(
        `SELECT id, name, date, status, additional_info, completed_steps, created_at, updated_at
         FROM releases
         WHERE id = $1`,
        [releaseId]
      );
      if (rows.length === 0) {
        return null;
      }
      return mapReleaseRow(rows[0]);
    },
  },

  Mutation: {
    createRelease: async (
      _parent,
      args: { input: { name: string; date: string; additionalInfo?: string | null } }
    ) => {
      const name = args.input.name.trim();
      if (!name) {
        throw new Error('Release name is required.');
      }

      const parsedDate = new Date(args.input.date);
      if (Number.isNaN(parsedDate.getTime())) {
        throw new Error('Release date must be a valid ISO date/time string.');
      }

      const additionalInfo = args.input.additionalInfo?.trim() ?? '';

      const { rows } = await pool.query<ReleaseRow>(
        `INSERT INTO releases (name, date, status, additional_info, completed_steps)
         VALUES ($1, $2, 'planned', $3, '{}')
         RETURNING id, name, date, status, additional_info, completed_steps, created_at, updated_at`,
        [name, parsedDate.toISOString(), additionalInfo]
      );

      return mapReleaseRow(rows[0]);
    },

    toggleStep: async (
      _parent,
      args: { input: { releaseId: string; stepId: number } }
    ) => {
      const releaseId = parseReleaseId(args.input.releaseId);
      const stepId = args.input.stepId;

      if (!Number.isInteger(stepId) || stepId < 1 || stepId > TOTAL_STEPS) {
        throw new Error(`Invalid stepId: ${stepId}. Must be between 1 and ${TOTAL_STEPS}.`);
      }

      const client = await pool.connect();
      try {
        await client.query('BEGIN');

        const lockedResult = await client.query<{ id: number; completed_steps: number[] | null }>(
          `SELECT id, completed_steps
           FROM releases
           WHERE id = $1
           FOR UPDATE`,
          [releaseId]
        );

        if (lockedResult.rows.length === 0) {
          throw new Error(`Release with id ${releaseId} not found.`);
        }

        const existingSteps = Array.isArray(lockedResult.rows[0].completed_steps)
          ? lockedResult.rows[0].completed_steps
          : [];

        const stepSet = new Set<number>(
          existingSteps.filter((id) => Number.isInteger(id) && id >= 1 && id <= TOTAL_STEPS)
        );

        if (stepSet.has(stepId)) {
          stepSet.delete(stepId);
        } else {
          stepSet.add(stepId);
        }

        const nextCompletedSteps = Array.from(stepSet).sort((a, b) => a - b);
        const nextStatus = computeStatus(nextCompletedSteps.length, TOTAL_STEPS);

        const updatedResult = await client.query<ReleaseRow>(
          `UPDATE releases
           SET completed_steps = $1,
               status = $2,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = $3
           RETURNING id, name, date, status, additional_info, completed_steps, created_at, updated_at`,
          [nextCompletedSteps, nextStatus, releaseId]
        );

        await client.query('COMMIT');
        return mapReleaseRow(updatedResult.rows[0]);
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    },

    updateReleaseInfo: async (
      _parent,
      args: { input: { releaseId: string; additionalInfo: string } }
    ) => {
      const releaseId = parseReleaseId(args.input.releaseId);
      const additionalInfo = args.input.additionalInfo ?? '';

      const { rows } = await pool.query<ReleaseRow>(
        `UPDATE releases
         SET additional_info = $1,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $2
         RETURNING id, name, date, status, additional_info, completed_steps, created_at, updated_at`,
        [additionalInfo, releaseId]
      );

      if (rows.length === 0) {
        throw new Error(`Release with id ${releaseId} not found.`);
      }

      return mapReleaseRow(rows[0]);
    },

    deleteRelease: async (_parent, args: { id: string }) => {
      const releaseId = parseReleaseId(args.id);
      const result = await pool.query(
        `DELETE FROM releases WHERE id = $1`,
        [releaseId]
      );
      return (result.rowCount ?? 0) > 0;
    },
  },
};

export async function buildServer() {
  const app = Fastify({
    logger: process.env.NODE_ENV !== 'test',
  });

  await app.register(cors, {
    origin: process.env.CORS_ORIGIN || true,
    methods: ['GET', 'POST', 'OPTIONS'],
  });

  app.get('/health', async (_request, reply) => {
    try {
      await pool.query('SELECT 1');
      return { status: 'ok', database: 'connected' };
    } catch (error) {
      reply.code(503);
      return {
        status: 'error',
        database: 'disconnected',
        message: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  });

  await app.register(mercurius, {
    schema,
    resolvers,
    graphiql: true,
  });

  return app;
}

async function start() {
  const port = Number(process.env.PORT) || 4000;
  const host = process.env.HOST || '0.0.0.0';

  const app = await buildServer();

  const shutdown = async (signal: string) => {
    app.log.info(`Received ${signal}, shutting down gracefully...`);
    await app.close();
    await pool.end();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  try {
    await app.listen({ port, host });
  } catch (err) {
    app.log.error(err);
    await pool.end();
    process.exit(1);
  }
}

if (require.main === module) {
  void start();
}
