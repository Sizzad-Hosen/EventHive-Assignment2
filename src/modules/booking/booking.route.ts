import { Router } from "express";

import { auth } from "../../middleware/auth.middleware.js";
import { validateBody, validateRequest } from "../../utils/validate.js";
import { bookingController } from "./booking.controller.js";
import { bookingIdParams, createBookingBody } from "./booking.validation.js";

const router = Router();

router.post("/", auth, validateBody(createBookingBody), bookingController.create);
router.get("/", auth, bookingController.list);
router.patch("/:id/cancel", auth, validateRequest("params", bookingIdParams), bookingController.cancel);

export const bookingRoute = router;
