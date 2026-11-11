require('dotenv').config();
const { createServer } = require('http');
const { createYoga, createSchema } = require('graphql-yoga');
const crypto = require('crypto');
const mysql = require('mysql2/promise');

// ─── Pool de conexiones ───────────────────────────────────────────────────────
const pool = mysql.createPool({
  host: process.env.DB_HOST || '127.0.0.1',
  port: parseInt(process.env.DB_PORT || '3306', 10),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'appmovil',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
});

// ─── Validación de pageSize ───────────────────────────────────────────────────
const VALID_PAGE_SIZES = [20, 50, 100];
function sanitizePageSize(ps) {
  const n = parseInt(ps, 10);
  return VALID_PAGE_SIZES.includes(n) ? n : 20;
}

// ─── Autenticación Bearer → SHA-256 → api_tokens ─────────────────────────────
async function authenticate(request) {
  const auth = request.headers.get('authorization') || '';
  if (!auth.startsWith('Bearer ')) return null;
  const token = auth.slice(7).trim();
  if (!token) return null;

  const hash = crypto.createHash('sha256').update(token).digest('hex');
  const [rows] = await pool.execute(
    'SELECT user_id FROM api_tokens WHERE token_hash = ? AND expires_at > NOW()',
    [hash]
  );
  if (rows.length === 0) return null;
  return { userId: rows[0].user_id };
}

// ─── Schema GraphQL ───────────────────────────────────────────────────────────
const typeDefs = /* GraphQL */ `
  type Query {
    ping: String
    habitLog(id: ID!): HabitLog
    habitLogs(
      page: Int
      pageSize: Int
      habitId: Int
      status: String
    ): HabitLogPage
  }

  type HabitLog {
    id: ID!
    habitId: Int!
    date: String!
    status: String!
    progressTime: Int!
    completedAt: String
  }

  type HabitLogPage {
    items: [HabitLog!]!
    total: Int!
    page: Int!
    pageSize: Int!
    totalPages: Int!
  }
`;

function mapRow(row) {
  return {
    id: String(row.id),
    habitId: row.habit_id,
    date: row.date instanceof Date
      ? row.date.toISOString().slice(0, 10)
      : String(row.date),
    status: row.status,
    progressTime: row.progress_time ?? 0,
    completedAt: row.completed_at
      ? (row.completed_at instanceof Date
          ? row.completed_at.toISOString()
          : String(row.completed_at))
      : null,
  };
}

const resolvers = {
  Query: {
    // Pública — sin auth
    ping: () => 'pong',

    habitLog: async (_parent, { id }, context) => {
      if (!context.user) throw new Error('Unauthorized');
      const [rows] = await pool.execute(
        'SELECT * FROM habit_logs WHERE id = ?',
        [id]
      );
      if (rows.length === 0) return null;
      return mapRow(rows[0]);
    },

    habitLogs: async (_parent, args, context) => {
      if (!context.user) throw new Error('Unauthorized');

      const page = Math.max(1, parseInt(args.page || 1, 10));
      const pageSize = sanitizePageSize(args.pageSize);
      const offset = (page - 1) * pageSize;

      // Construimos condiciones con placeholders (sin concatenar SQL)
      const conditions = [];
      const params = [];

      if (args.habitId != null) {
        conditions.push('habit_id = ?');
        params.push(args.habitId);
      }
      if (args.status != null && args.status !== '') {
        conditions.push('status = ?');
        params.push(args.status);
      }

      const whereClause = conditions.length > 0
        ? 'WHERE ' + conditions.join(' AND ')
        : '';

      // Total
      const [countRows] = await pool.execute(
        `SELECT COUNT(*) AS total FROM habit_logs ${whereClause}`,
        params
      );
      const total = countRows[0].total;

      // Items
      const dataParams = [...params, pageSize, offset];
      const [rows] = await pool.execute(
        `SELECT * FROM habit_logs ${whereClause} ORDER BY date DESC, id DESC LIMIT ? OFFSET ?`,
        dataParams
      );

      const totalPages = Math.ceil(total / pageSize);
      return {
        items: rows.map(mapRow),
        total,
        page,
        pageSize,
        totalPages,
      };
    },
  },
};

// ─── Yoga ─────────────────────────────────────────────────────────────────────
const yoga = createYoga({
  schema: createSchema({ typeDefs, resolvers }),
  context: async ({ request }) => {
    // Intentamos autenticar; para 'ping' no importa si falla
    let user = null;
    try { user = await authenticate(request); } catch (_) {}
    return { user };
  },
  cors: {
    origin: '*',
    allowedHeaders: ['Content-Type', 'Authorization'],
    methods: ['GET', 'POST', 'OPTIONS'],
  },
  graphqlEndpoint: '/graphql',
});

// ─── HTTP Server ──────────────────────────────────────────────────────────────
const PORT = parseInt(process.env.PORT || '4000', 10);
const server = createServer(yoga);

server.listen(PORT, '0.0.0.0', () => {
  console.log(`✅  GraphQL server listening on http://0.0.0.0:${PORT}/graphql`);
  console.log(`    MySQL → ${process.env.DB_HOST}:${process.env.DB_PORT} / ${process.env.DB_NAME}`);
});

