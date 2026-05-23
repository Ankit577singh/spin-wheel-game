const { joinWheel: joinWheelService } = require("../services/join.service");
const apiResponse = require("../utils/apiResponse");
const asyncHandler = require("../utils/asyncHandler");

const joinWheel = asyncHandler(async (req, res) => {
  const { wheelId } = req.body;
  const userId = req.user.id;

  if (!wheelId) {
    return res
      .status(400)
      .json(apiResponse(400, null, "wheelId is required in the request body."));
  }

  const joinData = await joinWheelService(userId, wheelId);

  const socketManager = require("../sockets/socket.manager");
  socketManager.broadcastToRoom(wheelId, "player_joined", {
    userId: req.user.id,
    username: req.user.username,
    winnerPool: joinData.wheel.winnerPool,
    adminPool: joinData.wheel.adminPool,
    appPool: joinData.wheel.appPool,
  });
  
  return res
    .status(200)
    .json(apiResponse(200, joinData, "Successfully joined the spin wheel game lobby."));
});

module.exports = {
  joinWheel,
};


