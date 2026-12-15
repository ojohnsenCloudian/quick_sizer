"use server";

import { redirect } from "next/navigation";
import {
  analyticsPasswordSet,
  clearAnalyticsCookie,
  passwordMatches,
  setAnalyticsCookie,
} from "@/lib/analytics-auth";
import { clientKey, failDelay, minutes, passwordByClient } from "@/lib/attempt-limit";

export async function analyticsLogin(_prev: { error?: string } | null, formData: FormData) {
  if (!analyticsPasswordSet()) {
    return { error: "ADMIN_PASSWORD is not set on the server." };
  }
  const client = await clientKey();
  const wait = passwordByClient.blockedFor(client);
  if (wait) {
    return { error: `Too many wrong attempts. Try again in ${minutes(wait)} minutes.` };
  }

  const password = String(formData.get("password") ?? "");
  if (!passwordMatches(password)) {
    passwordByClient.fail(client);
    await failDelay();
    return { error: "Incorrect password." };
  }

  passwordByClient.clear(client);
  await setAnalyticsCookie();
  redirect("/analytics");
}

export async function analyticsLogout() {
  await clearAnalyticsCookie();
  redirect("/analytics");
}
