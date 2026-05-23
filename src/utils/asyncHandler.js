/**
 * A wrapper utility to resolve Express route handler Promises.
 * Eliminates redundant try-catch blocks in controller files.
 * @param {Function} requestHandler - The controller function to execute
 */
const asyncHandler = (requestHandler) => (req, res, next) => {
  Promise.resolve(requestHandler(req, res, next)).catch((err) => next(err));
};

module.exports = asyncHandler;
