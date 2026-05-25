const express = require("express");
const cors = require("cors");
const globalRouter = require("./routes");
const errorHandler = require("./middlewares/errorHandler");
const ApiError = require("./utils/apiError");

const app = express();

app.use(cors());
app.use(express.json({ limit: "16kb" }));
app.use(express.urlencoded({ extended: true, limit: "16kb" }));

app.get("/", (req, res) => {
  res.status(200).send("Spin Wheel Game System API is running.");
});

app.use("/api/v1", globalRouter);

app.use((req, res, next) => {
  next(new ApiError(404, `Route not found: ${req.originalUrl}`));
});

app.use(errorHandler);

module.exports = app;