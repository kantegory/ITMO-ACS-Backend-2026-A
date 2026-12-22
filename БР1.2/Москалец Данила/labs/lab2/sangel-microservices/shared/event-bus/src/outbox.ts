import { publishEvent } from './publisher';

interface OutboxTransaction {
  query(sql: string, parameters?: unknown[]): Promise<unknown>;
}

interface OutboxDatabase extends OutboxTransaction {
  transaction<T>(work: (transaction: OutboxTransaction) => Promise<T>): Promise<T>;
}

interface EventRow {
  id: string;
  exchange: string;
  routing_key: string;
  payload: Record<string, unknown> & { timestamp: string };
}

export async function enqueueEvent(
  transaction: OutboxTransaction,
  exchange: string,
  routingKey: string,
  payload: Record<string, unknown>,
): Promise<void> {
  const event = { ...payload, timestamp: new Date().toISOString() };
  await transaction.query(
    'INSERT INTO event_outbox (exchange, routing_key, payload) VALUES ($1, $2, $3::jsonb)',
    [exchange, routingKey, JSON.stringify(event)],
  );
}

export async function startOutbox(database: OutboxDatabase): Promise<void> {
  await database.query(`
    CREATE TABLE IF NOT EXISTS event_outbox (
      id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      exchange text NOT NULL,
      routing_key text NOT NULL,
      payload jsonb NOT NULL
    )
  `);

  async function relay() {
    try {
      // Acknowledge one row at a time so retries do not resend the whole batch.
      for (let count = 0; count < 50; count++) {
        const sent = await database.transaction(async (transaction) => {
          const [event] = await transaction.query(
            'SELECT * FROM event_outbox ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED',
          ) as EventRow[];

          if (!event) return false;
          await publishEvent(event.exchange, event.routing_key, event.payload);
          await transaction.query('DELETE FROM event_outbox WHERE id = $1', [event.id]);
          return true;
        });
        if (!sent) break;
      }
    } catch (error) {
      console.error('Event outbox relay failed:', error instanceof Error ? error.message : error);
    }
    setTimeout(relay, 500).unref();
  }

  void relay();
}
