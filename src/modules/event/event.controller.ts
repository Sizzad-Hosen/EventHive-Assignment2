import type { Request, RequestHandler } from "express";

import sendResponse from "../../utils/sendResponse.js";
import { eventService } from "./event.service.js";
import type { CreateEventInput, EventListQuery, UpdateEventInput } from "./event.validation.js";

type EventParams = { id: string };

const create: RequestHandler<Request["params"], unknown, CreateEventInput> = async (req, res) => {

  console.log("req.user", req.user);
  const data = await eventService.create(req.body, req.user!.id);
  sendResponse(res, { statusCode: 201, success: true, message: "Event created successfully", data });
};

const list: RequestHandler<Request["params"], unknown, unknown, EventListQuery> = async (req, res) => {
  const data = await eventService.list(req.query.search);
  sendResponse(res, { statusCode: 200, success: true, message: "Events retrieved successfully", data });
};

const getById: RequestHandler<EventParams> = async (req, res) => {
  const data = await eventService.getById(Number(req.params.id));
  sendResponse(res, { statusCode: 200, success: true, message: "Event retrieved successfully", data });
};

const update: RequestHandler<EventParams, unknown, UpdateEventInput> = async (req, res) => {
  const data = await eventService.update(Number(req.params.id), req.user!, req.body);
  sendResponse(res, { statusCode: 200, success: true, message: "Event updated successfully", data });
};

const remove: RequestHandler<EventParams> = async (req, res) => {
  await eventService.remove(Number(req.params.id), req.user!);
  sendResponse(res, {
    statusCode: 200, success: true, message: "Event deleted successfully", data: null,
  });
};

export const eventController = { create, list, getById, update, remove };
