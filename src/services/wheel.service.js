const prisma = require("../config/db");
const ApiError = require("../utils/apiError");

const createWheel = async (entryFee) => {
  const activeWheel = await prisma.wheel.findFirst({
    where: {
      status: {
        in: ["CREATED", "ACTIVE", "RUNNING"],
      },
    },
  });

  if (activeWheel) {
    throw new ApiError(
      400,
      `Cannot create a new wheel. There is already an active wheel in [${activeWheel.status}] state (ID: ${activeWheel.id}).`
    );
  }

  const settings = await prisma.systemSetting.findMany({
    where: {
      key: {
        in: ["WINNER_SPLIT_PERCENT", "ADMIN_SPLIT_PERCENT", "APP_SPLIT_PERCENT"],
      },
    },
  });

  const settingMap = {};
  settings.forEach((s) => {
    settingMap[s.key] = parseFloat(s.value);
  });

  const winnerPercent = settingMap["WINNER_SPLIT_PERCENT"] !== undefined ? settingMap["WINNER_SPLIT_PERCENT"] : 70.00;
  const adminPercent = settingMap["ADMIN_SPLIT_PERCENT"] !== undefined ? settingMap["ADMIN_SPLIT_PERCENT"] : 20.00;
  const appPercent = settingMap["APP_SPLIT_PERCENT"] !== undefined ? settingMap["APP_SPLIT_PERCENT"] : 10.00;

  const totalPercent = winnerPercent + adminPercent + appPercent;
  if (Math.abs(totalPercent - 100.00) > 0.01) {
    throw new ApiError(
      500,
      `System settings split percentages are misconfigured. Total split is ${totalPercent}%, must equal exactly 100.00%.`
    );
  }

  const newWheel = await prisma.wheel.create({
    data: {
      status: "ACTIVE",
      entryFee: entryFee,
      winnerPercent: winnerPercent,
      adminPercent: adminPercent,
      appPercent: appPercent,
      winnerPool: 0.00,
      adminPool: 0.00,
      appPool: 0.00,
    },
  });

  const wheelManager = require("../jobs/wheel.manager");
  wheelManager.startLobbyCountdown(newWheel.id);

  return newWheel;
};

const getActiveWheel = async () => {
  const wheel = await prisma.wheel.findFirst({
    where: {
      status: {
        in: ["CREATED", "ACTIVE", "RUNNING"],
      },
    },
    include: {
      participants: {
        include: {
          user: {
            select: {
              id: true,
              username: true,
            },
          },
        },
      },
    },
  });

  return wheel;
};

module.exports = {
  createWheel,
  getActiveWheel,
};

