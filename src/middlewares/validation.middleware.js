const ApiError = require("../utils/apiError");

/**
 * Reusable validation middleware that validates incoming request bodies against a Zod schema.
 * Automatically reformats Zod errors into a clean, client-friendly structure.
 * @param {import("zod").ZodSchema} schema - The Zod schema to validate against
 */
const validate = (schema) => (req, res, next) => {
  const result = schema.safeParse(req.body);

  if (!result.success) {
    // Format Zod errors to extract paths and messages
    const errorDetails = result.error.errors.map((err) => ({
      field: err.path.join("."),
      message: err.message,
    }));

    // Pass structured error to the global handler
    return next(new ApiError(400, "Validation failed", errorDetails));
  }

  // Assign parsed and cleaned data back to req.body (preserves Zod transforms/defaults)
  req.body = result.data;
  return next();
};

module.exports = validate;
