const express = require("express");
const healthRoutes = require("./health.routes");
const authRoutes = require("./auth.routes");
const wheelRoutes = require("./wheel.routes");

const router = express.Router();

// Mount System Health Router
router.use("/system", healthRoutes);

// Mount Authentication Router
router.use("/auth", authRoutes);

// Mount Spin Wheel Router
router.use("/wheels", wheelRoutes);

module.exports = router;
