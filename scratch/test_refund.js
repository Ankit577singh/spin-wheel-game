const { PrismaClient } = require("@prisma/client");
const { PrismaPg } = require("@prisma/adapter-pg");
const { Pool } = require("pg");
const dotenv = require("dotenv");

dotenv.config();

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

const BASE_URL = "http://localhost:5000/api/v1";

async function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function testRefund() {
  console.log("==================================================================");
  console.log(" STARTING LOBBY COUNTDOWN TIMEOUT REFUND INTEGRATION TEST");
  console.log("==================================================================");

  try {
    // 1. Clean Database State
    console.log(" Resetting database tables to clean test state...");
    await prisma.transaction.deleteMany({});
    await prisma.participant.deleteMany({});
    await prisma.wheel.deleteMany({});

    // Reset user balances to standard initial values for deterministic auditing
    await prisma.user.updateMany({ where: { role: "ADMIN" }, data: { balance: 0.00 } });
    await prisma.user.update({ where: { username: "player1" }, data: { balance: 500.00 } });
    await prisma.user.update({ where: { username: "player2" }, data: { balance: 1000.00 } });
    await prisma.user.update({ where: { username: "player3" }, data: { balance: 1500.00 } });

    console.log(" Database reset complete.");

    // 2. Login users
    console.log("\n Authenticating users and retrieving access tokens...");
    const usersToLogin = [
      { key: "admin", email: "admin@spingame.com", password: "Password123!" },
      { key: "player1", email: "player1@spingame.com", password: "Password123!" },
      { key: "player2", email: "player2@spingame.com", password: "Password123!" },
    ];

    const tokens = {};
    for (const u of usersToLogin) {
      const response = await fetch(`${BASE_URL}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: u.email, password: u.password }),
      });

      const result = await response.json();
      if (!response.ok) {
        throw new Error(`Failed to login ${u.key}: ${result.message || JSON.stringify(result)}`);
      }
      tokens[u.key] = result.data.token;
      console.log(`   - Connected User [${u.key}] successfully.`);
    }

    // 3. Admin creates a new Spin Wheel Game
    console.log("\n Admin creating a new Spin Wheel game...");
    const entryFee = 150.00;
    const createResponse = await fetch(`${BASE_URL}/wheels`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${tokens.admin}`,
      },
      body: JSON.stringify({ entryFee }),
    });

    const createResult = await createResponse.json();
    if (!createResponse.ok) {
      throw new Error(`Failed to create spin wheel: ${createResult.message}`);
    }
    const wheelId = createResult.data.id;
    console.log(` Spin Wheel created successfully with ID: ${wheelId}`);
    console.log(`   - Entry Fee: ${entryFee} coins`);

    // We configured LOBBY_TIMER_SECONDS=5 in .env
    console.log(" Lobby countdown timer of 5 seconds has started automatically on server...");

    // 4. Only 2 players join the lobby (less than 3)
    console.log("\n Only 2 players joining the lobby (minimum 3 required to start)...");
    const players = ["player1", "player2"];

    for (const playerKey of players) {
      const joinResponse = await fetch(`${BASE_URL}/wheels/join`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${tokens[playerKey]}`,
        },
        body: JSON.stringify({ wheelId }),
      });

      const joinResult = await joinResponse.json();
      if (!joinResponse.ok) {
        throw new Error(`Failed to join ${playerKey}: ${joinResult.message}`);
      }
      console.log(`   - [${playerKey}] joined lobby. Paid ${entryFee} coins. Remaining balance: ${joinResult.data.remainingBalance} coins.`);
    }

    // 5. Wait for the 5-second countdown timer to expire
    // We sleep for 7 seconds to let the server's lobby expiration handler process.
    const sleepDuration = 7000;
    console.log(`\n Waiting ${sleepDuration / 1000} seconds for countdown expiration and atomic refund checks...`);
    await wait(sleepDuration);

    // 6. Core Business Audit Verification
    console.log("\n PERFORMING FULL REFUND LEDGER AUDIT AND VERIFICATION...");

    // Retrieve Final Wheel State
    const finalWheel = await prisma.wheel.findUnique({
      where: { id: wheelId },
      include: {
        participants: {
          include: {
            user: true,
          },
        },
      },
    });

    console.log("------------------------------------------------------------------");
    console.log(` WHEEL LIFECYCLE STATE: [${finalWheel.status}]`);
    console.log(`   - Winner Pool: ${finalWheel.winnerPool} coins`);
    console.log(`   - Admin Pool:  ${finalWheel.adminPool} coins`);
    console.log(`   - App Pool:    ${finalWheel.appPool} coins`);
    console.log("------------------------------------------------------------------");

    if (finalWheel.status !== "ABORTED") {
      throw new Error(`Assert failed: Wheel status is [${finalWheel.status}], expected [ABORTED]!`);
    }

    if (parseFloat(finalWheel.winnerPool) !== 0 || parseFloat(finalWheel.adminPool) !== 0 || parseFloat(finalWheel.appPool) !== 0) {
      throw new Error("Assert failed: Expected pools to be reset to 0 upon abortion!");
    }

    // Verify Balances (should be exactly refunded back to original)
    console.log(" AUDITING USER BALANCES (Refunded to initial):");
    const originalBalances = { player1: 500.00, player2: 1000.00 };
    for (const p of finalWheel.participants) {
      const username = p.user.username;
      const finalBalance = parseFloat(p.user.balance);
      const expectedBalance = originalBalances[username];

      console.log(`   - Player [${username.padEnd(8)}]   | Balance: ${finalBalance.toString().padEnd(6)} | Expected Refunded Balance: ${expectedBalance}`);

      if (finalBalance !== expectedBalance) {
        throw new Error(`Assert failed: User [${username}] balance is [${finalBalance}], but expected [${expectedBalance}] (Refund failed)!`);
      }
    }

    // 7. Transaction Table Audit Trail
    console.log("\n TRANSACTION LOG AUDIT:");
    const transactions = await prisma.transaction.findMany({
      include: {
        user: true,
      },
      orderBy: { createdAt: "asc" },
    });

    let entryCount = 0;
    let refundCount = 0;

    for (const tx of transactions) {
      console.log(`   - [${tx.type.padEnd(14)}] | User: ${tx.user.username.padEnd(8)} | Amount: ${tx.amount.toString().padEnd(6)} | Ref: "${tx.reference}"`);
      if (tx.type === "ENTRY_FEE") entryCount++;
      if (tx.type === "REFUND") refundCount++;
    }

    if (entryCount !== 2 || refundCount !== 2) {
      throw new Error(`Assert failed: Expected exactly 2 ENTRY_FEE and 2 REFUND transactions, got ${entryCount} and ${refundCount}!`);
    }

    console.log("\n==================================================================");
    console.log("ALL TIMEOUT REFUND INTEGRATION ASSERTS AND LEDGER CHECKS PASSED!");
    console.log("==================================================================");

  } catch (error) {
    console.error("\n TEST FAILURE:");
    console.error(error.message || error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

testRefund();
