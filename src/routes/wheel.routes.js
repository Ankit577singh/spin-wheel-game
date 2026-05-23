const express = require("express");
const { createWheel, getActiveWheel, manualStartGame } = require("../controllers/wheel.controller");
const { joinWheel } = require("../controllers/join.controller");
const { protect, restrictTo } = require("../middlewares/auth.middleware");
const validate = require("../middlewares/validation.middleware");
const { createWheelSchema } = require("../validators/wheel.validator");

const router = express.Router();

router.use(protect);

router.post(
  "/",
  restrictTo("ADMIN"),
  validate(createWheelSchema),
  createWheel
);

router.get("/active", getActiveWheel);

router.post("/:id/start", restrictTo("ADMIN"), manualStartGame);

router.post("/join", joinWheel);

module.exports = router;

