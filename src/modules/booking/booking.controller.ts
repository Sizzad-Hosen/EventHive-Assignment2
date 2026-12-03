import type { Request, RequestHandler } from "express";

import sendResponse from "../../utils/sendResponse.js";
import { bookingService } from "./booking.service.js";
import type { CreateBookingInput } from "./booking.validation.js";

const create: RequestHandler<Request["params"], unknown, CreateBookingInput> = async (req, res) => {
  const data = await bookingService.create(req.body, req.user!.id);
  sendResponse(res, { statusCode: 201, success: true, message: "Tickets booked successfully", data });
};

const list: RequestHandler = async (req, res) => {
  const data = await bookingService.list(req.user!.id);
  sendResponse(res, { statusCode: 200, success: true, message: "Bookings retrieved successfully", data });
};

const cancel: RequestHandler<{ id: string }> = async (req, res) => {
  const data = await bookingService.cancel(Number(req.params.id), req.user!.id);
  sendResponse(res, { statusCode: 200, success: true, message: "Booking cancelled successfully", data });
};

export const bookingController = { create, list, cancel };
