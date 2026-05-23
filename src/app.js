const express = require("express");
const cors = require("cors");
const globalRouter = require("./routes");
const errorHandler = require("./middlewares/errorHandler");
const ApiError = require("./utils/apiError");

const app = express();

// ==========================================
// 1. GLOBAL MIDDLEWARES
// ==========================================

// Enable Cross-Origin Resource Sharing (CORS) with standard default options
app.use(cors());

// Parse incoming requests with JSON payloads (limiting body payload size to protect against large payloads)
app.use(express.json({ limit: "16kb" }));

// Parse incoming URL-encoded payloads
app.use(express.urlencoded({ extended: true, limit: "16kb" }));

// ==========================================
// 2. ROUTES
// ==========================================

// Base health route at "/" for simple deployment validation
app.get("/", (req, res) => {
  res.status(200).send("Real-Time Multiplayer Spin Wheel Game System API is running.");
});

// Centralized API router versioned at /api/v1
app.use("/api/v1", globalRouter);

// ==========================================
// 3. 404 HANDLER (RESOURCE NOT FOUND)
// ==========================================
app.use((req, res, next) => {
  next(new ApiError(404, `Route not found: ${req.originalUrl}`));
});

// ==========================================
// 4. GLOBAL ERROR HANDLER MIDDLEWARE
// ==========================================
app.use(errorHandler);

module.exports = app;