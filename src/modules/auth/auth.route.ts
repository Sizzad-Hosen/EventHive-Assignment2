import { Router } from "express";

import { validateBody } from "../../utils/validate.js";
import { authController } from "./auth.controller.js";
import { loginBody, signupBody } from "./auth.validation.js";

const router = Router();

router.post("/signup", validateBody(signupBody), authController.signup);
router.post("/login", validateBody(loginBody), authController.login);

export const authRoute = router;
