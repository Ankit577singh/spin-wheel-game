const prisma = require("../config/db");
const ApiError = require("../utils/apiError");
const socketManager = require("../sockets/socket.manager");

const lobbyTimers = new Map();
const gameLoops = new Map();

const startLobbyCountdown = (wheelId, customDuration = null) => {
  if (lobbyTimers.has(wheelId)) return;

  const defaultDuration = process.env.LOBBY_TIMER_SECONDS
    ? parseInt(process.env.LOBBY_TIMER_SECONDS, 10)
    : 180;
  
  let secondsRemaining = customDuration !== null ? customDuration : defaultDuration;

  prisma.wheel.update({
    where: { id: wheelId },
    data: { status: "ACTIVE" },
  }).then((updatedWheel) => {
    socketManager.broadcastToRoom(wheelId, "lobby_timer_started", {
      wheelId,
      secondsRemaining,
      entryFee: updatedWheel.entryFee,
    });
  }).catch((err) => {
    console.error(`Failed to update wheel status to ACTIVE for Wheel [${wheelId}]:`, err.message);
  });

  const timerHandle = setInterval(async () => {
    secondsRemaining--;

    socketManager.broadcastToRoom(wheelId, "lobby_countdown_tick", {
      secondsRemaining,
    });

    if (secondsRemaining <= 0) {
      clearInterval(timerHandle);
      lobbyTimers.delete(wheelId);
      await handleLobbyExpiration(wheelId);
    }
  }, 1000);

  lobbyTimers.set(wheelId, {
    timerHandle,
    getSeconds: () => secondsRemaining,
  });
};

const cancelLobbyCountdown = (wheelId) => {
  const timerData = lobbyTimers.get(wheelId);
  if (timerData) {
    clearInterval(timerData.timerHandle);
    lobbyTimers.delete(wheelId);
  }
};

const handleLobbyExpiration = async (wheelId) => {
  try {
    const participantsCount = await prisma.participant.count({
      where: { wheelId },
    });

    if (participantsCount >= 3) {
      await startGame(wheelId);
    } else {
      await abortAndRefund(wheelId, "Not enough participants joined. Minimum 3 players required.");
    }
  } catch (err) {
    console.error(`Error handling lobby expiration for Wheel [${wheelId}]:`, err);
  }
};

const startGame = async (wheelId) => {
  try {
    const updatedWheel = await prisma.wheel.update({
      where: { id: wheelId },
      data: { status: "RUNNING" },
    });

    console.log(`Game starts: Wheel [${wheelId}] status transitioned to RUNNING.`);
    
    socketManager.broadcastToRoom(wheelId, "game_started", {
      message: "Lobby full! The game has officially started.",
      wheel: updatedWheel,
    });

    startGameEliminationLoop(wheelId);
  } catch (err) {
    console.error(`Failed to transition Wheel [${wheelId}] to RUNNING:`, err.message);
  }
};

const startGameEliminationLoop = (wheelId) => {
  if (gameLoops.has(wheelId)) return;

  const intervalSeconds = process.env.ELIMINATION_INTERVAL_SECONDS
    ? parseInt(process.env.ELIMINATION_INTERVAL_SECONDS, 10)
    : 7;
  const intervalMs = intervalSeconds * 1000;

  const intervalHandle = setInterval(async () => {
    try {
      await runEliminationTick(wheelId, intervalHandle);
    } catch (err) {
      console.error(`Error during elimination tick for Wheel [${wheelId}]:`, err);
    }
  }, intervalMs);

  gameLoops.set(wheelId, {
    intervalHandle,
  });
};

const runEliminationTick = async (wheelId, intervalHandle) => {
  const aliveParticipants = await prisma.participant.findMany({
    where: {
      wheelId,
      status: "ALIVE",
    },
    include: {
      user: {
        select: {
          id: true,
          username: true,
        },
      },
    },
  });

  if (aliveParticipants.length <= 1) {
    clearInterval(intervalHandle);
    gameLoops.delete(wheelId);

    if (aliveParticipants.length === 1) {
      await handleGameWinner(wheelId, aliveParticipants[0].userId);
    } else {
      console.error(`Zero ALIVE participants found when starting tick for Wheel [${wheelId}].`);
    }
    return;
  }

  const randomIndex = Math.floor(Math.random() * aliveParticipants.length);
  const participantToEliminate = aliveParticipants[randomIndex];

  const eliminatedCount = await prisma.participant.count({
    where: {
      wheelId,
      status: "ELIMINATED",
    },
  });
  const nextEliminationOrder = eliminatedCount + 1;

  const eliminatedParticipant = await prisma.$transaction(async (tx) => {
    const currentParticipant = await tx.participant.findUnique({
      where: { id: participantToEliminate.id },
    });

    if (!currentParticipant || currentParticipant.status !== "ALIVE") {
      return null;
    }

    return await tx.participant.update({
      where: { id: participantToEliminate.id },
      data: {
        status: "ELIMINATED",
        eliminatedAt: new Date(),
        eliminationOrder: nextEliminationOrder,
      },
      include: {
        user: {
          select: {
            id: true,
            username: true,
          },
        },
      },
    });
  });

  if (!eliminatedParticipant) return;

  socketManager.broadcastToRoom(wheelId, "player_eliminated", {
    wheelId,
    userId: eliminatedParticipant.userId,
    username: eliminatedParticipant.user.username,
    eliminationOrder: nextEliminationOrder,
    eliminatedAt: eliminatedParticipant.eliminatedAt,
  });

  const remainingAlive = aliveParticipants.filter((p) => p.id !== eliminatedParticipant.id);

  if (remainingAlive.length === 1) {
    clearInterval(intervalHandle);
    gameLoops.delete(wheelId);
    await handleGameWinner(wheelId, remainingAlive[0].userId);
  }
};

