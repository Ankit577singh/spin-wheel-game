const prisma = require("../config/db");
const ApiError = require("../utils/apiError");

const processPayout = async (wheelId, winnerUserId) => {
  return await prisma.$transaction(async (tx) => {
    // Pessimistic Row Lock: Lock the Wheel row to prevent concurrent payouts or updates.
    const wheels = await tx.$queryRaw`
      SELECT * FROM "Wheel" 
      WHERE "id" = ${wheelId} 
      FOR UPDATE
    `;
    const wheel = wheels[0];
    if (!wheel) {
      throw new ApiError(404, "Spin wheel game not found.");
    }

    if (wheel.status !== "RUNNING") {
      throw new ApiError(
        400,
        `Cannot process payout. Wheel status is [${wheel.status}], but expected [RUNNING].`
      );
    }

    // Pessimistic Row Lock: Lock the Winner's User row to block concurrent balance modifications.
    const users = await tx.$queryRaw`
      SELECT * FROM "User" 
      WHERE "id" = ${winnerUserId} 
      FOR UPDATE
    `;
    const winner = users[0];
    if (!winner) {
      throw new ApiError(404, "Winner user account not found.");
    }

    // Pessimistic Row Lock: Find and lock the Admin's User row to process the commission.
    const admins = await tx.$queryRaw`
      SELECT * FROM "User" 
      WHERE "role" = 'ADMIN' 
      LIMIT 1 
      FOR UPDATE
    `;
    const admin = admins[0];
    if (!admin) {
      throw new ApiError(404, "Admin account not found to disburse commission.");
    }

    const winnerPool = parseFloat(wheel.winnerPool);
    const adminPool = parseFloat(wheel.adminPool);

    const updatedWinnerBalance = parseFloat(winner.balance) + winnerPool;
    const updatedWinner = await tx.user.update({
      where: { id: winnerUserId },
      data: { balance: updatedWinnerBalance },
    });

    const updatedAdminBalance = parseFloat(admin.balance) + adminPool;
    const updatedAdmin = await tx.user.update({
      where: { id: admin.id },
      data: { balance: updatedAdminBalance },
    });

    const winnerTx = await tx.transaction.create({
      data: {
        userId: winnerUserId,
        wheelId: wheelId,
        type: "WINNER_PAYOUT",
        amount: winnerPool,
        reference: `Winner payout of ${winnerPool} coins for Wheel #${wheelId.substring(0, 8)}.`,
      },
    });

    const adminTx = await tx.transaction.create({
      data: {
        userId: admin.id,
        wheelId: wheelId,
        type: "ADMIN_PAYOUT",
        amount: adminPool,
        reference: `Admin commission payout of ${adminPool} coins for Wheel #${wheelId.substring(0, 8)}.`,
      },
    });

    const completedWheel = await tx.wheel.update({
      where: { id: wheelId },
      data: { status: "COMPLETED" },
    });

    return {
      wheel: completedWheel,
      winner: {
        id: updatedWinner.id,
        username: updatedWinner.username,
        newBalance: updatedWinnerBalance,
      },
      admin: {
        id: updatedAdmin.id,
        username: updatedAdmin.username,
        newBalance: updatedAdminBalance,
      },
      winnerTx,
      adminTx,
    };
  });
};

module.exports = {
  processPayout,
};

