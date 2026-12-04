import pg from 'pg';

const {
    DB_HOST = 'localhost',
    DB_PORT = '15432',
    DB_USER = 'postgres',
    DB_PASSWORD = 'postgres',
} = process.env;

const databases = [
    'identity_db',
    'catalog_db',
    'cart_db',
    'order_db',
    'review_db',
];

const client = new pg.Client({
    host: DB_HOST,
    port: Number(DB_PORT),
    user: DB_USER,
    password: DB_PASSWORD,
    database: 'postgres',
});

await client.connect();

for (const db of databases) {
    const exists = await client.query(
        'SELECT 1 FROM pg_database WHERE datname = $1',
        [db],
    );
    if (exists.rowCount === 0) {
        await client.query(`CREATE DATABASE ${db}`);
        console.log(`Created database: ${db}`);
    } else {
        console.log(`Database already exists: ${db}`);
    }
}

await client.end();
console.log('Done.');
