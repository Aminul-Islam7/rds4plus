import { NextRequest, NextResponse } from "next/server";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: NextRequest) {
  const apiKey = process.env.RESEND_API_KEY;
  const toEmail = process.env.FEEDBACK_TO_EMAIL;
  const fromEmail =
    process.env.FEEDBACK_FROM_EMAIL || "RDS4+ Feedback <onboarding@resend.dev>";

  if (!apiKey || !toEmail) {
    return NextResponse.json(
      { error: "Feedback service is not configured yet." },
      { status: 500 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const rawEmail =
    body && typeof body === "object" && "email" in body && typeof body.email === "string"
      ? body.email.trim()
      : "";
  const rawMessage =
    body && typeof body === "object" && "message" in body && typeof body.message === "string"
      ? body.message.trim()
      : "";

  if (!rawMessage) {
    return NextResponse.json(
      { error: "Please enter a message before sending." },
      { status: 400 }
    );
  }

  if (rawMessage.length > 2000) {
    return NextResponse.json(
      { error: "Message is too long (max 2000 characters)." },
      { status: 400 }
    );
  }

  if (rawEmail && !EMAIL_REGEX.test(rawEmail)) {
    return NextResponse.json(
      { error: "Please enter a valid email address or leave it blank." },
      { status: 400 }
    );
  }

  const payload: Record<string, unknown> = {
    from: fromEmail,
    to: [toEmail],
    subject: "[RDS4+] Bug Report / Feedback",
    text: `From: ${rawEmail || "Anonymous"}\n\n${rawMessage}`,
  };

  if (rawEmail) {
    payload.reply_to = rawEmail;
  }

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => null);
      console.error("Resend API error:", res.status, errData);
      return NextResponse.json(
        { error: "Failed to send feedback. Please try again later." },
        { status: 502 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("Failed to call Resend API:", err);
    return NextResponse.json(
      { error: "Network error while sending feedback." },
      { status: 502 }
    );
  }
}
