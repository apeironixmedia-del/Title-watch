import "server-only";
import { Resend } from "resend";
import { brand } from "./brand";

const key = process.env.RESEND_API_KEY;
const from = process.env.EMAIL_FROM; // e.g. "Title Watch <alerts@yourdomain.com>"
const resend = key ? new Resend(key) : null;

export const emailEnabled = Boolean(resend && from);

/** Sends an email when Resend is configured; otherwise logs and returns false. */
export async function sendEmail(to: string, subject: string, text: string, html?: string) {
  if (!resend || !from) {
    console.log(`[email disabled] to=${to} subject=${subject}\n${text}`);
    return false;
  }
  const { error } = await resend.emails.send({ from, to, subject, text, html: html ?? textToHtml(text) });
  if (error) {
    console.error("[email] send failed", error);
    return false;
  }
  return true;
}

function esc(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function textToHtml(text: string) {
  const body = esc(text)
    .replace(/(https?:\/\/[^\s]+)/g, '<a href="$1">$1</a>')
    .replace(/\n/g, "<br>");
  return `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#16181b;max-width:560px">
<p style="font-weight:800;font-size:18px;margin:0 0 16px">${esc(brand.name)}</p>${body}</div>`;
}
