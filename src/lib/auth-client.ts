"use client";
import { createAuthClient } from "better-auth/react";

// Клиентская часть входа: вызывается из форм входа, регистрации и выхода.
export const authClient = createAuthClient();

export const { signIn, signUp, signOut, useSession } = authClient;
