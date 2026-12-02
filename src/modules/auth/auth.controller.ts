import type { Request, RequestHandler } from "express";

import sendResponse from "../../utils/sendResponse.js";
import { authService } from "./auth.service.js";
import type { LoginInput, SignupInput } from "./auth.validation.js";

const signup: RequestHandler<Request["params"], unknown, SignupInput> = async (req, res) => {
  const data = await authService.register(req.body);
  sendResponse(res, {
    statusCode: 201,
    success: true,
    message: "User registered successfully",
    data,
  });
};

const login: RequestHandler<Request["params"], unknown, LoginInput> = async (req, res) => {
  const data = await authService.login(req.body);
  res.set("Cache-Control", "no-store");
  sendResponse(res, {
    statusCode: 200,
    success: true,
    message: "Login successful",
    data,
  });
};

export const authController = { signup, login };
