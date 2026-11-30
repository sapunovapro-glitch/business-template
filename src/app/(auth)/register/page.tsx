import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { RegisterForm } from "./register-form";

export const metadata: Metadata = { title: "Регистрация" };

export default async function RegisterPage() {
  if (process.env.DISABLE_SIGN_UP === "true") notFound();
  if (await getCurrentUser()) redirect("/");
  return <RegisterForm />;
}
