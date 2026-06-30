import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { calculate } from "@/lib/calculator";
import { configInputSchema } from "@/lib/validation";

function run(body: unknown) {
  const parsed = configInputSchema.parse(body);
  return calculate(parsed);
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const result = run(body);
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof ZodError) {
      return NextResponse.json(
        { error: "Invalid input", issues: err.issues },
        { status: 400 }
      );
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid request body" },
      { status: 400 }
    );
  }
}

export async function GET(req: NextRequest) {
  try {
    const params = Object.fromEntries(req.nextUrl.searchParams.entries());
    const result = run(params);
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof ZodError) {
      return NextResponse.json(
        { error: "Invalid input", issues: err.issues },
        { status: 400 }
      );
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid request" },
      { status: 400 }
    );
  }
}
