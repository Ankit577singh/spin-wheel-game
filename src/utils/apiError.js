function ApiError(statusCode, message, errors = [], stack = "") {
  const instance = new Error(message);
  Object.setPrototypeOf(instance, ApiError.prototype);

  instance.statusCode = statusCode;
  instance.data = null;
  instance.message = message;
  instance.success = false;
  instance.errors = errors;

  if (stack) {
    instance.stack = stack;
  } else {
    Error.captureStackTrace(instance, ApiError);
  }

  return instance;
}

Object.setPrototypeOf(ApiError.prototype, Error.prototype);
ApiError.prototype.name = "ApiError";

module.exports = ApiError;
