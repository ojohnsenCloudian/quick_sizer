"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  analyticsPasswordSet,
  clearAnalyticsCookie,
  clearFailedLogins,
  loginBlocked,
  noteFailedLogin,
  passwordMatches,
  setAnalyticsCookie,
} from "@/lib/analytics-auth";

export async function analyticsLogin(_prev: { error?: string } | null, formData: FormData) {
  if (!analyticsPasswordSet()) {
    return { error: "ADMIN_PASSWORD is not set on the server." };
  }
  const h = await headers();
  const client = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || "local";
  if (loginBlocked(client)) {
    return { error: "Too many wrong attempts. Try again in 15 minutes." };
  }

  const password = String(formData.get("password") ?? "");
  if (!passwordMatches(password)) {
    noteFailedLogin(client);
    await new Promise((r) => setTimeout(r, 400));
    return { error: "Incorrect password." };
  }

  clearFailedLogins(client);
  await setAnalyticsCookie();
  redirect("/analytics");
}

export async function analyticsLogout() {
  await clearAnalyticsCookie();
  redirect("/analytics");
}
