import React, { useState } from "react";
import { authClient } from "./authClient.js";

export default function AuthScreen({ invitationPending = false }) {
  const [mode, setMode] = useState("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      if (mode === "signup") {
        const result = await authClient.signUp.email({ email: email.trim(), password, name: name.trim() });
        if (result.error) throw result.error;
        setMode("verify");
        setMessage("Your account has been created. Enter the six-digit verification code sent to your email.");
      } else if (mode === "signin") {
        const result = await authClient.signIn.email({ email: email.trim(), password });
        if (result.error) {
          const text = String(result.error.message || result.error.statusText || "").toLowerCase();
          const verificationRequired = result.error.status === 403 || result.error.statusCode === 403 || /verification|required|not verified|unverified/.test(text);
          if (verificationRequired) {
            // The sign-up email may already contain a valid OTP. Show the input
            // immediately instead of leaving the user on a dead-end error banner.
            setMode("verify");
            setOtp("");
            setMessage("Email verification required. Enter the six-digit code sent to your email. If it has expired, use Resend code.");
          } else throw result.error;
        }
      } else {
        const result = await authClient.emailOtp.verifyEmail({ email: email.trim(), otp: otp.trim() });
        if (result.error) throw result.error;
        setMessage("Email verified. Opening your workspace…");
      }
    } catch (error) {
      const text = String(error?.message || error?.statusText || "").toLowerCase();
      if (mode === "signin" && (error?.status === 403 || error?.statusCode === 403 || /verification|required|not verified|unverified/.test(text))) {
        setMode("verify");
        setOtp("");
        setMessage("Email verification required. Enter the six-digit code sent to your email. If it has expired, use Resend code.");
      } else {
        setMessage(error?.message || "Authentication could not be completed. Please try again.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function resendCode() {
    setBusy(true);
    setMessage("");
    try {
      const result = await authClient.emailOtp.sendVerificationOtp({ email: email.trim(), type: "email-verification" });
      if (result.error) throw result.error;
      setMessage("A new verification code has been sent.");
    } catch (error) {
      setMessage(error?.message || "We could not send another code.");
    } finally {
      setBusy(false);
    }
  }

  return <main className="auth-shell">
    <section className="auth-card">
      <div className="auth-brand">
        <div className="brand-icon" aria-hidden="true"><svg viewBox="0 0 48 48"><path d="M7 8h25a9 9 0 0 1 0 18H22v14H7z" fill="#176F70"/><path d="M22 8h12a9 9 0 0 1 0 18H22z" fill="#FFFFFF"/><path d="M22 26h11a8 8 0 0 1 0 16H22z" fill="#A9C8C4"/><path d="M13 14h14a4 4 0 0 1 0 8H13z" fill="#101B2C"/></svg></div>
        <div><b>TaskPilot AI</b><small>THINK CLEAR. MOVE FORWARD.</small></div>
      </div>
      <span className="auth-kicker">YOUR EXECUTIVE WORKSPACE</span>
      <h1>{mode === "signup" ? "Create your account" : mode === "verify" ? "Verify your email" : "Welcome back"}</h1>
      <p className="auth-intro">{invitationPending && mode !== "verify" ? "You have a company invitation. Use the exact email address the invitation was sent to, verify it, and TaskPilot will securely connect your account." : mode === "verify" ? "Enter the code we sent to your inbox to secure your account." : "Bring your people, priorities and departmental work into one clear view."}</p>
      <form onSubmit={submit} className="auth-form">
        {mode === "signup" && <label>Your name<input autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required placeholder="Full name"/></label>}
        <label>Email address<input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required placeholder="you@company.com"/></label>
        {mode !== "verify" && <label>Password<input type="password" autoComplete={mode === "signup" ? "new-password" : "current-password"} value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} placeholder="At least 8 characters"/></label>}
        {mode === "verify" && <label>Six-digit verification code<input inputMode="numeric" autoComplete="one-time-code" value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))} required minLength={6} maxLength={6} placeholder="000000"/></label>}
        <button className="primary auth-submit" type="submit" disabled={busy || (mode === "verify" && otp.length !== 6)}>{busy ? "Please wait…" : mode === "signup" ? "Create account" : mode === "verify" ? "Verify email" : "Sign in"}</button>
      </form>
      {message && <div className="auth-message" role="status">{message}</div>}
      {mode === "verify" ? <div className="auth-switch"><button type="button" className="quiet" disabled={busy} onClick={resendCode}>Resend code</button><button type="button" className="quiet" onClick={() => { setMode("signin"); setOtp(""); setMessage(""); }}>Back to sign in</button></div> : <div className="auth-switch"><span>{mode === "signup" ? "Already have an account?" : "New to TaskPilot?"}</span><button type="button" className="quiet" onClick={() => { setMode(mode === "signup" ? "signin" : "signup"); setMessage(""); }}> {mode === "signup" ? "Sign in" : "Create an account"}</button></div>}
      <p className="auth-footnote">Your company workspace is private to its authorised members.</p>
    </section>
  </main>;
}
