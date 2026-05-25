const jwt = require("jsonwebtoken");
const prisma = require("../config/db");
const env = require("../config/env");
const ApiError = require("../utils/apiError");
const asyncHandler = require("../utils/asyncHandler");

const protect = asyncHandler(async (req, res, next) => {
  let token;

  if (req.headers.authorization && req.headers.authorization.startsWith("Bearer")) {
    token = req.headers.authorization.split(" ")[1];
  }

  if (!token) {
    throw new ApiError(401, "Authentication required. Please provide a Bearer token.");
  }

  try {
    const decoded = jwt.verify(token, env.JWT_SECRET);

    const user = await prisma.user.findUnique({
      where: { id: decoded.id },
    });

    if (!user) {
      throw new ApiError(401, "The user belonging to this token no longer exists.");
    }

    const { password: _, ...safeUser } = user;
    req.user = safeUser;

    return next();
  } catch (error) {
    if (error.name === "TokenExpiredError") {
      throw new ApiError(401, "Your login session has expired. Please login again.");
    }
    throw new ApiError(401, "Invalid access token. Authentication failed.");
  }
});


const restrictTo = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return next(new ApiError(401, "Authentication required. Access denied."));
    }

    if (!roles.includes(req.user.role)) {
      return next(
        new ApiError(403, "Access denied. You do not have permission to perform this action.")
      );
    }

    return next();
  };
};

module.exports = {
  protect,
  restrictTo,
};
