const ApiError = require("../utils/apiError");
const env = require("../config/env");


const errorHandler = (err, req, res, next) => {
  let error = err;
  if (!(error instanceof ApiError)) {
    const statusCode = error.statusCode || (error.name === "ValidationError" ? 400 : 500);
    const message = error.message || "Something went wrong on the server";
    error = new ApiError(statusCode, message, err.errors || [], err.stack);
  }

  const response = {
    success: error.success,
    message: error.message,
    errors: error.errors,
    ...(env.NODE_ENV === "development" ? { stack: error.stack } : {}),
  };

  // Log server-side errors (especially 5xx errors)
  if (error.statusCode >= 500) {
    console.error(`[SERVER ERROR] ${error.message}`, error.stack);
  }

  return res.status(error.statusCode).json(response);
};

module.exports = errorHandler;
