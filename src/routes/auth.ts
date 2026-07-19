import { Router } from "express";

import {
  currentUserController,
  loginController,
  registerController
} from "../controller/auth";
import { requireUser } from "../middleware/user-auth";

export const authRouter = Router();

authRouter.post("/auth/register", registerController);
authRouter.post("/auth/login", loginController);
authRouter.get("/auth/me", requireUser, currentUserController);
