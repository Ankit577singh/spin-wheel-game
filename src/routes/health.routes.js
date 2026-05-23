const express = require("express");
const apiResponse = require("../utils/apiResponse");
const prisma = require("../config/db");
const asyncHandler = require("../utils/asyncHandler");

const router = express.Router();

router.get(
  "/health",
  asyncHandler(async (req, res) => {
    let dbStatus = "UP";
    try {
      await prisma.$queryRaw`SELECT 1`;
    } catch (err) {
      dbStatus = "DOWN";
      console.error("Database health check failed:", err.message);
    }

    const healthData = {
      uptime: process.uptime(),
      message: dbStatus === "UP" ? "OK" : "Database Error",
      timestamp: Date.now(),
      env: process.env.NODE_ENV || "development",
      database: dbStatus,
    };

    const statusCode = dbStatus === "UP" ? 200 : 503;
    return res
      .status(statusCode)
      .json(
        apiResponse(
          statusCode,
          healthData,
          dbStatus === "UP" ? "System is healthy" : "Database connection failed"
        )
      );
  })
);

module.exports = router;

