const ApiError = require("../utils/apiError");


const validate = (schema) => (req, res, next) => {
  const result = schema.safeParse(req.body);

  if (!result.success) {
    const errorDetails = result.error.errors.map((err) => ({
      field: err.path.join("."),
      message: err.message,
    }));


    return next(new ApiError(400, "Validation failed", errorDetails));
  }

  req.body = result.data;
  return next();
};

module.exports = validate;
