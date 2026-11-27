import initSqlJs from 'sql.js';
import path from 'node:path';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const databasePath = process.env.SQLITE_PATH
  ? path.resolve(process.env.SQLITE_PATH)
  : path.join(here, 'data', 'paas.sqlite');
mkdirSync(path.dirname(databasePath), { recursive: true });

const require = createRequire(import.meta.url);
const sqlJsFolder = path.dirname(require.resolve('sql.js'));
const SQL = await initSqlJs({ locateFile: (file) => path.join(sqlJsFolder, file) });
const engine = existsSync(databasePath)
  ? new SQL.Database(new Uint8Array(readFileSync(databasePath)))
  : new SQL.Database();
engine.run('PRAGMA foreign_keys = ON');

let transactionDepth = 0;
function persist() {
  writeFileSync(databasePath, Buffer.from(engine.export()));
}

function prepare(sql) {
  return {
    all(...params) {
      const statement = engine.prepare(sql);
      try {
        if (params.length) statement.bind(params);
        const rows = [];
        while (statement.step()) rows.push(statement.getAsObject());
        return rows;
      } finally {
        statement.free();
      }
    },
    get(...params) {
      const statement = engine.prepare(sql);
      try {
        if (params.length) statement.bind(params);
        return statement.step() ? statement.getAsObject() : undefined;
      } finally {
        statement.free();
      }
    },
    run(...params) {
      engine.run(sql, params);
      const changes = engine.getRowsModified();
      const lastInsertRowid = Number(engine.exec('SELECT last_insert_rowid()')[0]?.values?.[0]?.[0] || 0);
      if (transactionDepth === 0) persist();
      return { changes, lastInsertRowid };
    },
  };
}

export const db = {
  prepare,
  exec(sql) {
    engine.exec(sql);
    if (transactionDepth === 0) persist();
  },
  transaction(callback) {
    return (...args) => {
      engine.run('BEGIN TRANSACTION');
      transactionDepth++;
      let value;
      try {
        value = callback(...args);
        engine.run('COMMIT');
      } catch (error) {
        engine.run('ROLLBACK');
        transactionDepth--;
        throw error;
      }
      transactionDepth--;
      persist();
      return value;
    };
  },
};

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL COLLATE NOCASE UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('customer', 'merchant')),
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS restaurants (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_id INTEGER UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    city TEXT NOT NULL,
    locality TEXT NOT NULL,
    address TEXT NOT NULL,
    latitude REAL,
    longitude REAL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS deals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    category TEXT NOT NULL CHECK (category IN ('chai', 'breakfast', 'meals')),
    image TEXT NOT NULL DEFAULT 'deal-samosa.svg',
    badge TEXT NOT NULL DEFAULT 'LOCAL FAVOURITE',
    deal_price INTEGER NOT NULL CHECK (deal_price > 0),
    original_price INTEGER NOT NULL CHECK (original_price > 0),
    max_claims INTEGER NOT NULL CHECK (max_claims > 0),
    claim_count INTEGER NOT NULL DEFAULT 0 CHECK (claim_count >= 0),
    active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
    starts_at TEXT NOT NULL,
    ends_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS claims (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    deal_id INTEGER NOT NULL REFERENCES deals(id) ON DELETE CASCADE,
    code TEXT NOT NULL COLLATE NOCASE UNIQUE,
    status TEXT NOT NULL DEFAULT 'claimed' CHECK (status IN ('claimed', 'redeemed', 'expired')),
    claimed_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    redeemed_at TEXT,
    UNIQUE(user_id, deal_id)
  );

  CREATE INDEX IF NOT EXISTS idx_deals_active ON deals(active, starts_at, ends_at);
  CREATE INDEX IF NOT EXISTS idx_claims_user ON claims(user_id, claimed_at DESC);
  CREATE INDEX IF NOT EXISTS idx_claims_code ON claims(code);
`);

db.prepare(`UPDATE deals SET badge = CASE badge
  WHEN 'BEFORE 11:30 AM' THEN 'LOCAL MORNING FAVOURITE'
  WHEN 'UNTIL 10:30 AM' THEN 'INDORI FAVOURITE'
  WHEN 'TILL 1:00 PM' THEN 'CHHAPPAN FAVOURITE'
  ELSE badge END
  WHERE badge IN ('BEFORE 11:30 AM', 'UNTIL 10:30 AM', 'TILL 1:00 PM')`).run();

function seedSampleDeals() {
  const count = db.prepare('SELECT COUNT(*) AS count FROM deals').get().count;
  if (count > 0) return;

  const now = new Date();
  const startsAt = new Date(now.getTime() - 60 * 60 * 1000).toISOString();
  const endsAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();
  const restaurants = [
    { name: 'Kesar Chai Ghar', city: 'Indore', locality: 'Bhawarkua', address: 'Bhawarkua Main Road, Indore', latitude: 22.685, longitude: 75.864 },
    { name: 'Poha Junction', city: 'Indore', locality: 'Vijay Nagar', address: 'Scheme 54, Vijay Nagar, Indore', latitude: 22.753, longitude: 75.894 },
    { name: 'Shree Krishna Bhojnalaya', city: 'Indore', locality: 'Rajwada', address: 'Rajwada Square, Indore', latitude: 22.719, longitude: 75.858 },
    { name: 'Rajhans Namkeen', city: 'Indore', locality: 'Chhappan Dukan', address: 'New Palasia, Indore', latitude: 22.725, longitude: 75.881 },
  ];
  const deals = [
    { title: 'Chai + samosa', description: 'A hot masala chai and one fresh samosa.', category: 'chai', image: 'deal-samosa.svg', badge: 'LOCAL MORNING FAVOURITE', dealPrice: 9, originalPrice: 30, maxClaims: 60 },
    { title: 'Indori poha + jalebi', description: 'A bowl of Indori poha with a sweet jalebi.', category: 'breakfast', image: 'deal-poha.svg', badge: 'INDORI FAVOURITE', dealPrice: 29, originalPrice: 55, maxClaims: 45 },
    { title: 'Mini ghar-wali thali', description: 'A comforting mini thali, cooked fresh for lunch.', category: 'meals', image: 'deal-thali.svg', badge: 'LUNCH SPECIAL', dealPrice: 79, originalPrice: 130, maxClaims: 35 },
    { title: 'Dal kachori, 2 pieces', description: 'Two crisp dal kachoris with house chutney.', category: 'chai', image: 'deal-kachori.svg', badge: 'CHHAPPAN FAVOURITE', dealPrice: 19, originalPrice: 40, maxClaims: 50 },
  ];

  const insertRestaurant = db.prepare(`INSERT INTO restaurants (name, city, locality, address, latitude, longitude, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)`);
  const insertDeal = db.prepare(`INSERT INTO deals (restaurant_id, title, description, category, image, badge, deal_price, original_price, max_claims, starts_at, ends_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const seed = db.transaction(() => {
    restaurants.forEach((restaurant, index) => {
      const result = insertRestaurant.run(restaurant.name, restaurant.city, restaurant.locality, restaurant.address, restaurant.latitude, restaurant.longitude, now.toISOString());
      const deal = deals[index];
      insertDeal.run(Number(result.lastInsertRowid), deal.title, deal.description, deal.category, deal.image, deal.badge, deal.dealPrice, deal.originalPrice, deal.maxClaims, startsAt, endsAt, now.toISOString());
    });
  });
  seed();
}

seedSampleDeals();

export function closeDatabase() {
  persist();
  engine.close();
}
