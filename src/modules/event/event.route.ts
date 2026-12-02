import { Router } from "express";

import { authenticate, authorizeRoles } from "../../middleware/auth.middleware.js";
import { validateBody, validateRequest } from "../../utils/validate.js";
import { eventController } from "./event.controller.js";
import { createEventBody, eventIdParams, eventListQuery, updateEventBody } from "./event.validation.js";

const router = Router();
const validateId = validateRequest("params", eventIdParams);

router.post("/", authenticate, authorizeRoles("organizer"), validateBody(createEventBody), eventController.create);
router.get("/", validateRequest("query", eventListQuery), eventController.list);
router.get("/:id", validateId, eventController.getById);
router.patch("/:id", authenticate, validateId, validateBody(updateEventBody), eventController.update);
router.delete("/:id", authenticate, validateId, eventController.remove);

export const eventRoute = router;