const handleGameWinner = async (wheelId, winnerUserId) => {
  console.log(`Declaring Winner: User [${winnerUserId}] won Wheel [${wheelId}]. Processing payouts...`);

  try {
    const payoutService = require("../services/payout.service");
    const payoutResult = await payoutService.processPayout(wheelId, winnerUserId);

    console.log(`Payout processed successfully for Wheel [${wheelId}]. Winner: ${payoutResult.winner.username}.`);

    socketManager.broadcastToRoom(wheelId, "game_completed", {
      wheelId,
      winner: {
        id: payoutResult.winner.id,
        username: payoutResult.winner.username,
        newBalance: payoutResult.winner.newBalance,
      },
      winnerPool: payoutResult.wheel.winnerPool,
      adminPool: payoutResult.wheel.adminPool,
      appPool: payoutResult.wheel.appPool,
    });
  } catch (err) {
    console.error(`Failed to process game payout and completion for Wheel [${wheelId}]:`, err);
  }
};

const abortAndRefund = async (wheelId, reason) => {
  console.log(`Aborting Wheel [${wheelId}] due to: ${reason}`);

  cancelLobbyCountdown(wheelId);

  try {
    const refundResult = await prisma.$transaction(async (tx) => {
      // Lock the Wheel row to prevent concurrent joins or starts
      const wheels = await tx.$queryRaw`
        SELECT * FROM "Wheel" 
        WHERE "id" = ${wheelId} 
        FOR UPDATE
      `;
      const wheel = wheels[0];
      if (!wheel) return null;

      if (wheel.status === "ABORTED" || wheel.status === "RUNNING" || wheel.status === "COMPLETED") {
        return null;
      }

      const participants = await tx.participant.findMany({
        where: { wheelId },
        include: {
          user: true,
        },
      });

      const entryFee = parseFloat(wheel.entryFee);

      for (const participant of participants) {
        const userId = participant.userId;

        // Lock user row
        const users = await tx.$queryRaw`
          SELECT * FROM "User" 
          WHERE "id" = ${userId} 
          FOR UPDATE
        `;
        const user = users[0];

        if (user) {
          const currentBalance = parseFloat(user.balance);
          const refundedBalance = currentBalance + entryFee;

          await tx.user.update({
            where: { id: userId },
            data: { balance: refundedBalance },
          });

          await tx.transaction.create({
            data: {
              userId,
              wheelId,
              type: "REFUND",
              amount: entryFee,
              reference: `Refund of ${entryFee} coins. Wheel #${wheelId.substring(0, 8)} aborted: ${reason}`,
            },
          });
        }
      }

      const abortedWheel = await tx.wheel.update({
        where: { id: wheelId },
        data: {
          status: "ABORTED",
          winnerPool: 0.00,
          adminPool: 0.00,
          appPool: 0.00,
        },
      });

      return abortedWheel;
    });

    if (refundResult) {
      console.log(`Atomic refunds processed successfully. Wheel [${wheelId}] status set to ABORTED.`);
      
      socketManager.broadcastToRoom(wheelId, "game_aborted", {
        reason,
        message: "The game has been aborted because minimum participant counts were not met. All coins have been refunded.",
      });
    }
  } catch (err) {
    console.error(`Failed to execute abort/refund transaction for Wheel [${wheelId}]:`, err);
  }
};

const manualStart = async (wheelId) => {
  const participantsCount = await prisma.participant.count({
    where: { wheelId },
  });

  if (participantsCount < 3) {
    throw new ApiError(
      400,
      `Cannot start game manually. Lobbies require a minimum of 3 participants. Current count is ${participantsCount}.`
    );
  }

  cancelLobbyCountdown(wheelId);
  await startGame(wheelId);
};

module.exports = {
  lobbyTimers,
  gameLoops,
  startLobbyCountdown,
  cancelLobbyCountdown,
  handleLobbyExpiration,
  startGame,
  startGameEliminationLoop,
  runEliminationTick,
  handleGameWinner,
  abortAndRefund,
  manualStart,
};

