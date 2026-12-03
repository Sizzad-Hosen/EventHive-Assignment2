import cors from "cors";
import express, {
  type Application,
  type Request,
  type Response,
} from "express";
import { errorMiddleware } from "./middleware/error.middleware.js";
import { authRoute } from "./modules/auth/auth.route.js";
import { bookingRoute } from "./modules/booking/booking.route.js";
import { eventRoute } from "./modules/event/event.route.js";

const app: Application = express();

const corsOptions = {
  origin: ["http://localhost:3000"],
  optionsSuccessStatus: 200,
};

// middleware
app.use(cors(corsOptions));

app.use(express.json());
app.use(express.text());
app.use(express.urlencoded({ extended: true }));


app.use("/api/v1/auth", authRoute);
app.use("/api/v1/events", eventRoute);
app.use("/api/v1/bookings", bookingRoute);

app.get("/", (req: Request, res: Response) => {
  res.status(200).json({
    success: true,
    message: "This is the EventHive API",
    author: "Sizzad",
  });
});



app.use((_req, res) => {
  res.status(404).json({ success: false, message: "Route not found" });
});
app.use(errorMiddleware);

export default app;
