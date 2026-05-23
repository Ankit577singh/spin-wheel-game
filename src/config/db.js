const { PrismaClient } = require("@prisma/client");
const { PrismaPg } = require("@prisma/adapter-pg");
const { Pool } = require("pg");
const env = require("./env");

// Configure the database connection pool
const pool = new Pool({
  connectionString: env.DATABASE_URL,
});

const adapter = new PrismaPg(pool);


let prisma;

if (env.NODE_ENV === "production") {
  prisma = new PrismaClient({
    adapter,
    log: ["error", "warn"],
  });
} else {
  // Save instance in global object to survive Nodemon hot reloads
  if (!global.prisma) {
    global.prisma = new PrismaClient({
      adapter,
      log: ["query", "error", "warn"],
    });
  }
  prisma = global.prisma;
}

module.exports = prisma;
// Attach pool to the exported prisma instance in case raw queries or direct pool draining is required
module.exports.pool = pool;
