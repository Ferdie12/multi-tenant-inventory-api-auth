import { Router } from "express";

import {
  currentUserController,
  loginController,
  registerController
} from "../controller/auth.js";
import { requireUser } from "../middleware/user-auth.js";

export const authRouter = Router();

authRouter.post("/auth/register", registerController);
authRouter.post("/auth/login", loginController);
authRouter.get("/auth/me", requireUser, currentUserController);
