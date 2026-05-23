const prisma = require("../config/db");
const ApiError = require("../utils/apiError");

const joinWheel = async (userId, wheelId) => {
  return await prisma.$transaction(async (tx) => {
    // Pessimistic Row Lock: Lock the User's balance row to block concurrent double-spends.
    const users = await tx.$queryRaw`
      SELECT * FROM "User" 
      WHERE "id" = ${userId} 
      FOR UPDATE
    `;
    const user = users[0];
    if (!user) {
      throw new ApiError(404, "User account not found.");
    }

    // Pessimistic Row Lock: Lock the Wheel row to serialize status check and pool updates.
    const wheels = await tx.$queryRaw`
      SELECT * FROM "Wheel" 
      WHERE "id" = ${wheelId} 
      FOR UPDATE
    `;
    const wheel = wheels[0];
    if (!wheel) {
      throw new ApiError(404, "Spin wheel game not found.");
    }

    if (wheel.status !== "CREATED" && wheel.status !== "ACTIVE") {
      throw new ApiError(
        400,
        `Cannot join this game. Joins are closed because the wheel status is [${wheel.status}].`
      );
    }

    const existingParticipant = await tx.participant.findUnique({
      where: {
        wheelId_userId: {
          wheelId,
          userId,
        },
      },
    });
    if (existingParticipant) {
      throw new ApiError(400, "You have already joined this spin wheel game lobby.");
    }

    const entryFee = parseFloat(wheel.entryFee);
    const userBalance = parseFloat(user.balance);
    if (userBalance < entryFee) {
      throw new ApiError(
        400,
        `Insufficient coins. Entry fee is ${entryFee} coins, but your current balance is ${userBalance} coins.`
      );
    }

    const winnerPercent = parseFloat(wheel.winnerPercent);
    const adminPercent = parseFloat(wheel.adminPercent);
    const appPercent = parseFloat(wheel.appPercent);

    const winnerShare = (entryFee * winnerPercent) / 100.00;
    const adminShare = (entryFee * adminPercent) / 100.00;
    const appShare = (entryFee * appPercent) / 100.00;

    const updatedBalance = userBalance - entryFee;
    await tx.user.update({
      where: { id: userId },
      data: {
        balance: updatedBalance,
      },
    });

    const updatedWinnerPool = parseFloat(wheel.winnerPool) + winnerShare;
    const updatedAdminPool = parseFloat(wheel.adminPool) + adminShare;
    const updatedAppPool = parseFloat(wheel.appPool) + appShare;

    const updatedWheel = await tx.wheel.update({
      where: { id: wheelId },
      data: {
        winnerPool: updatedWinnerPool,
        adminPool: updatedAdminPool,
        appPool: updatedAppPool,
      },
    });

    const txRecord = await tx.transaction.create({
      data: {
        userId: userId,
        wheelId: wheelId,
        type: "ENTRY_FEE",
        amount: entryFee,
        reference: `Entry fee of ${entryFee} coins paid for Wheel #${wheelId.substring(0, 8)}...`,
      },
    });

    const participant = await tx.participant.create({
      data: {
        wheelId: wheelId,
        userId: userId,
        status: "ALIVE",
      },
    });

    return {
      wheel: updatedWheel,
      participantId: participant.id,
      transaction: txRecord,
      remainingBalance: updatedBalance,
    };
  });
};

module.exports = {
  joinWheel,
};

