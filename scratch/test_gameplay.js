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

async function testGameplay() {
  console.log("==================================================================");
  console.log("🎮 STARTING END-TO-END MULTIPLAYER SPIN WHEEL GAME LIFE-CYCLE TEST");
  console.log("==================================================================");

  try {
    // 1. Clean Database State
    console.log("🧹 Resetting database tables to clean test state...");
    await prisma.transaction.deleteMany({});
    await prisma.participant.deleteMany({});
    await prisma.wheel.deleteMany({});

    // Reset user balances to standard initial values for deterministic auditing
    await prisma.user.updateMany({ where: { role: "ADMIN" }, data: { balance: 0.00 } });
    await prisma.user.update({ where: { username: "player1" }, data: { balance: 500.00 } });
    await prisma.user.update({ where: { username: "player2" }, data: { balance: 1000.00 } });
    await prisma.user.update({ where: { username: "player3" }, data: { balance: 1500.00 } });

    console.log("✅ Database reset complete.");

    // 2. Login all 4 seeded users to retrieve JWT tokens
    console.log("\n🔑 Authenticating users and retrieving access tokens...");
    const usersToLogin = [
      { key: "admin", email: "admin@spingame.com", password: "Password123!" },
      { key: "player1", email: "player1@spingame.com", password: "Password123!" },
      { key: "player2", email: "player2@spingame.com", password: "Password123!" },
      { key: "player3", email: "player3@spingame.com", password: "Password123!" },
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
    console.log("\n🎡 Admin creating a new Spin Wheel game...");
    const entryFee = 100.00;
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
    console.log(`   - Percentage split: Winner ${createResult.data.winnerPercent}%, Admin ${createResult.data.adminPercent}%, App ${createResult.data.appPercent}%`);

    // 4. Players join the game lobby concurrently
    console.log("\n Players joining the Spin Wheel game lobby...");
    const players = ["player1", "player2", "player3"];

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

    // 5. Admin manually starts the game
    console.log("\n🎮 Admin starting the game manually...");
    const startResponse = await fetch(`${BASE_URL}/wheels/${wheelId}/start`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${tokens.admin}`,
      },
    });

    const startResult = await startResponse.json();
    if (!startResponse.ok) {
      throw new Error(`Failed to start game: ${startResult.message}`);
    }
    console.log("✅ Game manually started successfully!");


    const sleepDuration = 4000;
    console.log(`\n⏳ Waiting ${sleepDuration / 1000} seconds for elimination game loop to conclude on server...`);
    await wait(sleepDuration);


    console.log("\n📊 PERFORMING FULL BUSINESS LEDGER AUDIT AND VERIFICATION...");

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


    console.log(`WHEEL LIFECYCLE STATE: [${finalWheel.status}]`);
    console.log(`   - Winner Pool: ${finalWheel.winnerPool} coins`);
    console.log(`   - Admin Pool:  ${finalWheel.adminPool} coins`);
    console.log(`   - App Pool:    ${finalWheel.appPool} coins`);


    if (finalWheel.status !== "COMPLETED") {
      throw new Error(`Assert failed: Wheel status is [${finalWheel.status}], expected [COMPLETED]!`);
    }

    // Verify Participant statuses and find the sole Winner
    console.log("👤 PARTICIPANT ROSTER STATUS:");
    let winnerParticipant = null;
    const eliminatedParticipants = [];

    for (const p of finalWheel.participants) {
      console.log(`   - User: ${p.user.username.padEnd(8)} | Status: ${p.status.padEnd(10)} | Elimination Order: ${p.eliminationOrder || "N/A"}`);
      if (p.status === "ALIVE") {
        winnerParticipant = p;
      } else {
        eliminatedParticipants.push(p);
      }
    }

    if (!winnerParticipant) {
      throw new Error("Assert failed: No winner found with ALIVE status!");
    }
    if (eliminatedParticipants.length !== 2) {
      throw new Error(`Assert failed: Expected exactly 2 eliminated players, got ${eliminatedParticipants.length}!`);
    }

    console.log(`\n🏆 Declared Winner: User [${winnerParticipant.user.username}]`);

    // Verify Balances
    console.log("\n💰 AUDITING USER BALANCES:");

    // Admin Balance Check
    const finalAdmin = await prisma.user.findFirst({ where: { role: "ADMIN" } });
    const adminBalance = parseFloat(finalAdmin.balance);
    const expectedAdminPayout = parseFloat(finalWheel.adminPool);
    console.log(`   - Admin [admin]      | Balance: ${adminBalance} | Expected Payout: ${expectedAdminPayout}`);
    if (adminBalance !== expectedAdminPayout) {
      throw new Error(`Assert failed: Admin balance [${adminBalance}] does not match expected payout [${expectedAdminPayout}]!`);
    }

    // Player Balances Check
    const originalBalances = { player1: 500.00, player2: 1000.00, player3: 1500.00 };
    for (const p of finalWheel.participants) {
      const username = p.user.username;
      const finalBalance = parseFloat(p.user.balance);
      const isWinner = p.status === "ALIVE";

      const expectedBalance = isWinner
        ? originalBalances[username] - entryFee + parseFloat(finalWheel.winnerPool)
        : originalBalances[username] - entryFee;

      console.log(`   - Player [${username.padEnd(8)}]   | Balance: ${finalBalance.toString().padEnd(6)} | Expected Balance: ${expectedBalance} (Winner: ${isWinner})`);

      if (finalBalance !== expectedBalance) {
        throw new Error(`Assert failed: User [${username}] balance is [${finalBalance}], but expected [${expectedBalance}]!`);
      }
    }

    // 8. Transaction Table Audit Trail
    console.log("\n📝 TRANSACTION LOG AUDIT:");
    const transactions = await prisma.transaction.findMany({
      include: {
        user: true,
      },
      orderBy: { createdAt: "asc" },
    });

    for (const tx of transactions) {
      console.log(`   - [${tx.type.padEnd(14)}] | User: ${tx.user.username.padEnd(8)} | Amount: ${tx.amount.toString().padEnd(6)} | Ref: "${tx.reference}"`);
    }


    console.log("🎉 ALL INTEGRATION ASSERTS AND LEDGER CHECKS PASSED SUCCESSFULLY!");


  } catch (error) {
    console.error("\n TEST FAILURE:");
    console.error(error.message || error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

testGameplay();
