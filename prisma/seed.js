const { PrismaClient } = require("@prisma/client");
const { PrismaPg } = require("@prisma/adapter-pg");
const { Pool } = require("pg");
const bcrypt = require("bcrypt");
const dotenv = require("dotenv");

// Load standard environment configuration
dotenv.config();

// Create connection pool and driver adapter for Prisma 7 compatibility
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

async function main() {
  console.log("🌱 Start seeding database...");

  // 1. SEED SYSTEM SETTINGS
  const settings = [
    {
      key: "WINNER_SPLIT_PERCENT",
      value: "70.00",
      description: "Default percentage of entry fees distributed to the game winner pool (e.g. 70.00 for 70%)",
    },
    {
      key: "ADMIN_SPLIT_PERCENT",
      value: "20.00",
      description: "Default percentage of entry fees distributed to the admin pool (e.g. 20.00 for 20%)",
    },
    {
      key: "APP_SPLIT_PERCENT",
      value: "10.00",
      description: "Default percentage of entry fees distributed to the app platform pool (e.g. 10.00 for 10%)",
    },
  ];

  console.log("⚙️ Seeding system settings...");
  for (const setting of settings) {
    await prisma.systemSetting.upsert({
      where: { key: setting.key },
      update: {},
      create: setting,
    });
  }

  // 2. SEED DEFAULT USERS (Admin + 3 Players)
  console.log("👤 Seeding default accounts...");
  const hashedPassword = await bcrypt.hash("Password123!", 10);

  const users = [
    {
      username: "admin",
      email: "admin@spingame.com",
      password: hashedPassword,
      role: "ADMIN",
      balance: 0.00, // Admin doesn't need personal balance, they collect pools
    },
    {
      username: "player1",
      email: "player1@spingame.com",
      password: hashedPassword,
      role: "USER",
      balance: 500.00,
    },
    {
      username: "player2",
      email: "player2@spingame.com",
      password: hashedPassword,
      role: "USER",
      balance: 1000.00,
    },
    {
      username: "player3",
      email: "player3@spingame.com",
      password: hashedPassword,
      role: "USER",
      balance: 1500.00,
    },
  ];

  for (const user of users) {
    await prisma.user.upsert({
      where: { email: user.email },
      update: {},
      create: user,
    });
  }

  console.log("✅ Seeding completed successfully!");
}

main()
  .catch((e) => {
    console.error("❌ Error during seeding:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
    await pool.end(); // Properly close the connection pool to exit execution cleanly
  });
