const { signup: signupService, login: loginService } = require("../services/auth.service");
const apiResponse = require("../utils/apiResponse");
const asyncHandler = require("../utils/asyncHandler");

const signup = asyncHandler(async (req, res) => {
  const data = await signupService(req.body);
  
  return res
    .status(201)
    .json(apiResponse(201, data, "User registered successfully"));
});

const login = asyncHandler(async (req, res) => {
  const data = await loginService(req.body);
  
  return res
    .status(200)
    .json(apiResponse(200, data, "User logged in successfully"));
});

module.exports = {
  signup,
  login,
};


