const { createWheel: createWheelService, getActiveWheel: getActiveWheelService } = require("../services/wheel.service");
const apiResponse = require("../utils/apiResponse");
const asyncHandler = require("../utils/asyncHandler");

const createWheel = asyncHandler(async (req, res) => {
  const { entryFee } = req.body;

  const wheel = await createWheelService(entryFee);

  return res
    .status(201)
    .json(apiResponse(201, wheel, "Spin wheel created successfully. Countdown started."));
});

const getActiveWheel = asyncHandler(async (req, res) => {
  const wheel = await getActiveWheelService();

  if (!wheel) {
    return res
      .status(200)
      .json(apiResponse(200, null, "No active spin wheel found at the moment."));
  }

  return res
    .status(200)
    .json(apiResponse(200, wheel, "Active spin wheel retrieved successfully."));
});

const manualStartGame = asyncHandler(async (req, res) => {
  const { id: wheelId } = req.params;

  const { manualStart } = require("../jobs/wheel.manager");
  await manualStart(wheelId);

  return res
    .status(200)
    .json(apiResponse(200, null, "Game manually started successfully by administrator."));
});

module.exports = {
  createWheel,
  getActiveWheel,
  manualStartGame,
};


